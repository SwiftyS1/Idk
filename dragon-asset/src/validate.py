"""python validate.py in.blend [outdir]   Independent QC (imports nothing from export.py). Exit code 1 if anything fails."""
import bpy,bmesh,sys,os,json,struct,time,numpy as np
from collections import Counter
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
R=[]
def sec(t): R.append(('#',t,'')); print('\n##',t)
def chk(ok,name,info=''): R.append(('PASS' if ok else 'FAIL',name,str(info))); print('PASS' if ok else 'FAIL',name,'|',info); return ok
def note(name,info=''): R.append(('INFO',name,str(info))); print('INFO',name,'|',info)
LR=lambda *n:[f'{x}.{s}' for x in n for s in'LR']
BONES='pelvis spine chest neck1 neck2 neck3 head jaw tongue'.split()+[f'tail{i}' for i in range(1,8)]+LR('brow','eye','lid_up','lid_lo','ear1','ear2','foreleg_clav','foreleg_up','foreleg_lo','forefoot','thigh','shin','metatarsus','hindfoot','wing_upper','wing_fore',*[f'{f}toe{i}' for f in('fore','hind') for i in range(1,5)],*[f'wing_finger{i}_{j}' for i in range(1,5) for j in(1,2,3)],'wing_tert_1','wing_tert_2')
LOOPS={'Idle','Walk','Run','Fly','Sit'}; ACTIONS=['Idle','Walk','Run','Jump','Fly','Sit','Curious','WingFold']
key=lambda o:o.name.split('.')[0]
def co(me): a=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',a); return a.reshape(-1,3).astype(float)
def world(o,v): m=np.array(o.matrix_world); return v@m[:3,:3].T+m[:3,3]
def edges(me): a=np.empty(len(me.edges)*2,np.int32); me.edges.foreach_get('vertices',a); return a.reshape(-1,2)
def comps(n,E): return connected_components(coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(n,n)),directed=False)
def skinned(rig): return [o for o in bpy.data.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers)]
def deformed(objs):
    dg=bpy.context.evaluated_depsgraph_get(); out={}
    for o in objs: e=o.evaluated_get(dg); out[key(o)]=world(e,co(e.data))
    return out

