"""Body UVs, PBR textures (real image files in ../textures) and Principled materials.
Everything heavy is cached: body UVs + bakes are keyed on a hash of the mesh and of the relevant section of this file."""
import bpy,bmesh,os,inspect,hashlib,fcntl,numpy as np,sculpt,tex_parts,tex_eye
from PIL import Image
from scipy.ndimage import gaussian_filter,zoom
from sculpt import H,EYE,ER,ss,mouth_z,FL,HL
HERE=os.path.dirname(os.path.abspath(__file__)); TEX=os.path.normpath(HERE+'/../textures'); os.makedirs(TEX,exist_ok=True)
WORK=os.environ.get('DRAGON_WORK','/tmp/claude-0/s/039046603321/scratchpad')
hx=lambda s:np.array([int(s[i:i+2],16) for i in(0,2,4)])/255.
lin=lambda c:np.where(c<=.04045,c/12.92,((np.maximum(c,0)+.055)/1.055)**2.4)
PEARL,IVORY,SILVER,LAV,VIOLET,HORN,OBS,ICE=[hx(x) for x in('F2F0F5','FFF0D6','C7D2E5','C8BDD9','8F87A7','E8DDC8','10121D','BDE8FF')]
CHAMP=hx('F3DDB4'); MAUVE=hx('A8667A'); DEEP=hx('4E3548')
mix=lambda a,b,t:a*(1-np.asarray(t)[...,None])+b*np.asarray(t)[...,None]
RES=4096
# ------------------------------------------------------------ body analysis
_s=inspect.getsource(sculpt.head); assert 'd0=d' in _s                  # uncarved head = sculpt.head up to its d0 line
_ns=dict(vars(sculpt)); exec(_s[:_s.index('d0=d')].replace('def head','def head0')+'return d,q\n',_ns)
def head0(p): p=p.astype(np.float32).copy(); p[...,0]=np.abs(p[...,0]); return _ns['head0'](p)
def analyse(P):
    d,q=head0(P); a=P.copy(); a[:,0]=np.abs(a[:,0]); re=np.linalg.norm(a-EYE,axis=1); near=np.linalg.norm(P-H,axis=1)<.95
    zm=mouth_z(q); sock=near&(re<ER+.0145)
    mouth=near&~sock&(d<-.013)&(np.abs(q[:,2]-zm)<.085)&(q[:,1]<-.10)
    return dict(d=d,q=q,re=re,sock=sock,mouth=mouth,zm=zm,near=near)
def labels(P,F,N,A):
    c=P[F].mean(1); x=np.abs(c[:,0]); y,z=c[:,1],c[:,2]; L=np.zeros(len(F),int); left=c[:,0]>0
    head=(z>1.47)|((y<-.80)&(z>1.33)); tail=(y>.80)&(z<1.)
    fore=(y<-.02)&(x>.165)&(z<.60); hind=(y>.0)&(x>.165)&(z<.50)&(y<.80)
    L[head]=1; L[tail]=2; L[fore]=np.where(x[fore]>FL['elbow'][0],3,4); L[hind]=np.where(x[hind]>HL['knee'][0],5,6)
    L[(z<.150)&fore]=7; L[(z<.150)&hind]=8
    L[(N[:,2]<-.45)&(z<.07)&fore]=9; L[(N[:,2]<-.45)&(z<.07)&hind]=10
    L[head&(y>H[1]+.16)]=11
    L[A['mouth'][F].sum(1)>=3]=12; L[A['sock'][F].sum(1)>=3]=13
    return L*2+left
def adjacency(F):
    e=np.sort(np.stack([F,np.roll(F,-1,1)],-1).reshape(-1,2),1); f=np.repeat(np.arange(len(F)),F.shape[1]); k=e[:,0]!=e[:,1]; e,f=e[k],f[k]
    o=np.lexsort((e[:,1],e[:,0])); e,f=e[o],f[o]; m=(e[1:]==e[:-1]).all(1); return np.stack([f[:-1][m],f[1:][m]],1),e[:-1][m]
