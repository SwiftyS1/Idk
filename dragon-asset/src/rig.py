"""Stage: armature, skin weights, IK, drivers, face shape keys, wing fold."""
import bpy, math, numpy as np
from mathutils import Vector, Matrix, Quaternion
from sculpt import H, EYE, EYED, TAIL, NECK, FL, HL, FT, HT, mouth_z, ss
import parts
V=lambda p:Vector([float(x) for x in p])
PL_K=160; PL_IN=.02; PL_BAND=.16; PL_IT=40        # skin under the belly plates: neighbours averaged, full-trunk margin, fade width (m), smoothing passes
ROOT_W=.9; ROOT_IN=.05; ROOT_FADE=.09; MEM_IT=25; BACK_PIN=.022; WRIST=.045; ROOT_R=.10; WEB_IN=.016; JAW_DEG=24
MEET=-14   # elevation (deg) where closed lids meet; lid rest edges come from parts.UPE / LOE
SIDES=(('.L',1),('.R',-1))
def mx(p,s): return V((p[0]*s,p[1],p[2]))

# ------------------------------------------------------------ helpers used by anim / studio
def rot(pb,axis,deg):
    """Rotate a pose bone about an axis given in armature REST space. Successive calls compose."""
    R=pb.bone.matrix_local.to_3x3().to_quaternion(); q=Quaternion(V(axis).normalized(),math.radians(deg))
    pb.rotation_quaternion=(R.inverted()@q@R)@pb.rotation_quaternion
def reset(rig):
    for pb in rig.pose.bones:
        pb.location=(0,0,0); pb.scale=(1,1,1); pb.rotation_quaternion=(1,0,0,0); pb.rotation_euler=(0,0,0)
    f=rig.pose.bones['CTRL-face']
    for k in('blink_L','blink_R','smile','cheek','jaw_open'): f[k]=0.0
    for s in 'LR': rig.pose.bones['wing_upper.'+s]['fold']=0.0
    rig.update_tag()