def geometry(rig,O):
    sec('Geometry'); body=O['DRG_body']; bv=co(body.data); kd=cKDTree(bv); bn=np.array([v.normal for v in body.data.vertices]); tot=0; info={}
    for k,o in sorted(O.items()):
        me=o.data; bm=bmesh.new(); bm.from_mesh(me); nf=len(bm.faces); tot+=nf; c=Counter(len(f.verts) for f in bm.faces); nc,lab=comps(len(me.vertices),edges(me))
        over=sum(len(e.link_faces)>2 for e in bm.edges); bnd=sum(len(e.link_faces)==1 for e in bm.edges); loose=sum(not v.link_faces for v in bm.verts); flip=sum(len(e.link_faces)==2 and not e.is_contiguous for e in bm.edges)
        small=sum(f.calc_area()<1e-9 for f in bm.faces); ch=len(bm.verts)-len(bm.edges)+nf; vol=np.zeros(nc); openc={lab[e.verts[0].index] for e in bm.edges if len(e.link_faces)==1}
        for f in bm.faces:
            v=[x.co for x in f.verts]
            for i in range(1,len(v)-1): vol[lab[f.verts[0].index]]+=v[0].dot(v[i].cross(v[i+1]))/6
        inward=[i for i in range(nc) if i not in openc and vol[i]<=0]
        if openc and k not in('DRG_scales','DRG_plates','DRG_lids'):    # open tubes: close each hole towards its rim centre, then use the volume sign
            rim={}
            for e in bm.edges:
                if len(e.link_faces)==1: rim.setdefault(lab[e.verts[0].index],[]).append(e.verts[0].co.copy())
            cen={i:sum(q[1:],q[0].copy())/len(q) for i,q in rim.items()}; vo=dict.fromkeys(cen,0.)
            for f in bm.faces:
                i=lab[f.verts[0].index]
                if i in cen:
                    v=[x.co-cen[i] for x in f.verts]
                    for j in range(1,len(v)-1): vo[i]+=v[0].dot(v[j].cross(v[j+1]))/6
            inward+=[i for i in vo if vo[i]<=0]
        elif openc:    # thin shells have no volume: compare with the body normal under them (lids: with the eyeball centre)
            fn=np.array([f.normal for f in bm.faces]); fc=np.array([f.calc_center_median() for f in bm.faces]); fl=np.array([lab[f.verts[0].index] for f in bm.faces]); ar=np.array([f.calc_area() for f in bm.faces])
            if k=='DRG_lids': ev=co(O['DRG_eyes'].data); cen=np.where(fc[:,:1]>0,ev[ev[:,0]>0].mean(0),ev[ev[:,0]<0].mean(0)); ref=fc-cen
            else: ref=bn[kd.query(fc)[1]]
            d=(fn*ref).sum(1); inward+=[i for i in openc if (d*ar)[fl==i].sum()<=0]
        chk(not(over or loose or flip or small or inward),k,f'{nf} faces, {nc} part(s), quads {c[4]/nf:.1%}, open edges {bnd}, >2-face edges {over}, loose verts {loose}, flipped edges {flip}, zero-area faces {small}, inward-facing parts {len(inward)}'); info[k]=nc; bm.free()
        if k=='DRG_body':
            chk(bnd==0 and nc==1 and ch==2,'body is one watertight surface',f'components {nc}, open edges {bnd}, Euler {ch} (2 = no holes or tunnels)'); chk(c[4]/nf>=.95,'body quad share at least 95%',f'{c[4]/nf:.2%} {dict(c)}')
        v=world(o,co(me)); d=cKDTree(v).query(v*[-1,1,1])[0]
        if k=='DRG_scales': note('DRG_scales symmetry',f'p50 {np.median(d)*1000:.2f} mm, p99 {np.percentile(d,99)*1000:.1f} mm')
        else: chk(np.percentile(d,99)<1e-3,k+' is left/right symmetric',f'p99 {np.percentile(d,99)*1000:.3f} mm, max {d.max()*1000:.2f} mm (limit p99 1 mm)')
    note('total faces',tot); sec('Anatomy'); E=edges(body.data); v=bv; B={b.name:b for b in rig.data.bones}
    def pieces(mask): e=E[mask[E].all(1)]; ids,inv=np.unique(e,return_inverse=True); return comps(len(ids),inv.reshape(-1,2))[0]
    n=pieces(v[:,2]<.10); chk(n==4,'four separate feet on the ground (mesh)',n); n=[b for b in B if b.startswith(('foreleg_up','thigh'))]; chk(len(n)==4,'four legs (bones)',sorted(n))
    n=pieces(v[:,1]>1.2); chk(n==1,'one tail (mesh)',n); tb=[b for b in B if b.startswith('tail')]; n=sum(not(B[b].parent and B[b].parent.name.startswith('tail')) for b in tb); chk(n==1,'one tail (bones)',f'{len(tb)} bones in {n} chain')
    n=pieces(v[:,2]>1.90); chk(n==1 and 'head' in B,'one head',n); n=sum(b.startswith('wing_upper') for b in B); chk(n==2 and info.get('DRG_wings_membrane')==2,'two wings (bones and membranes)',f'{n}, {info.get("DRG_wings_membrane")}')
    for k,n in(('DRG_eyes',2),('DRG_horns',2),('DRG_claws',16)): chk(info.get(k)==n,f'{k}: {n} pieces',info.get(k))

def uvs(O):
    sec('UV maps and materials'); from skimage.draw import polygon
    for k,o in sorted(O.items()):
        me=o.data
        if not me.uv_layers: chk(False,k+' has UVs','none'); continue
        a=np.empty(len(me.loops)*2,np.float32); me.uv_layers.active.data.foreach_get('uv',a); a=a.reshape(-1,2); zero=0; N=2048 if k=='DRG_body' else 0; cv=np.zeros((N,N),np.uint8)
        uva=sum(abs((a[p.loop_start:p.loop_start+p.loop_total,0]*np.roll(a[p.loop_start:p.loop_start+p.loop_total,1],-1)-np.roll(a[p.loop_start:p.loop_start+p.loop_total,0],-1)*a[p.loop_start:p.loop_start+p.loop_total,1]).sum())/2 for p in me.polygons) if N else 0    # >1 means overlap is certain
        for p in me.polygons:
            q=a[p.loop_start:p.loop_start+p.loop_total]; r=np.roll(q,-1,0); zero+=abs((q[:,0]*r[:,1]-r[:,0]*q[:,1]).sum())<1e-11
            if N and uva<1.5: y,x=polygon(q[:,1]*N-.5,q[:,0]*N-.5,(N,N)); cv[y,x]+=1
        chk(np.isfinite(a).all() and np.ptp(a,0).min()>.01 and zero<.01*len(me.polygons),k+' has usable UVs',f'range {a.min():.2f}..{a.max():.2f}, zero-area faces {zero}/{len(me.polygons)}')
        if N: ov=(cv>1).sum()/max(1,(cv>0).sum()) if uva<1.5 else 1.; chk(a.min()>-1e-4 and a.max()<1.0001 and ov<.01,'body UVs do not overlap and stay inside 0-1',f'overlap {ov:.2%} of covered texels (limit 1%, shared border texels count), coverage {(cv>0).mean():.0%}')
        ms=list(me.materials); chk(bool(ms) and all(m and m.use_nodes and any(n.type=='BSDF_PRINCIPLED' for n in m.node_tree.nodes) for m in ms),k+' has Principled materials',[m.name if m else None for m in ms])
    note('shared UV space','accessory parts reuse tiled texture space by design; only the body is tested for overlap')