def clean(L,F,minf=60):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    ad,_=adjacency(F); n=len(F); M=L.max()+1
    G=coo_matrix((np.ones(2*len(ad)),(np.r_[ad[:,0],ad[:,1]],np.r_[ad[:,1],ad[:,0]])),(n,n)).tocsr(); keep=(L//2)>=12
    for _ in range(6):                                  # majority filter straightens the seams, never across the mirror plane
        V=np.zeros((n,M)); V[np.arange(n),L]=1; S=G@V+1.5*V; new=S.argmax(1); L=np.where(keep|(new%2!=L%2)|((new//2)>=12),L,new)
    for _ in range(12):
        a=ad[L[ad[:,0]]==L[ad[:,1]]]; k,c=connected_components(coo_matrix((np.ones(len(a)),(a[:,0],a[:,1])),(n,n)),directed=False); small=np.bincount(c)[c]<minf
        if not small.any(): break
        V=np.zeros((n,M)); V[np.arange(n),L]=1; V[small]=0; S=G@V; t=small&(S.sum(1)>0)
        if not t.any(): break
        L=np.where(t,S.argmax(1),L)
    return L,c
def unwrap(o,L):
    me=o.data; bm=bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for e in bm.edges: e.seam=len(e.link_faces)==2 and L[e.link_faces[0].index]!=L[e.link_faces[1].index]
    bm.to_mesh(me); bm.free(); bpy.context.view_layer.objects.active=o
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED',margin=.002); bpy.ops.uv.minimize_stretch(iterations=60); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True,margin=.004,margin_method='FRACTION'); bpy.ops.object.mode_set(mode='OBJECT')
# ------------------------------------------------------------ body colour
def body_colour(P,N,A,plates):
    from scipy.spatial import cKDTree
    y,z=P[:,1],P[:,2]; n=len(P); c=np.repeat(PEARL[None],n,0)
    c=mix(c,SILVER,ss((N[:,2]-.1)/.9)*ss((y+.75)/.5)*.30)
    c=mix(c,SILVER,.04*ss((.42-z)/.42)*(y<.8)); c=mix(c,SILVER,.45*ss((y-.9)/1.0))
    c=mix(c,mix(SILVER,VIOLET,.25),.35*ss((-N[:,2]-.1)/.8)*(z<1.2)*(1-.7*ss((.20-z)/.08))); c=mix(c,mix(SILVER,VIOLET,.35),.50*A['cav']*(z<.16))      # crease shade between toes        # cool under-planes
    dp=cKDTree(plates).query(P)[0]; c=mix(c,IVORY,.95*ss((.040-dp)/.040))
    q=A['q']; near=A['near']
    ck=np.exp(-(((q[:,0]-.315)/.085)**2+((q[:,1]+.20)/.10)**2+((q[:,2]+.075)/.050)**2))*near; c=mix(c,mix(ICE,LAV,.45),.55*ck)
    c=mix(c,LAV,.42*near*np.exp(-((A['re']-(ER+.030))/.018)**2)); c=mix(c,SILVER,.28*near*ss((q[:,1]-.02)/.28))
    c=mix(c,mix(LAV,MAUVE,.4),.40*near*np.exp(-((q[:,2]-A['zm'])/.011)**2)*ss((-.20-q[:,1])/.12)*(A['d']>-.03))
    nd=np.linalg.norm((q-np.array([.112,-.665,-.012]))/[.030,.06,.024],axis=1); c=mix(c,mix(VIOLET,DEEP,.75),.92*near*ss((1.20-nd)/.70))
    m=A['mouth']; c[m]=mix(MAUVE,DEEP,ss((-A['d'][m]-.02)/.10)); c[A['sock']]=mix(VIOLET,DEEP,.6)
    return np.clip(c,0,1)
def nodes(mt): mt.use_nodes=True; nt=mt.node_tree; nt.nodes.clear(); return nt,nt.nodes.new
def bake_body(o):
    S=bpy.context.scene; eng=S.render.engine; S.render.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.samples=1
    slots=[s.material for s in o.material_slots]; mt=bpy.data.materials.new('_bake'); nt,new=nodes(mt); lk=nt.links.new
    out=new('ShaderNodeOutputMaterial'); at=new('ShaderNodeAttribute'); at.attribute_name='PaintSrc'; tc=new('ShaderNodeNewGeometry')
    def noise(sc,det=3.): k=new('ShaderNodeTexNoise'); k.inputs['Scale'].default_value=sc; k.inputs['Detail'].default_value=det; lk(tc.outputs['Position'],k.inputs['Vector']); return k
    def rng(src,a,b):
        k=new('ShaderNodeMapRange'); lk(src,k.inputs[0])
        for i,v in enumerate((.3,.7,a,b)): k.inputs[i+1].default_value=v
        return k.outputs[0]
    ramp=new('ShaderNodeMix'); ramp.data_type='RGBA'; lk(rng(noise(5.).outputs[0],0,1),ramp.inputs[0]); ramp.inputs[6].default_value=(.93,.95,1,1); ramp.inputs[7].default_value=(1,1,1,1)
    mx=new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; lk(at.outputs['Color'],mx.inputs[6]); lk(ramp.outputs[2],mx.inputs[7])
    em=new('ShaderNodeEmission'); lk(mx.outputs[2],em.inputs[0]); n2=noise(26.,4.); em2=new('ShaderNodeEmission'); lk(rng(n2.outputs[0],.36,.50),em2.inputs[0])
    vo=new('ShaderNodeTexVoronoi'); vo.feature='SMOOTH_F1'; vo.inputs['Scale'].default_value=62; vo.inputs['Smoothness'].default_value=.35; lk(tc.outputs['Position'],vo.inputs['Vector'])
    iv=new('ShaderNodeMath'); iv.operation='MULTIPLY'; iv.inputs[1].default_value=-1; lk(vo.outputs[0],iv.inputs[0]); ad=new('ShaderNodeMath'); ad.operation='MULTIPLY_ADD'; lk(n2.outputs[0],ad.inputs[0]); ad.inputs[1].default_value=.35; lk(iv.outputs[0],ad.inputs[2])
    bu=new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.22; bu.inputs['Distance'].default_value=.006; lk(ad.outputs[0],bu.inputs['Height']); df=new('ShaderNodeBsdfDiffuse'); lk(bu.outputs[0],df.inputs['Normal'])
    im=new('ShaderNodeTexImage'); nt.nodes.active=im; o.data.materials.clear(); o.data.materials.append(mt); o.data.polygons.foreach_set('material_index',np.zeros(len(o.data.polygons),np.int32))
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active=o; o.select_set(True); res={}
    for nm,sh,ty in(('c',em,'EMIT'),('r',em2,'EMIT'),('n',df,'NORMAL')):
        i=bpy.data.images.new('_b_'+nm,RES,RES,float_buffer=True,is_data=True); im.image=i; lk(sh.outputs[0],out.inputs[0]); bpy.ops.object.bake(type=ty,margin=24,use_clear=True)
        a=np.empty(RES*RES*4,np.float32); i.pixels.foreach_get(a); res[nm]=a.reshape(RES,RES,4)[::-1,:,:3].copy(); bpy.data.images.remove(i)
    s=np.clip(res['c'],0,1); save('body_basecolor',np.where(s<=.0031308,s*12.92,1.055*s**(1/2.4)-.055)); orm('body_roughness',res['r'][...,0]); save('body_normal',res['n'])
    o.data.materials.clear(); [o.data.materials.append(s) for s in slots]; bpy.data.materials.remove(mt); S.render.engine=eng
# ------------------------------------------------------------ numpy textures  (row 0 = v 1)
def save(n,a):
    t=f'{TEX}/.{n}.{os.getpid()}.png'; Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)).save(t,compress_level=6); os.replace(t,f'{TEX}/{n}.png')
def orm(n,r): save(n,np.stack([np.ones_like(r),r,np.zeros_like(r)],-1))      # glTF layout: G = roughness
def normal(n,h,k):
    dy,dx=np.gradient(h); N=np.stack([-dx*k,dy*k,np.ones_like(h)],-1); N/=np.linalg.norm(N,axis=-1,keepdims=True); save(n,N*.5+.5)
def nse(w,h,cx,cy,seed): r=np.random.default_rng(seed); a=zoom(r.random((cy+3,cx+3)),(h/cy,w/cx),order=3)[:h,:w]; return (a-a.min())/(a.max()-a.min())
def grid(w,h): v,u=np.meshgrid(1-(np.arange(h)+.5)/h,(np.arange(w)+.5)/w,indexing='ij'); return u,v
def tex_small():
    u,v=grid(1024,1024); fib=nse(1024,1024,60,8,1)
    b=nse(1024,1024,90,90,6); save('tongue_basecolor',mix(hx('C9808F'),hx('DE9DA6'),v)*(1-.08*b)[...,None]); orm('tongue_roughness',.28+.15*b); normal('tongue_normal',gaussian_filter(b,2),5)
    save('lash_basecolor',mix(hx('2B2A3C'),VIOLET*.62,ss((v-.55)/.45)*.6)); orm('lash_roughness',np.full_like(b,.42)); normal('lash_normal',gaussian_filter(fib,2),4)
    save('lid_basecolor',mix(mix(PEARL,LAV,.62),mix(PEARL,LAV,.30),ss(v/.5))*(1-.02*b)[...,None]); orm('lid_roughness',.36+.1*b); normal('lid_normal',gaussian_filter(b,2),2)
# ------------------------------------------------------------ materials
def img(f,data):
    i=bpy.data.images.get(f) or bpy.data.images.load(f'{TEX}/{f}.png'); i.name=f; i.colorspace_settings.name='Non-Color' if data else 'sRGB'; return i
def principled(name,tex,nstr=1.,emission=0,**kw):
    mt=bpy.data.materials.get(name) or bpy.data.materials.new(name); nt,new=nodes(mt); lk=nt.links.new; out=new('ShaderNodeOutputMaterial'); p=new('ShaderNodeBsdfPrincipled'); lk(p.outputs[0],out.inputs[0]); out.location=(300,0)
    def T(s,data,y): t=new('ShaderNodeTexImage'); t.image=img(f'{tex}_{s}',data); t.location=(-700,y); return t.outputs[0]
    lk(T('basecolor',0,300),p.inputs['Base Color']); sp=new('ShaderNodeSeparateColor'); sp.location=(-350,0); lk(T('roughness',1,0),sp.inputs[0]); lk(sp.outputs[1],p.inputs['Roughness'])
    nm=new('ShaderNodeNormalMap'); nm.location=(-350,-300); nm.inputs[0].default_value=nstr; lk(T('normal',1,-300),nm.inputs[1]); lk(nm.outputs[0],p.inputs['Normal'])
    if emission: lk(T('emission',0,-600),p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value=emission
    for k,v in kw.items(): p.inputs[k.replace('_',' ')].default_value=v
def materials():
    sub=dict(Subsurface_Weight=.14,Subsurface_Radius=(1.,.72,.62),Subsurface_Scale=.035); pearl=dict(Coat_Weight=.22,Coat_Roughness=.28,Thin_Film_Thickness=330.,Thin_Film_IOR=1.38)
    M=dict(Skin=('body',1.,{**sub,**pearl}),Skin_Lid=('lid',1.,{**sub,**pearl}),Scale=('scale',.8,{**sub,'Subsurface_Weight':.06,'Coat_Weight':.35,'Coat_Roughness':.20}),
      Plate=('plate',.7,{**sub,'Subsurface_Weight':.18,'Coat_Weight':.18,'Coat_Roughness':.25}),Horn=('horn',.8,dict(Subsurface_Weight=.10,Subsurface_Radius=(1.,.7,.45),Subsurface_Scale=.03,Coat_Weight=.4,Coat_Roughness=.15)),
      Spike=('spike',.8,{**sub,**pearl,'Subsurface_Weight':.2}),WingBone=('wingbone',.8,{**sub,**pearl}),Membrane=('membrane',.7,dict(Transmission_Weight=.15,Subsurface_Weight=.15,Subsurface_Radius=(1.,.8,1.),Subsurface_Scale=.03,IOR=1.18,Coat_Weight=.10,Coat_Roughness=.35,Sheen_Weight=.10)),
      Tongue=('tongue',1.,{**sub,'Subsurface_Weight':.25,'Coat_Weight':.3,'Coat_Roughness':.15}),Lash=('lash',1.,{}),MouthInterior=('body',.6,{**sub,'Subsurface_Weight':.2,'Coat_Weight':.25,'Coat_Roughness':.2}),Eye=('eye',0.,dict(emission=.9,Specular_IOR_Level=.22,Coat_Weight=.35,Coat_Roughness=.14,IOR=1.45)))
    for k,(t,n,kw) in M.items(): principled(k,t,n,**kw)
def remap(objs,isl):
    def g(o): u=o.data.uv_layers[0].data; a=np.empty(len(u)*2,np.float32); u.foreach_get('uv',a); li=np.empty(len(u),int); o.data.loops.foreach_get('vertex_index',li); return u,a.reshape(-1,2),li
    u,a,_=g(objs['eyes']); d=a-.5; r=np.linalg.norm(d,axis=1); k=np.where(r>1e-6,.5*np.clip(2*r,0,1)**.6/np.maximum(r,1e-6),0); u.foreach_set('uv',(.5+d*k[:,None]).astype(np.float32).ravel())
    u,a,li=g(objs['scales']); s=np.asarray(isl['scales']); k=np.random.default_rng(1).integers(0,8,s.max()+1)[s[li]]; u.foreach_set('uv',np.stack([(k%4+.03+.94*a[:,0])/4,(k//4+.02+.96*a[:,1])/2],1).astype(np.float32).ravel())
    for k in('ears_membrane',):                          # the ear fin uses 3 of the 5 membrane panels
        u,a,_=g(objs[k]); a=a*[tex_parts.EAR_U,1]; u.foreach_set('uv',a.astype(np.float32).ravel())
    for k in('wings_membrane','ears_membrane'):           # triangles sharing the wrist vertex: keep each inside its own panel
        u,a,_=g(objs[k]); a=a.copy()
        for p in objs[k].data.polygons:
            i=np.array(p.loop_indices); z=a[i,1]<1e-6
            if z.any() and not z.all() and np.ptp(a[i,0])>.21: a[i[z],0]=a[i[~z],0].mean()
        u.foreach_set('uv',a.astype(np.float32).ravel())
    for o in objs.values():                               # rims / lips whose UVs collapse to a line: give them a small valid patch
        if not o.data.uv_layers or o is objs['body']: continue
        u,a,_=g(o); a=a.astype(float); n=0
        for p in o.data.polygons:
            i=list(p.loop_indices); q=a[i]; x,y=q.T
            if abs(np.dot(x,np.roll(y,1))-np.dot(y,np.roll(x,1)))>1e-9: continue
            P=np.array([o.data.vertices[v].co for v in p.vertices]); P=P-P.mean(0); N=np.array(p.normal); t=P[1]-P[0]; l=np.linalg.norm(t)
            if l<1e-9 or np.linalg.norm(N)<.5: continue
            t=t/l; b=np.cross(N,t); e=np.abs(P).max(); c=np.clip(q.mean(0),.012,.988); a[i]=c+np.stack([P@t,P@b],1)/e*.008; n+=1
        if n: u.foreach_set('uv',a.astype(np.float32).ravel())
def section(a,b): s=open(__file__).read(); m='# ------------------------------------------------------------ '; return s[s.index(m+a):s.index(m+b)]
def put(name,key): t=f'{TEX}/.{name}.{os.getpid()}'; open(t,'w').write(key); os.replace(t,f'{TEX}/{name}.key')
def cached(name,key,files):
    f=f'{TEX}/{name}.key'; return os.path.exists(f) and open(f).read()==key and all(os.path.exists(f'{TEX}/{x}.png') for x in files)
def apply(ctx):
    o=ctx['objs']['body']; me=o.data; nv=len(me.vertices); P=np.empty(nv*3); me.vertices.foreach_get('co',P); P=P.reshape(-1,3); N=np.empty(nv*3); me.vertices.foreach_get('normal',N); N=N.reshape(-1,3)
    F=np.array([list(p.vertices)+[p.vertices[-1]]*(4-len(p.vertices)) for p in me.polygons]); FN=np.array([p.normal for p in me.polygons]); A=analyse(P); md=lambda *x:hashlib.md5(b''.join(i if isinstance(i,bytes) else i.encode() for i in x)).hexdigest()
    key=md(P.round(5).tobytes(),F.tobytes(),section('body analysis','body colour'),_s); uvf=TEX+'/body_uv.npz'; c=np.load(uvf) if os.path.exists(uvf) else None
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    if c is not None and str(c['key'])==key: me.uv_layers[0].data.foreach_set('uv',c['uv'].ravel()); L=c['L']
    else:
        L,comp=clean(labels(P,F,FN,A),F); unwrap(o,L); uv=np.empty(len(me.loops)*2,np.float32); me.uv_layers[0].data.foreach_get('uv',uv); t=f'{TEX}/.uv{os.getpid()}.npz'; np.savez_compressed(t,key=key,uv=uv.reshape(-1,2),L=L); os.replace(t,uvf); print('unwrapped islands',comp.max()+1)
    e=np.array([x.vertices for x in me.edges]); D=np.zeros((nv,3)); ls=np.zeros(nv); el=np.linalg.norm(P[e[:,0]]-P[e[:,1]],axis=1)      # cavity: neighbours sit above the tangent plane
    for a,b in((0,1),(1,0)): np.add.at(D,e[:,a],P[e[:,b]]-P[e[:,a]]); np.add.at(ls,e[:,a],el)
    A['cav']=ss(((D*N).sum(1)/np.maximum(ls,1e-9)-.05)/.22)
    pv=ctx['objs']['plates'].data; pl=np.empty(len(pv.vertices)*3); pv.vertices.foreach_get('co',pl); bk=md(key,section('body colour','numpy textures'),pl.round(4).tobytes())
    bf=['body_basecolor','body_roughness','body_normal']; sf=['eye_emission','membrane_normal','lid_normal']; tk=md(section('numpy textures','materials'),inspect.getsource(tex_parts),inspect.getsource(tex_eye))
    if not cached('body',bk,bf):
        with open(WORK+'/render.lock','w') as fl:
            fcntl.flock(fl,fcntl.LOCK_EX)
            if not cached('body',bk,bf):                # another build may have finished it while we waited
                at=me.color_attributes.new('PaintSrc','FLOAT_COLOR','POINT'); at.data.foreach_set('color',np.c_[lin(body_colour(P,N,A,pl.reshape(-1,3))),np.ones(nv)].astype(np.float32).ravel())
                bake_body(o); me.color_attributes.remove(me.color_attributes['PaintSrc']); put('body',bk); print('baked body')
    if not cached('small',tk,sf):
        with open(TEX+'/.small.lock','w') as fl:
            fcntl.flock(fl,fcntl.LOCK_EX)
            if not cached('small',tk,sf): tex_small(); T=f'{TEX}/.t{os.getpid()}'; tex_parts.tex_parts(T); tex_eye.make(T); [os.replace(f'{T}/{x}',f'{TEX}/{x}') for x in os.listdir(T)]; os.rmdir(T); put('small',tk); print('wrote textures')
    materials(); remap(ctx['objs'],ctx['isl'])
    if 'MouthInterior' not in me.materials: me.materials.append(bpy.data.materials['MouthInterior'])
    me.polygons.foreach_set('material_index',((L//2)==12).astype(np.int32)); me.update()
    for i in bpy.data.images:
        if i.source=='FILE' and not i.packed_file: i.pack()