# ------------------------------------------------------------ bone table
def table():
    """name -> (head, tail, parent, deform, roll hint)"""
    B={}
    def b(n,h,t,p=None,d=True,z=(0,0,1)): B[n]=(V(h),V(t),p,d,V(z))
    b('root',(0,0,0),(0,-.45,0),None,False); b('COG',(0,.12,.64),(0,.12,.94),'root',False,(0,1,0))
    b('pelvis',(0,.20,.63),(0,.50,.605),'COG'); b('spine',(0,.20,.63),(0,-.04,.67),'COG'); b('chest',(0,-.04,.67),(0,-.27,.88),'spine')
    N=[(0,-.27,.88),(0,-.40,1.06),(0,-.465,1.25),(0,-.52,1.46)]
    for i in range(3): b(f'neck{i+1}',N[i],N[i+1],'chest' if i==0 else f'neck{i}')
    b('head',N[3],H+[0,.03,.40],'neck3',z=(0,1,0))
    jp=H+[0,-.09,-.10]; b('MCH-jaw',jp,jp+[0,-.18,0],'head',False); b('jaw',jp,H+[0,-.60,-.27],'MCH-jaw'); b('tongue',H+[0,-.14,-.10],H+[0,-.54,-.235],'jaw')
    for i in range(7):
        t0=TAIL[i][:3] if i else (0,.50,.605); t1=TAIL[i+1][:3] if i<6 else (0,2.36,.32)
        b(f'tail{i+1}',t0,t1,'pelvis' if i==0 else f'tail{i}')
    b('CTRL-face',H+[0,-.95,.0],H+[0,-.95,.14],'head',False,(0,1,0)); g0=np.array([0,EYE[1],EYE[2]])+[0,-1.5,0]; b('CTRL-gaze',g0,g0+[0,-.12,0],'head',False)
    _,ub,_=parts.frame(EYED)
    for s,k in SIDES:
        m=lambda p:mx(np.asarray(p,float),k)
        b('brow'+s,m(H+[.10,-.27,.285]),m(H+[.28,-.24,.30]),'head'); b('eye'+s,m(EYE),m(EYE+parts.GAZE*.2),'head')
        b('MCH-gaze'+s,m(EYE+parts.GAZE*1.5),m(EYE+parts.GAZE*1.58),'CTRL-gaze',False)
        for l in('up','lo'): b(f'lid_{l}'+s,m(EYE),m(EYE+EYED*.19),'head',z=m(ub))
        o=H+np.array([.345,.115,-.065]); b('ear1'+s,m(o),m(o+[.22,.14,.13]),'head'); b('ear2'+s,m(o+[.22,.14,.13]),m(o+[.44,.27,.28]),'ear1'+s)
        for pre,D,T,pr in(('fore',FL,FT,'chest'),('hind',HL,HT,'pelvis')):
            px,py=D['paw'][0],D['paw'][1]; toe=(px,py-(.045 if pre=='fore' else .05),.066); ball=(px,py-.045,0)
            if pre=='fore':
                b('foreleg_clav'+s,m((.07,-.14,.88)),m(D['shoulder']),pr); b('foreleg_up'+s,m(D['shoulder']),m(D['elbow']),'foreleg_clav'+s,z=(0,-1,0)); b('foreleg_lo'+s,m(D['elbow']),m(D['wrist']),'foreleg_up'+s,z=(0,-1,0))
                b('forefoot'+s,m(D['wrist']),m(toe),'foreleg_lo'+s); f0,fh,ft,last='forefoot',D['wrist'],toe,'forefoot'
            else:
                b('thigh'+s,m(D['hip']),m(D['knee']),pr,z=(0,-1,0)); b('shin'+s,m(D['knee']),m(D['hock']),'thigh'+s,z=(0,-1,0)); b('metatarsus'+s,m(D['hock']),m(D['paw']),'shin'+s)
                b('hindfoot'+s,m(D['paw']),m(toe),'metatarsus'+s); f0,fh,ft,last='metatarsus',D['hock'],D['paw'],'hindfoot'
            b(f'CTRL-{pre}foot'+s,m(ball),m((ball[0],ball[1]-.20,0)),'root',False); b('MCH-'+f0+s,m(fh),m(ft),f'CTRL-{pre}foot'+s,False)
            pole=(px,.35,D['elbow'][2]) if pre=='fore' else (D['knee'][0]+.05,-.45,D['knee'][2]+.05); b(f'CTRL-{pre}pole'+s,m(pole),m(np.array(pole)+[0,0,.08]),'root',False,(0,1,0))
            for i,(t0,t1,t2) in enumerate(T): b(f'{pre}toe{i+1}'+s,m(t0),m(t2),last+s)
        wn=(0,1,.3); b('wing_upper'+s,m(parts.S),m(parts.E_),'chest',z=wn); b('wing_fore'+s,m(parts.E_),m(parts.W),'wing_upper'+s,z=wn)
        for i,c in enumerate(parts.FING):
            P=parts.bez(c,61)
            for j in range(3): b(f'wing_finger{i+1}_{j+1}'+s,m(P[j*20]),m(P[j*20+20]),'wing_fore'+s if j==0 else f'wing_finger{i+1}_{j}'+s,z=wn)
        P=parts.bez(parts.TERT,61)
        for j in range(2): b(f'wing_tert_{j+1}'+s,m(P[j*30]),m(P[j*30+30]),'wing_upper'+s if j==0 else 'wing_tert_1'+s,z=wn)
    for s,k in SIDES:
        P=parts.bez(parts.TERT,61); q=P[0]+(P[30]-P[0])*2; b('MCH-tert'+s,mx(q,k),mx(q+[0,0,.06],k),'chest',False)
    return B

def pole_angle(b,end,pole):
    ax=(end-b.head); pn=ax.cross(pole-b.head); pj=pn.cross(b.tail-b.head); a=b.x_axis.angle(pj)
    return -a if b.x_axis.cross(pj).angle(b.tail-b.head)<1 else a