def weights(rig,O):
    sec('Rig and skin weights'); B=rig.data.bones; D={b.name for b in B if b.use_deform}; miss=[b for b in BONES if b not in D]; chk(not miss,'all contracted deform bones exist',f'{len(D)} deform, {len(B)} total, missing {miss}'); note('extra deform bones',sorted(D-set(BONES)))
    asym=[b.name for b in B if b.name.endswith('.L') and (b.name[:-2]+'.R' not in B or np.abs(np.array(B[b.name[:-2]+'.R'].head_local)*[-1,1,1]-np.array(b.head_local)).max()>1e-3)]; chk(not asym,'skeleton is left/right symmetric',asym or 'yes')
    un=[o.name for o in bpy.data.objects if o.type=='MESH' and o.name.startswith('DRG_') and key(o) not in O]; chk(not un,'every dragon mesh is skinned',un or 'yes')
    for k,o in sorted(O.items()):
        n={g.index:g.name for g in o.vertex_groups}; cnt=[];su=[];cross=0
        for v in o.data.vertices:
            g=[(n[x.group],x.weight) for x in v.groups if n.get(x.group) in D and x.weight>1e-6]; cnt.append(len(g)); su.append(sum(w for _,w in g)); s='.R' if v.co.x>.06 else '.L' if v.co.x<-.06 else None
            if s: cross+=sum(w for b,w in g if b.endswith(s))>.05
        cnt=np.array(cnt);su=np.array(su); chk(cnt.min()>0 and cnt.max()<=4 and np.abs(su-1).max()<2e-3,k+' weights',f'unweighted {(cnt==0).sum()}, max influences {cnt.max()}, verts over 4: {(cnt>4).sum()}, sums {su.min():.4f}..{su.max():.4f}')
        chk(cross==0,k+' left/right weights stay on their side',f'{cross} verts over 6 cm from centre carry over 5% of an opposite-side bone')

# Plates and scales lifting off the skin. Limits were fixed from geometry and render size, before any repaired rig was measured:
# plate edges are modelled 5-6 mm under the skin, so no gap can open below ~6 mm of lift (p99 limit). The full-body stills are
# 1600 px over about 3-4.2 m = 1.9-2.6 mm per pixel, and a gap reads as a dark line from ~2 px = 4 mm, so worst vertex = 6+4 mm.
LIFT_P99,LIFT_MAX=.006,.010
# Sinking into the skin, as a share of each vertex's own modelled height (plates stand up to 16.5 mm proud, scales a few mm).
# At 1.0 the vertex is flush with the skin and that bit of armour is gone, so no vertex may pass 1.0. At 0.5 half the relief is
# left (about 8 mm = 3 px on plates), still readable, so p99 <= 0.5. Only vertices that stand proud at rest are judged (rest height at
# least half the part's 90th percentile): tucked edges and roots are modelled under the skin or under the next row, where sinking is invisible.
SINK_P99,SINK_MAX=.5,1.
LIFT_PARTS={'DRG_plates':1,'DRG_scales':3}    # every n-th vertex (3 shares no factor with the 5-vertex scale rows, so every column gets sampled)
def skin_gap(v,body,polys):
    """signed distance to the body surface, positive outside"""
    from mathutils.bvhtree import BVHTree
    t=BVHTree.FromPolygons(body.tolist(),polys); out=np.empty(len(v))
    for i,q in enumerate(v.tolist()): h,n,_,d=t.find_nearest(q); out[i]=d if (q[0]-h[0])*n[0]+(q[1]-h[1])*n[1]+(q[2]-h[2])*n[2]>=0 else -d
    return out