def armature(ctx):
    a=bpy.data.armatures.new('RIG_dragon'); r=bpy.data.objects.new('RIG_dragon',a); ctx['collection'].objects.link(r); ctx['rig']=r
    for o in bpy.context.selected_objects: o.select_set(False)
    bpy.context.view_layer.objects.active=r; r.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); B=table(); E=a.edit_bones
    for n,(h,t,p,d,z) in B.items():
        e=E.new(n); e.head=h; e.tail=t; e.use_deform=d
        y=(t-h).normalized(); zz=z-y*z.dot(y); e.align_roll(zz if zz.length>.05 else Vector((0,1,0)))
    for n,(h,t,p,d,z) in B.items():
        if p: E[n].parent=E[p]; E[n].use_connect=(E[p].tail-E[n].head).length<1e-6 and d and B[p][3]
    for n in['neck1','head']+[x+s for x in('foreleg_clav','wing_upper') for s in('.L','.R')]: E[n].inherit_scale='NONE'    # chest scale = breathing
    pa={}
    for s,_ in SIDES:
        for u,l,p in(('foreleg_up','foreleg_lo','CTRL-forepole'),('thigh','shin','CTRL-hindpole')): pa[l+s]=pole_angle(E[u+s],E[l+s].tail,E[p+s].head)
    bpy.ops.object.mode_set(mode='OBJECT')
    col={k:a.collections.new(k) for k in('Controls','Face','Body','Limbs','Wings','Tail','Mechanism')}
    for x in a.bones:
        n=x.name; c='Mechanism' if n.startswith('MCH') or n[:4]=='lid_' else 'Face' if n in('CTRL-face','CTRL-gaze','jaw','tongue') or n[:4] in('brow','eye.','ear1','ear2') else 'Controls' if n in('root','COG') or n[:4]=='CTRL' else 'Wings' if n[:4]=='wing' else 'Tail' if n[:4]=='tail' else 'Body' if n in('pelvis','spine','chest','neck1','neck2','neck3','head') else 'Limbs'
        col[c].assign(x)
        x.color.palette='THEME09' if c=='Controls' else 'THEME04' if c=='Face' else 'THEME01' if n.endswith('.L') else 'THEME03' if n.endswith('.R') else 'DEFAULT'
    col['Mechanism'].is_visible=False; r.show_in_front=True
    return r,pa

# ------------------------------------------------------------ weights
def norm4(W):
    # subtract the 5th largest weight instead of cutting it off: at most 4 influences and still continuous across the surface
    O=np.maximum(W-np.partition(W,-5,axis=1)[:,-5:-4],0); O[O<.004]=0; return O/O.sum(1,keepdims=True)
def one_side(W,x,names,band=.035):
    """remove pull from the opposite side's bones; the two sides only blend within `band` of the centre line"""
    f=ss(.5+x/(2*band)); W=W.copy()
    for i,b in enumerate(names):
        if b.endswith('.L'): W[:,i]*=f*(x>-band)
        elif b.endswith('.R'): W[:,i]*=(1-f)*(x<band)
    z=W.sum(1)<1e-6; assert not z.any(),('one_side emptied',int(z.sum())); return W/W.sum(1,keepdims=True)
def coords(m):
    c=np.empty(len(m.vertices)*3); m.vertices.foreach_get('co',c); return c.reshape(-1,3)
def body_weights(ctx,names):
    from scipy.spatial import cKDTree; import scipy.sparse as sp
    r,o=ctx['rig'],ctx['objs']['body']; a=r.data; m=o.data; n=len(m.vertices); co=coords(m)
    ok=lambda b:(b in('pelvis','spine','chest','neck1','neck2','neck3','head') or b[:4]=='tail' or b[:4] in('fore','hind','thig','shin','meta'))
    keep={x.name:x.use_deform for x in a.bones}
    for x in a.bones: x.use_deform=keep[x.name] and ok(x.name)
    for q in bpy.context.selected_objects: q.select_set(False)
    o.select_set(True); r.select_set(True); bpy.context.view_layer.objects.active=r; bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    for x in a.bones: x.use_deform=keep[x.name]
    for md in list(o.modifiers): o.modifiers.remove(md)
    ix={b:i for i,b in enumerate(names)}; W=np.zeros((n,len(names))); gi={g.index:ix[g.name] for g in o.vertex_groups if g.name in ix}
    for v in m.vertices:
        for g in v.groups:
            if g.group in gi: W[v.index,gi[g.group]]=g.weight
    o.vertex_groups.clear(); miss=(W.sum(1)<1e-6); ctx['heat_missing']=int(miss.sum())
    assert miss.mean()<.5,'bone heat failed'
    if miss.any(): W[miss]=W[~miss][cKDTree(co[~miss]).query(co[miss])[1]]
    W/=W.sum(1,keepdims=True)
    e=np.empty(len(m.edges)*2,int); m.edges.foreach_get('vertices',e); e=e.reshape(-1,2)
    A=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr(); A=sp.diags(1/np.asarray(A.sum(1)).ravel())@A
    # limit bone-heat bleed: legs stay on their own side, lower legs off the torso, clavicles off the neck, thighs off the back
    for b,i in ix.items():
        if b[:4] in('fore','hind','thig','shin','meta'):
            k=1 if b.endswith('.L') else -1; W[:,i]*=ss((co[:,0]*k-.004)/.13)
            if b.startswith('foreleg_lo'): W[:,i]*=1-ss((co[:,2]-.46)/.12)
            if b.startswith('shin'): W[:,i]*=1-ss((co[:,2]-.36)/.12)
            if b.startswith('foreleg_clav'): W[:,i]*=(1-ss((co[:,2]-.94)/.14))*ss((co[:,0]*k-.05)/.14)
            if b.startswith('thigh'): W[:,i]*=1-ss((co[:,2]-.74)/.14)
    for sd,_ in SIDES:      # toe heat that climbed the ankle goes back to foot / shin
        for pre,foot,leg,z0 in(('fore','forefoot','foreleg_lo',.13),('hind','metatarsus','shin',.14)):
            t=ss((co[:,2]-z0)/.09); up=ss((co[:,2]-.095)/.05)
            for j in range(1,5):
                i=ix[f'{pre}toe{j}{sd}']; x=W[:,i]*up; W[:,i]-=x; W[:,ix[foot+sd]]+=x*(1-t); W[:,ix[leg+sd]]+=x*t
    none=W.sum(1)<1e-4
    if none.any(): W[none]=W[~none][cKDTree(co[~none]).query(co[none])[1]]
    W/=W.sum(1,keepdims=True)
    toe=[i for b,i in ix.items() if 'toe' in b]; soft=1-np.clip(W[:,toe].sum(1),0,1)[:,None]
    for _ in range(14): W=W*(1-.5*soft)+(A@W)*.5*soft
    W/=W.sum(1,keepdims=True)
    W=one_side(W,co[:,0],names)
    # skull is rigid
    q=co-H; hd=np.clip(ss((co[:,2]-1.40)/.17)+ss((-.655-co[:,1])/.07)*(co[:,2]>1.28),0,1)[:,None]; one=np.zeros((1,len(names))); one[0,ix['head']]=1; W=W*(1-hd)+one*hd
    # jaw: hard split at the lips, tapering to nothing at the mouth corner
    zm=mouth_z(q); dep=zm-q[:,2]; back=np.clip((q[:,1]+.16)/.10,0,1); wd=.003+.09*back; fy=ss((-.13-q[:,1]+np.clip((dep-.012)*1.1,0,.085))/.15)
    j=ss(dep/wd+.5)*fy*ss((q[:,2]+.43)/.09)
    B=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr()
    fr=np.zeros(n,bool); fr[e[np.abs(j[e[:,0]]-j[e[:,1]])>.12].ravel()]=True
    for _ in range(7): fr=(B@fr.astype(float))>0
    fr&=(q[:,1]<-.05)
    for _ in range(400): j=np.where(fr,.5*j+.5*(A@j),j)
    ctx['web']=int(fr.sum()); W=W*(1-j[:,None]); W[:,ix['jaw']]+=j
    # brows push the skin above the eyes
    for s,k in SIDES:
        c=H+np.array([.19*k,-.26,.285]); d=(co-c)/[.13,.10,.055]; g=.75*np.exp(-(d**2).sum(1)); g[g<.03]=0; W=W*(1-g[:,None]); W[:,ix['brow'+s]]+=g
    return norm4(W),co
def assign(o,W,names):
    for i,b in enumerate(names):
        k=np.where(W[:,i]>0)[0]
        if len(k):
            g=o.vertex_groups.new(name=b); w=np.round(W[k,i],4)
            for x in np.unique(w): g.add(k[w==x].tolist(),float(x),'REPLACE')
def adjacency(m):
    import scipy.sparse as sp
    n=len(m.vertices); e=np.empty(len(m.edges)*2,int); m.edges.foreach_get('vertices',e); e=e.reshape(-1,2)
    A=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr(); return sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