def zero(rig):
    for pb in rig.pose.bones:
        pb.matrix_basis.identity()
        for k in list(pb.keys()):
            if type(pb[k]) in(int,float): pb[k]=type(pb[k])(0)
def setact(idb,a,typ):
    ad=idb.animation_data or idb.animation_data_create(); ad.use_nla=False; ad.action=a
    if a: ad.action_slot=next(s for s in a.slots if s.target_id_type in(typ,'UNSPECIFIED'))
def rng(a): f=(a.frame_start,a.frame_end) if a.use_frame_range else a.frame_range; return int(round(f[0])),int(round(f[1]))
def animation(rig,O):
    S=bpy.context.scene; ob=list(O.values()); pb=rig.pose.bones; sec('Face and wing controls'); sk=O['DRG_body'].data.shape_keys; names=[k.name for k in sk.key_blocks[1:]] if sk else []; chk({'Smile','Frown','CheekUp'}<=set(names),'body shape keys',names)
    def ev(): rig.update_tag(); S.frame_set(S.frame_current); return deformed(ob)
    setact(rig,None,'OBJECT'); zero(rig); base=ev(); rest={k:world(o,co(o.data)) for k,o in O.items()}
    mv=max((np.abs(base[k]-rest[k]).max(),k) for k in O); chk(mv[0]<2e-3,'neutral pose equals the modelled mesh',f'max shift {mv[0]*1000:.3f} mm on {mv[1]} (limit 2 mm; more means a constraint or driver adds an offset)')
    def ctl(b,p,v,need,only=None):
        if b not in pb or p not in pb[b]: return chk(False,f'control {b}["{p}"]','missing')
        pb[b][p]=float(v); d=ev(); pb[b][p]=0.; m={k:np.linalg.norm(d[k]-base[k],axis=1).max() for k in d if not only or k==only}; k=max(m,key=m.get); chk(m[k]>need,f'control {b}["{p}"] = {v} moves geometry',f'{m[k]*1000:.0f} mm, mostly {k}')
    for p,v in(('blink_L',1),('blink_R',1),('smile',1),('smile',-1),('cheek',1),('jaw_open',1)): ctl('CTRL-face',p,v,5e-3)
    for b in LR('wing_upper'): ctl(b,'fold',1,.2,'DRG_wings_membrane')
    sec('Animation deformation'); acts={a.name:a for a in bpy.data.actions}; have=[n for n in ACTIONS if n in acts]; chk(len(have)==len(ACTIONS),'all contracted actions exist',f'{len(have)}/{len(ACTIONS)}, missing {[n for n in ACTIONS if n not in acts]}')
    Es={k:edges(o.data) for k,o in O.items()}; L0={k:np.linalg.norm(rest[k][e[:,0]]-rest[k][e[:,1]],axis=1) for k,e in Es.items()}; ref={}
    polys=[tuple(p.vertices) for p in O['DRG_body'].data.polygons]; LP={k:st for k,st in LIFT_PARTS.items() if k in O}; gap0={k:skin_gap(rest[k][::st],rest['DRG_body'],polys) for k,st in LP.items()}
    proud={k:g>=.5*np.percentile(g,90) for k,g in gap0.items()}; note('proud height of armour at rest (90th percentile)',{k:f'{np.percentile(g,90)*1000:.1f} mm, {proud[k].sum()} vertices judged' for k,g in gap0.items()})
    for n in have:
        lift={k:[] for k in LP}; sink={k:[] for k in LP}
        def fit(d,i):
            for k,st in LP.items():
                g=skin_gap(d[k][::st],d['DRG_body'],polys)-gap0[k]; j=int(g.argmax()); lift[k].append((g[j],np.percentile(g,99),i,j*st))
                q=np.where(proud[k])[0]; u=-g[q]/gap0[k][q]; j=int(u.argmax()); sink[k].append((u[j],np.percentile(u,99),i,int(q[j])*st,-g[q[j]]))
        a=acts[n]; zero(rig); setact(rig,a,'OBJECT'); s,e=rng(a); T=e-s; pk={0,T//5,2*T//5,T//2,3*T//4,T}; ref[n]={}; A={k:[] for k in O}; lo=(9,'',0)
        for i in sorted(pk|set(range(0,T+1,max(1,T//10)))):
            S.frame_set(s+i); d=deformed(ob); lo=min([lo]+[(x[:,2].min(),k,i) for k,x in d.items()])
            fit(d,i)
            if i in pk: ref[n][i]=d
            for k in O: g=L0[k]>2e-3; A[k].append((np.linalg.norm(d[k][Es[k][:,0]]-d[k][Es[k][:,1]],axis=1)[g]/L0[k][g]))
        bad=[]
        for k in O:
            x=np.concatenate(A[k]); p=np.percentile(x,99) if len(x) else 1
            if not np.isfinite(x).all() or p>(2.5 if 'membrane' in k else 1.8) or (len(x) and x.max()>6): bad.append(f'{k} p99 {p:.2f} max {x.max():.1f}')
        b=np.concatenate(A['DRG_body']); q=np.percentile(b,[.1,1,99,99.9]); chk(not bad and q[1]>.4 and q[3]<3,f'{n}: edge lengths stay sane',f'body ratio p0.1 {q[0]:.2f}, p1 {q[1]:.2f}, p99 {q[2]:.2f}, p99.9 {q[3]:.2f}, max {b.max():.2f}'+(f'; parts over limit: {bad}' if bad else ''))
        seen={x[2] for x in lift['DRG_plates']} if 'DRG_plates' in lift else set(); extra=set()    # fill in every frame between the samples either side of each worst frame
        for x in list(lift.values())+list(sink.values()):
            w=max(x)[2]; extra|=set(range(max([i for i in seen if i<w],default=w),min([i for i in seen if i>w],default=w)+1))
        for i in sorted(extra-seen): S.frame_set(s+i); fit(deformed(ob),i)
        for k,x in lift.items():
            w=max(x); q99=max(y[1] for y in x); chk(w[0]<=LIFT_MAX and q99<=LIFT_P99,f'{n}: {k[4:]} do not lift off the skin',f'extra lift worst {w[0]*1000:.1f} mm (limit {LIFT_MAX*1000:.0f}) at vertex {w[3]}, frame {w[2]}; worst-frame p99 {q99*1000:.1f} mm (limit {LIFT_P99*1000:.0f}); {len(x)} of {T+1} frames')
            x=sink[k]; w=max(x); q99=max(y[1] for y in x); chk(w[0]<=SINK_MAX and q99<=SINK_P99,f'{n}: {k[4:]} do not sink into the skin',f'height lost worst {w[0]:.0%} (limit {SINK_MAX:.0%}) = {w[4]*1000:.1f} mm at vertex {w[3]}, frame {w[2]}; worst-frame p99 {q99:.0%} (limit {SINK_P99:.0%})')
        cl=max(np.linalg.norm(ref[n][0][k]-ref[n][T][k],axis=1).max() for k in O)
        chk(cl<2e-3,f'{n}: loop closes',f'{cl*1000:.2f} mm gap over {T} frames') if n in LOOPS else note(f'{n}: start to end gap',f'{cl*1000:.1f} mm over {T} frames (not a loop)')
        chk(lo[0]>-.06,f'{n}: nothing sinks through the floor',f'lowest {lo[0]*1000:.0f} mm on {lo[1]}, frame {lo[2]} (limit -60; the rest mesh reaches {min(x[:,2].min() for x in rest.values())*1000:.0f})')
    return ref,rest

def reimport(path,ref,rest,ntex):
    kind=path.rsplit('.',1)[1].upper(); sec('Re-imported '+kind)
    if not os.path.exists(path): return chk(False,kind+' exists','missing')
    mb=os.path.getsize(path)/1e6; chk(mb<(25 if kind=='GLB' else 100),kind+' size',f'{mb:.1f} MB'); bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; S.render.fps=24
    if kind=='GLB':
        b=open(path,'rb').read(); j=json.loads(b[20:20+struct.unpack('<I',b[12:16])[0]]); im=j.get('images',[]); req=j.get('extensionsRequired',[]); chk(not req,'no required glTF extensions',req or 'none'); chk(all(i.get('mimeType') in('image/png','image/jpeg') for i in im),'textures are PNG or JPEG',f'{len(im)} images'); note('optional extensions',j.get('extensionsUsed',[])); bpy.ops.import_scene.gltf(filepath=path)
    else: bpy.ops.import_scene.fbx(filepath=path)
    im=[(i.name,tuple(i.size)) for i in bpy.data.images if i.size[0]]; chk(all(max(s)<=2048 for _,s in im) and (im or not ntex),'textures present, 2K or smaller',f'{im} (blend uses {ntex})')
    rig=next((o for o in bpy.data.objects if o.type=='ARMATURE'),None)
    if not chk(rig is not None,'has a skeleton',rig and f'{len(rig.data.bones)} bones'): return
    c=[b.name for b in rig.data.bones if b.name.startswith(('CTRL','MCH','COG'))]; chk(not c,'deform bones only',c or 'yes'); O={key(o):o for o in skinned(rig)}; chk(set(O)==set(rest),'all skinned meshes present',sorted(set(rest)-set(O)) or len(O)); M={}; rm=0
    for k,o in O.items(): d,i=cKDTree(rest[k]).query(world(o,co(o.data)),k=4); i=np.where(d<2e-4,i,i[:,:1]); M[k]=i; rm=max(rm,d[:,0].max())    # coincident seam verts: accept any of them
    chk(rm<1e-3,'rest geometry identical',f'max offset {rm*1000:.3f} mm')
    for n,fr in ref.items():
        A=[a for a in bpy.data.actions if a.name==n or a.name.endswith('|'+n) or a.name.startswith(n+'_')]; f=lambda t:next((a for a in A if any(s.target_id_type==t for s in a.slots)),None); ao,ak=f('OBJECT'),f('KEY')
        if not ao: chk(False,f'clip {n}','missing'); continue
        for p in rig.pose.bones: p.matrix_basis.identity()
        setact(rig,ao,'OBJECT')
        for i in bpy.data.shape_keys: setact(i,ak,'KEY') if ak else None
        s,e=rng(ao); W=[]; al=[]
        for i,d in fr.items():
            S.frame_set(s+i); x=deformed(O.values())
            for k in x: q=np.linalg.norm(x[k][:,None]-d[k][M[k]],axis=-1).min(1); al.append(q); W.append((q.max(),k,i))
        al=np.concatenate(al); w=max(W); chk(np.percentile(al,99)<2e-3 and w[0]<8e-3 and e-s==max(fr),f'clip {n} matches the blend',f'p99 {np.percentile(al,99)*1000:.2f} mm, max {w[0]*1000:.2f} mm ({w[1]}, frame {w[2]}); length {e-s}/{max(fr)} frames')

def main():
    src=os.path.abspath(sys.argv[1]); out=os.path.abspath(sys.argv[2]) if len(sys.argv)>2 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','out'); t=time.time()
    bpy.ops.wm.open_mainfile(filepath=src); rig=bpy.data.objects['RIG_dragon']; O={key(o):o for o in skinned(rig)}
    for o in O.values():
        for m in o.modifiers: m.show_viewport=m.type=='ARMATURE'
    geometry(rig,O); uvs(O); weights(rig,O); ref,rest=animation(rig,O); ntex=sum(1 for i in bpy.data.images if i.users and i.size[0])
    for e in('glb','fbx'): reimport(os.path.join(out,'dragon.'+e),ref,rest,ntex)
    F=[r for r in R if r[0]=='FAIL']; p=sum(r[0]=='PASS' for r in R); print(f'\n{p} passed, {len(F)} failed, {time.time()-t:.0f}s'); esc=lambda s:s.replace('|','/')
    with open(os.path.join(out,'QC.md'),'w') as h:
        h.write(f'# Dragon QC report\n\nSource: `{os.path.basename(src)}`. **{p} checks passed, {len(F)} failed.**\n\nMade by `src/validate.py`. The GLB and FBX were re-imported into Blender and their posed vertices compared with the .blend. Not covered: Unity, Unreal or Maya import, and how the poses look.\n')
        if F: h.write('\n## Failures\n\n'+''.join(f'- **{a}**: {b}\n' for _,a,b in F))
        for s,a,b in R: h.write(f'\n## {a}\n\n| Result | Check | Detail |\n|---|---|---|\n' if s=='#' else f'| {s} | {esc(a)} | {esc(b)} |\n')
    sys.stdout.flush(); os._exit(1 if F else 0)
if __name__=='__main__': main()