def relax_membrane(ctx,o,c,X,body):
    '''spread weights evenly across each wing panel; vertices under a finger/arm or glued to the back stay put'''
    from scipy.spatial import cKDTree
    ax=[]
    for f in parts.FING: ax.append(parts.bez(f,80))
    ax+= [np.linspace(parts.S,parts.E_,40),np.linspace(parts.E_,parts.W,40)]; a=np.vstack(ax); a=np.vstack([a,a*[-1,1,1]])
    c2=np.c_[np.abs(c[:,0]),c[:,1:]]; dw=np.linalg.norm(c2-parts.W,axis=1); near_arm=cKDTree(a).query(c)[0]
    hub=dw<.02      # fan vertex shared by all fingers: it sits on the wrist pivot, but must not leak finger 1 into the other panels
    root=np.linalg.norm(c2-parts.S,axis=1)<ROOT_R          # let the arm / back transition spread out near the shoulder
    pin=((near_arm<.030)&(dw>WRIST)&~root)|(body.query(c)[0]<BACK_PIN)|((near_arm<.012)&~root)|hub; import scipy.sparse as sp; A=adjacency(o.data)@sp.diags((~hub).astype(float)); A=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1e-9))@A; lone=np.asarray(A.sum(1)).ravel()<.5; pin|=lone
    for _ in range(MEM_IT): Y=A@X; X=np.where(pin[:,None],X,.4*X+.6*Y)
    return X
def skin_binder(o):
    """exact binding: each point takes the interpolated weights of the skin point it sits on, so it can neither lift off nor sink in"""
    from mathutils.bvhtree import BVHTree
    co=coords(o.data); T=[(p.vertices[0],p.vertices[i],p.vertices[i+1]) for p in o.data.polygons for i in range(1,len(p.vertices)-1)]; t=BVHTree.FromPolygons(co.tolist(),T)
    def bind(p,W):
        I=np.empty((len(p),3),int); B=np.empty((len(p),3))
        for i,q in enumerate(p.tolist()):
            h,_,j,_=t.find_nearest(q); I[i]=T[j]; a=co[I[i]]; u,v,w=a[1]-a[0],a[2]-a[0],np.array(h)-a[0]; uu,uv,vv,wu,wv=u@u,u@v,v@v,w@u,w@v; d=uu*vv-uv*uv
            y,z=(vv*wu-uv*wv)/d,(uu*wv-uv*wu)/d; B[i]=1-y-z,y,z
        B=np.clip(B,0,1); B/=B.sum(1,keepdims=True); return (W[I]*B[:,:,None]).sum(1)
    return bind
def wing_root(W,co,ix):
    """the ring of skin around each wing bone turns with it, so no slot opens where the bone leaves the body"""
    W=W.copy()
    for s,k in SIDES:
        a=np.array(parts.S)*[k,1,1]; d=np.array(parts.E_)*[k,1,1]-a; t=np.clip((co-a)@d/(d@d),0,1); r=np.linalg.norm(co-a-t[:,None]*d,axis=1)
        w=ROOT_W*(1-ss((r-ROOT_IN)/ROOT_FADE))[:,None]; W=W*(1-w); W[:,ix['wing_upper'+s]]+=w[:,0]
    return norm4(W)
def under_plates(ctx,W,co,near,ix,names):
    '''skin below the belly armour follows the trunk only, fading back to normal leg weights just outside the plate edge'''
    from scipy.spatial import cKDTree
    o=ctx['objs']['plates']; pc=coords(o.data)
    d=cKDTree(pc).query(co)[0]; legs=[i for b,i in ix.items() if b[:4] in('thig','shin','fore','hind','meta')]
    m=(1-ss((d-PL_IN)/PL_BAND))*(1-ss((co[:,2]-1.12)/.14)); k=np.where(m>0)[0]
    T=near(co[k],PL_K,.12); lim=T[:,legs].sum(1); T[:,legs]=0; bad=T.sum(1)<.05; m[k[bad]]=0; T[bad]=W[k][bad]; T/=T.sum(1,keepdims=True)
    X=W.copy(); X[k]=W[k]*(1-m[k,None])+T*m[k,None]; A=adjacency(ctx['objs']['body'].data); q=np.clip(m*4,0,1)*np.clip(1-m*.5,0,1)
    for _ in range(PL_IT): X=X*(1-.5*q[:,None])+(A@X)*.5*q[:,None]
    return norm4(one_side(X,co[:,0],names))
def skin(ctx):
    from scipy.spatial import cKDTree
    r=ctx['rig']; names=[b.name for b in r.data.bones if b.use_deform]; ix={b:i for i,b in enumerate(names)}
    W,co=body_weights(ctx,names); t=cKDTree(co); allw={}
    def near(p,kk=6,soft=.004):
        d,i=t.query(p,k=kk); u=1/(d+soft); return (W[i]*u[...,None]).sum(-2)/u.sum(-1)[...,None]
    W=under_plates(ctx,W,co,near,ix,names); W=wing_root(W,co,ix); bind=skin_binder(ctx['objs']['body'])
    for k,o in ctx['objs'].items():
        X=W
        if k!='body':
            c=coords(o.data); X=np.zeros((len(c),len(names))); w=ctx['weights'][k]; un=np.array([x is None for x in w]); isl=np.asarray(ctx['isl'][k])
            if un.any():
                if k in('plates','scales'): X[un]=one_side(bind(c[un],W),c[un][:,0],names)
                else:
                    ids=np.unique(isl[un]); cen=np.array([c[isl==i][:(8 if k=='spikes' else None)].mean(0) for i in ids]); X[un]=one_side(near(cen),cen[:,0],names)[np.searchsorted(ids,isl[un])]
            wing=k.startswith('wings'); cn=one_side(near(c,4),c[:,0],names) if wing else None
            for i in np.where(~un)[0]:
                for b,x in w[i].items():
                    if wing and b=='spine': X[i]+=cn[i]*x      # membrane root is glued to the back skin
                    else: X[i,ix[b]]+=x
            if k=='wings_membrane': X=relax_membrane(ctx,o,c,X,t)
            X=norm4(X)
        allw[k]=X; assign(o,X,names); o.parent=r; o.matrix_parent_inverse=Matrix.Identity(4); md=o.modifiers.new('Armature','ARMATURE'); md.object=r
    ctx['skin']=allw; ctx['bone_names']=names

# ------------------------------------------------------------ constraints, drivers, shape keys
def drv(idb,path,expr,vars,idx=-1):
    f=idb.driver_add(path,idx) if idx>=0 else idb.driver_add(path); d=f.driver; d.type='SCRIPTED'
    for n,(ob,p) in vars.items(): v=d.variables.new(); v.name=n; v.type='SINGLE_PROP'; v.targets[0].id=ob; v.targets[0].data_path=p
    d.expression=expr; return f
def constraints(ctx,pa):
    r=ctx['rig']; P=r.pose.bones
    for p in P: p.rotation_mode='QUATERNION'
    def prop(pb,n,lo,hi,desc): pb[n]=0.0; pb.id_properties_ui(n).update(min=lo,max=hi,soft_min=lo,soft_max=hi,default=0.0,description=desc)
    f=P['CTRL-face']; prop(f,'blink_L',0.,1.,'Close left eye'); prop(f,'blink_R',0.,1.,'Close right eye'); prop(f,'smile',-1.,1.,'Frown .. smile'); prop(f,'cheek',0.,1.,'Raise cheeks'); prop(f,'jaw_open',0.,1.,'Open mouth')
    fp=lambda n:(r,f'pose.bones["CTRL-face"]["{n}"]')
    J=P['MCH-jaw']; J.rotation_mode='XYZ'
    sx=1 if J.bone.matrix_local.to_3x3().col[0].x>0 else -1; drv(J,'rotation_euler',f'{sx*math.radians(JAW_DEG):.5f}*j',dict(j=fp('jaw_open')),0)   # +X world = nose-down
    for s,k in SIDES:
        for u,l,t,pole in(('foreleg_up','foreleg_lo','forefoot','CTRL-forepole'),('thigh','shin','metatarsus','CTRL-hindpole')):
            c=P[l+s].constraints.new('IK'); c.target=r; c.subtarget='MCH-'+t+s; c.pole_target=r; c.pole_subtarget=pole+s; c.pole_angle=pa[l+s]; c.chain_count=2; c.use_stretch=False; c.iterations=200
            c=P[t+s].constraints.new('COPY_ROTATION'); c.target=r; c.subtarget='MCH-'+t+s
        c=P['eye'+s].constraints.new('DAMPED_TRACK'); c.target=r; c.subtarget='MCH-gaze'+s; c.track_axis='TRACK_Y'
        b=fp('blink_'+s[1])
        for l,e in(('up',f'-{math.radians(parts.UPE-MEET+1):.4f}*min(max(b,0),1)-{math.radians(5):.4f}*c*(1-b)'),('lo',f'{math.radians(MEET-parts.LOE):.4f}*min(max(b,0),1)+(1-b)*({math.radians(9):.4f}*max(m,0)+{math.radians(12):.4f}*c)')):
            p=P[f'lid_{l}'+s]; p.rotation_mode='XYZ'; X=p.bone.matrix_local.to_3x3().col[0].x; sg='' if X<0 else '-'
            v=dict(b=b,c=fp('cheek'))
            if l=='lo': v['m']=fp('smile')
            drv(p,'rotation_euler',f'{sg}({e})',v,0)
def shapekeys(ctx):
    r,o=ctx['rig'],ctx['objs']['body']; m=o.data; co=coords(m); q=co-H; sg=np.sign(q[:,0]); q2=np.c_[np.abs(q[:,0]),q[:,1],q[:,2]]
    o.shape_key_add(name='Basis'); re=np.linalg.norm(q2-(EYE-H),axis=1); safe=ss((re-.185)/.05)          # leave the eye socket alone
    g=lambda c,s:np.exp(-(((q2-np.array(c))/np.array(s))**2).sum(1))
    corner=g((.37,-.17,-.085),(.11,.12,.085))*safe; apple=g((.33,-.17,-.02),(.11,.12,.07))*safe; lip=g((0,-.60,-.23),(.16,.14,.05)); cheek=g((.27,-.33,-.075),(.11,.12,.055))*ss((re-.172)/.04)
    D={'Smile':np.c_[corner*.022+apple*.014,corner*.020,corner*.042+apple*.012-lip*.006],'Frown':np.c_[-corner*.012,-corner*.010,-corner*.048+lip*.010],'CheekUp':np.c_[apple*.022+cheek*.006,-cheek*.008,apple*.022+cheek*.020]}
    for k,d in D.items():
        d=d*{'Smile':1.6,'Frown':1.45,'CheekUp':1.2}[k]; d[np.abs(d).max(1)<2e-4]=0; d[:,0]*=sg; sk=o.shape_key_add(name=k,from_mix=False); sk.data.foreach_set('co',(co+d).ravel()); sk.slider_min=0; sk.slider_max=1
        n_,e={'Smile':('smile','max(p,0)'),'Frown':('smile','max(-p,0)'),'CheekUp':('cheek','p')}[k]; drv(sk,'value',e,dict(p=(r,f'pose.bones["CTRL-face"]["{n_}"]')))
    m.shape_keys.name='DRG_body_keys'

FOLD={  # bone -> (direction, membrane back-face normal) of a bat-style folded LEFT wing lying along the flank, armature space
 'wing_upper':((.42,.86,.16),(-.9,.35,.1)),'wing_fore':((.16,-.86,.20),(-1,-.1,.1)),
 'wing_finger1_1':((.06,.97,-.10),(-1,.05,.1)),'wing_finger1_2':((-.02,.96,-.26),(-1,0,.1)),'wing_finger1_3':((-.10,.92,-.38),(-1,-.1,.1)),
 'wing_finger2_1':((.07,.95,-.22),(-1,.05,.1)),'wing_finger2_2':((-.01,.93,-.36),(-1,0,.1)),'wing_finger2_3':((-.09,.88,-.46),(-1,-.1,.1)),
 'wing_finger3_1':((.08,.91,-.36),(-1,.05,.1)),'wing_finger3_2':((.0,.88,-.47),(-1,0,.1)),'wing_finger3_3':((-.07,.82,-.56),(-1,-.1,.1)),
 'wing_finger4_1':((.08,.84,-.50),(-1,.05,.1)),'wing_finger4_2':((.0,.80,-.60),(-1,0,.1)),'wing_finger4_3':((-.06,.74,-.67),(-1,-.1,.1)),
 'wing_tert_1':((-.02,.10,-.85),(-1,0,.1)),'wing_tert_2':((-.08,-.02,-.92),(-1,0,.1))}
def frame_(d,n):
    d=V(d).normalized(); n=V(n); n=(n-d*n.dot(d)).normalized(); return Matrix((d,n,d.cross(n))).transposed()
def fold(ctx):
    """Fold is authored once as a pose action and driven through ACTION constraints, so FK stays free on top."""
    r=ctx['rig']; P=r.pose.bones; act=bpy.data.actions.new('MCH_WingFoldPose'); act.use_fake_user=True; r.animation_data_create(); r.animation_data.action=act
    N0=V(np.cross(parts.W-parts.S,np.array(parts.FING[1][3])-parts.S)); N0*=(1 if N0.y>0 else -1); fl=Matrix.Diagonal((-1,1,1))
    # world-space path: rest -> half folded (fingers already swept back and down) -> folded; keyed every frame
    Q={}; N=N0.normalized()
    for n,(d,nn) in FOLD.items():
        b=P[n+'.L'].bone; r0=(b.tail_local-b.head_local).normalized(); d=V(d).normalized(); nn=V(nn).normalized(); m=r0*.5+d*.6
        if 'finger' in n: m=m.normalized(); m.z=min(m.z,-.12-.10*int(n[11]))
        A=frame_(r0,N).transposed(); Q[n]=(Quaternion(),(frame_(m,N+nn)@A).to_quaternion(),(frame_(d,nn)@A).to_quaternion())
    def path(n,t):
        q0,q1,q2=Q[n]; a=q0.slerp(q1,min(1,t*2)) if t<=.5 else q1.slerp(q2,t*2-1)
        lo,hi=q0.slerp(q1,min(1,t*2)),q1.slerp(q2,max(0,t*2-1)); w=float(ss((t-.35)/.3)); return lo.slerp(hi,w).to_matrix()     # rounded corner at the middle pose
    prev={}
    for fr in range(21):
        T0={n:path(n,fr/20) for n in FOLD}
        for s,k in SIDES:
            T={n:(q if k>0 else fl@q@fl) for n,q in T0.items()}
            for n in FOLD:
                p=P[n+s]; par=p.parent.name[:-2]; L=(T[par].transposed()@T[n]) if par in T else T[n]; R=p.bone.matrix_local.to_3x3(); q=(R.transposed()@L@R).to_quaternion()
                if q.dot(prev.get(n+s,Quaternion()))<0: q.negate()
                prev[n+s]=q; p.rotation_quaternion=q; p.keyframe_insert('rotation_quaternion',frame=fr,group=n+s)
    for s,k in SIDES:
        up=P['wing_upper'+s]; up['fold']=0.0; up.id_properties_ui('fold').update(min=0.,max=1.,soft_min=0.,soft_max=1.,default=0.,description='0 spread, 1 folded')
    r.animation_data.action=None
    for s,_ in SIDES:
        for n in FOLD:
            c=P[n+s].constraints.new('ACTION'); c.name='WingFold'; c.use_eval_time=True; c.action=act
            if act.slots: c.action_slot=act.slots[0]
            c.frame_start=0; c.frame_end=20; c.mix_mode='BEFORE_SPLIT'; drv(c,'eval_time','min(max(f,0),1)',dict(f=(r,f'pose.bones["wing_upper{s}"]["fold"]')))
    reset(r)

def tert_aim(ctx):
    """trailing arm strut keeps aiming at the flank, so the body-side membrane is not torn sideways; fades out as the wing folds"""
    r=ctx['rig']
    for s,_ in SIDES:
        c=r.pose.bones['wing_tert_1'+s].constraints.new('DAMPED_TRACK'); c.name='FlankAim'; c.target=r; c.subtarget='MCH-tert'+s; c.track_axis='TRACK_Y'
        drv(c,'influence','.9*(1-min(max(f,0),1))',dict(f=(r,f'pose.bones["wing_upper{s}"]["fold"]')))

def apply(ctx):
    r,pa=armature(ctx); skin(ctx); constraints(ctx,pa); shapekeys(ctx); fold(ctx); tert_aim(ctx); bpy.context.view_layer.update()
    print('rig: bones',len(r.data.bones),'deform',len(ctx['bone_names']),'heat-missing verts',ctx['heat_missing'])
