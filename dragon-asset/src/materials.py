"""Body UVs, PBR textures (real image files in ../textures) and Principled materials.
Everything heavy is cached: body UVs + bakes are keyed on a hash of the mesh and of the relevant section of this file."""
import bpy,bmesh,os,inspect,hashlib,fcntl,numpy as np,sculpt,tex_parts,tex_eye
from PIL import Image
from scipy.ndimage import gaussian_filter,zoom
from sculpt import H,EYE,ER,ss,mouth_z,FL,HL
HERE=os.path.dirname(os.path.abspath(__file__)); TEX=os.path.normpath(HERE+'/../textures'); os.makedirs(TEX,exist_ok=True)
WORK=os.environ.get('DRAGON_WORK') or os.path.join(HERE,'..','.work')
hx=lambda s:np.array([int(s[i:i+2],16) for i in(0,2,4)])/255.
lin=lambda c:np.where(c<=.04045,c/12.92,((np.maximum(c,0)+.055)/1.055)**2.4)
PEARL,IVORY,SILVER,LAV,VIOLET,HORN,OBS,ICE=[hx(x) for x in('F2F0F5','FFF0D6','C7D2E5','C8BDD9','8F87A7','E8DDC8','10121D','BDE8FF')]
CHAMP=hx('F3DDB4'); MAUVE=hx('A8667A'); DEEP=hx('4E3548')
PAL=np.concatenate([PEARL,IVORY,SILVER,LAV,VIOLET,HORN,OBS,ICE,CHAMP,MAUVE,DEEP]).tobytes()      # in the cache keys, so a new colour repaints the textures
mix=lambda a,b,t:a*(1-np.asarray(t)[...,None])+b*np.asarray(t)[...,None]
RES=int(os.environ.get('DRAGON_BODY_RES',4096))      # smaller only for drafts; part of the cache key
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
# Painted per texel, not per vertex: position and normal are baked to float maps, then colour, roughness and relief are plain functions
# of them. Every function sees |x|, so left and right match, no UV seam can show and nothing depends on vertex order.
WARM,COOL,ROSE,MARK=[hx(x) for x in('FBF5EC','CFCFE4','F0BFC8','9FB0CE')]; CREAM=mix(IVORY,PEARL,.40)      # CREAM = outer edge of the belly plates (tex_parts.t_plate)
def seeds(g,r,rng,keep=None,mid=.55):
    """blue-noise points on the implicit surface, right half only, returned with their mirror images"""
    ax=[np.arange(g.lo[i],g.lo[i]+g.V.shape[i]*g.h-.02,.016) for i in range(3)]; ax[0]=ax[0][ax[0]>-.016]; G=np.stack(np.meshgrid(*ax,indexing='ij'),-1).reshape(-1,3); G=G[np.abs(g.f(G))<.022]
    G=np.repeat(G,max(2,int(np.ceil(6*(.016/r)**2))),0); G=G+rng.uniform(-.008,.008,G.shape); G=g.project(G,5)[rng.permutation(len(G))]; G=G[(G[:,0]>-.2*r)&(np.abs(g.f(G))<.002)]
    if keep is not None: G=G[keep(G)]
    G[G[:,0]<mid*r*.5,0]=0; G=G[(G[:,0]==0)|(G[:,0]>mid*r)]                            # a scale sits on the centre line or clear of it
    from scipy.spatial import cKDTree
    G=G[np.argsort(G[:,0]>0,kind='stable')]; nb=cKDTree(G).query_ball_point(G,r); live=np.ones(len(G),bool); out=[]
    for i in range(len(G)):
        if live[i]: out.append(i); live[nb[i]]=False
    G=G[out]; return np.vstack([G,G[G[:,0]>0]*[-1,1,1]])
def marks(g):
    """scale marks of the drawing: loose rows of small rounded scales on snout, brow and cheeks + a fine pebble that carries on over the skin"""
    from scipy.spatial import cKDTree
    head=lambda p:(np.linalg.norm(p-H,axis=1)<.62)&(p[:,1]<H[1]+.22)&(p[:,2]>1.36); legs=lambda p:(np.abs(p[:,0])>.10)&(p[:,2]<.46)&(p[:,1]<.66)
    r=np.random.default_rng(11); out={}
    for k,kp in(('big',((.041,head),(.033,legs))),('fine',((.0135,None),))):
        S=[seeds(g,rad,r,x) for rad,x in kp]; rad=np.concatenate([np.full(len(x),y[0],np.float32) for x,y in zip(S,kp)]); S=np.vstack(S); n=g.grad(S).astype(np.float32); t=np.array([0,1,-.25])+np.stack([np.sign(S[:,0])*.35,0*S[:,0],0*S[:,0]],1)*(np.abs(S[:,:1])>.05); t=np.where(S[:,2:]<1,[[0,-.8,-1.]],t);      # free edges: to the back of the head, down the leg
        t=t-n*(t*n).sum(1,keepdims=True); t/=np.linalg.norm(t,axis=1,keepdims=True)
        out[k]=(cKDTree(S),S.astype(np.float32),n,t.astype(np.float32),np.cross(n,t).astype(np.float32),rad)
    f=out['big'][1]; h=np.abs(np.sin(np.abs(f[:,0])*911.3+f[:,1]*573.1+f[:,2]*337.7)*43758.5)%1; out['rnd']=h      # same value for a scale and its mirror image
    return out
def relief(M,P,N,wb,wf):
    """height (m) at P and at two points beside it, plus colour masks. Returns crescent mask, body-of-scale mask, crease mask, gradient of the height"""
    n=len(P); e=.0006; T=np.cross(N,np.where(np.abs(N[:,2:])<.9,[[0,0,1.]],[[0,1.,0]])).astype(np.float32); T/=np.linalg.norm(T,axis=1,keepdims=True); B=np.cross(N,T); h=np.zeros((3,n),np.float32); cres=np.zeros(n,np.float32); face=np.zeros(n,np.float32); crease=np.zeros(n,np.float32)
    Q=[P,P+T*e,P+B*e]
    i=np.where(wf>.004)[0]
    if len(i):
        tr,S,_,_,_,rad=M['fine']; _,j=tr.query(P[i],k=5)
        for a,q in enumerate(Q):
            d=np.linalg.norm(S[j]-q[i][:,None],axis=2)/rad[j]; w=np.exp(-(d*d)*3.2); u=w.max(1)/w.sum(1)                      # 1 in the middle of a cell, 1/k on its border: rounded pebbles, no hard line
            v=ss((u-.30)/.62); h[a,i]+=v*wf[i]*.00042
            if a==0: crease[i]=(1-v)*wf[i]
    i=np.where(wb>.004)[0]
    if len(i):
        tr,S,sn,st,sb,rad=M['big']; _,j=tr.query(P[i],k=4); st_=ss((M['rnd'][j]-.16)/.45)*(sn[j]*N[i][:,None]).sum(2).clip(0,1); sz=rad[j]*(.36+.12*M['rnd'][j])
        for a,q in enumerate(Q):
            D=q[i][:,None]-S[j]; u=(D*sb[j]).sum(2)/sz; v=(D*st[j]).sum(2)/sz; ro=np.sqrt(u*u+(v*np.where(v>0,.92,.80))**2+1e-6); bk=ss((v/ro+.35)/1.1)      # free edge points to the back of the head
            top=(1-ss((ro-.86)/.26))*ss((v+1.25)/1.5); hh=(top*st_).max(1); h[a,i]+=hh*wb[i]*.0011
            if a==0:
                ed=np.exp(-((ro-1.0)/.135)**2)*bk; cres[i]=(ed*st_).max(1)*wb[i]; face[i]=hh*wb[i]
    return cres,face,crease,(T*((h[1]-h[0])/e)[:,None]+B*((h[2]-h[0])/e)[:,None])
def soft_noise(P,sc,seed):
    from scipy.ndimage import map_coordinates
    V=_NS.setdefault(seed,gaussian_filter(np.random.default_rng(seed).random((40,40,40)),1.1,mode='wrap').astype(np.float32)); V=(V-V.mean())/V.std()
    return map_coordinates(V,(P*sc).T%40,order=1,mode='grid-wrap')
_NS={}
def body_paint(P0,N0,g,M,ptree):
    """P0,N0 (n,3) -> sRGB colour, roughness, object-space normal"""
    sx=np.where(P0[:,:1]<0,-1,1).astype(np.float32); fl=np.c_[sx,np.ones((len(P0),2),np.float32)]; P=(P0*fl).astype(np.float32); N=(N0*fl).astype(np.float32); x,y,z=P.T; A=analyse(P); q,near,d,zm=A['q'],A['near'],A['d'],A['zm']
    occ=sum(w*np.clip(1.06-g.f(P+N*r)/r,0,1) for r,w in((.028,.40),(.07,.35),(.15,.25))); high=np.clip(1+g.f(P-N*.09)/.09,0,1)      # hollows see the body in front of them; raised forms are thin behind the surface
    occ=ss(occ/.62); high=ss(high/.55); lo=soft_noise(P,9.,3); lo2=soft_noise(P,5.,4)
    belly=1-ss((ptree.query(P,workers=1)[0]-.006)/.070)
    c=np.repeat(PEARL[None],len(P),0); c=mix(c,hx('F7EEF2'),ss((lo-.2)/1.6)*.45); c=mix(c,hx('EAF0FA'),ss((-lo-.2)/1.6)*.45)      # mother-of-pearl: slow drift between rose and blue
    up=ss((N[:,2]+.15)/1.0); back=ss((y+.55)/.6)
    c=mix(c,SILVER,(.26*ss((N[:,2]-.1)/.9)*back+.38*ss((y-.9)/1.0))*(1-.5*belly)); c=mix(c,WARM,.60*high*(1-.75*back)+.30*up*near*(1-back))
    under=ss((-N[:,2]-.05)/.85)*(1-.7*ss((.20-z)/.08)); c=mix(c,COOL,.42*under*(1-.8*belly)*(1-.35*near)); c=mix(c,mix(COOL,VIOLET,.22),.62*occ*(1-.75*belly))
    c=mix(c,ICE,.30*ss((y-1.75)/.5)); c=mix(c,CREAM,.96*belly)
    # face
    lip=np.abs(q[:,2]-zm); yy=-q[:,1]
    for ce,ra,k in(((.335,-.215,-.055),(.085,.105,.055),.62),((.375,.10,-.070),(.09,.085,.13),.52)): c=mix(c,ROSE,k*near*np.exp(-(((q-np.array(ce))/ra)**2).sum(1)))      # blush: cheek apple, ear-fin root
    c=mix(c,COOL,.55*near*np.exp(-((A['re']-(ER+.030))/.024)**2)); c=mix(c,ROSE,.16*near*np.exp(-((A['re']-(ER+.052))/.02)**2)*ss((.02-q[:,2])/.1))
    nv=(q-np.array([.112,-.665,-.012]))/[.030,.06,.024]; nd=np.linalg.norm(nv,axis=1)
    keep=near*ss((A['re']-ER-.050)/.050)*ss((nd-1.35)/.8)*ss((lip-.022)/.035)*ss((d+.012)/.008); side=ss((.20-q[:,1])/.12)
    spot=np.maximum.reduce([ss((yy-.28)/.14)*ss((q[:,2]+.13)/.10),ss((q[:,2]-.10)/.12)*ss((yy+.12)/.12),.85*ss((x-.20)/.10)*ss((q[:,2]+.24)/.08)*ss((.13-q[:,1])/.10)])      # snout and bridge, brow and forehead, cheeks
    wb=(keep*side*spot*ss((lo2+1.35)/1.5)).astype(np.float32)
    toe=np.where(y<0,FL['paw'][1]-y,HL['paw'][1]-y); limb=ss((np.where(y<0,.235,.43)-z)/.07)*ss((.115-toe)/.11)*ss((x-.13)/.04)*ss((.64-y)/.06)*ss((N[:,2]+.55)/.45)*ss((z-.022)/.03)*(1-near)      # hind shins and the tops of all four feet, melting away at the toes
    wb=np.maximum(wb,.90*limb*ss((lo2+1.7)/1.5)).astype(np.float32); foot=limb; wf=(np.maximum(keep*(.35+.65*spot),.50*(1-near)+.50*foot)*ss((z-.012)/.03)*(1-.8*belly)).astype(np.float32); wf*=np.where(near,ss((d+.012)/.008),1)
    cr,fc,ce,gr=relief(M,P,N,wb,wf)
    c=mix(c,hx('FBFAFD'),.35*fc); c=mix(c,MARK,.62*cr); c=mix(c,COOL,.20*ce)
    # nostril, lips, mouth: smooth ramps in depth below the uncarved head, so no vertex zigzag
    c=mix(c,mix(VIOLET,ROSE,.35),.55*near*(1-ss((nd-.95)/.75))); c=mix(c,mix(VIOLET,DEEP,.75),.92*near*(1-ss((nd-.55)/.55)))
    fr=near*ss((yy-.10)/.05)*(A['re']>ER+.0145); c=mix(c,mix(ROSE,LAV,.55),.34*fr*np.exp(-(lip/.0125)**2)*ss((d+.02)/.01))
    dep=-d; gate=fr*(1-ss((lip-.070)/.020)); t=gate*ss((dep-.0085)/.010); inner=mix(mix(hx('C98A98'),MAUVE,ss((dep-.014)/.018)),DEEP,ss((dep-.03)/.09)); c=mix(c,inner,t)
    sk=near*(1-ss((A['re']-ER-.010)/.009)); c=mix(c,mix(COOL,VIOLET,.35),sk)      # eye socket: shaded skin; a dark one showed as a black gap beside the far eye
    ro=.435+.07*occ-.055*high+.04*np.clip(lo2,-1,1)*.5+.05*ce+.03*cr-.05*fc; ro=ro+(.34-ro)*t
    nn=N-gr*(1-t[:,None]); nn/=np.linalg.norm(nn,axis=1,keepdims=True); return np.clip(c,0,1).astype(np.float32),np.clip(ro,.2,.8).astype(np.float32),(nn*fl).astype(np.float32)
def nodes(mt): mt.use_nodes=True; nt=mt.node_tree; nt.nodes.clear(); return nt,nt.nodes.new
def bake_body(o,g,plates):
    from multiprocessing.pool import ThreadPool; from scipy.spatial import cKDTree; from scipy.ndimage import distance_transform_edt
    S=bpy.context.scene; eng=S.render.engine; S.render.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.samples=1
    slots=[s.material for s in o.material_slots]; mt=bpy.data.materials.new('_bake'); nt,new=nodes(mt); lk=nt.links.new
    out=new('ShaderNodeOutputMaterial'); geo=new('ShaderNodeNewGeometry'); em=new('ShaderNodeEmission'); lk(em.outputs[0],out.inputs[0]); im=new('ShaderNodeTexImage')
    o.data.materials.clear(); o.data.materials.append(mt); o.data.polygons.foreach_set('material_index',np.zeros(len(o.data.polygons),np.int32))
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    def bake(ty,margin):
        i=bpy.data.images.new('_b',RES,RES,float_buffer=True,is_data=True); im.image=i; nt.nodes.active=im; bpy.ops.object.bake(type=ty,margin=margin,use_clear=True); a=np.empty(RES*RES*4,np.float32); i.pixels.foreach_get(a); im.image=None; bpy.data.images.remove(i); return a.reshape(RES,RES,4)[...,:3].copy()
    lk(geo.outputs['Position'],em.inputs[0]); P=bake('EMIT',0); add=new('ShaderNodeVectorMath'); add.operation='MULTIPLY_ADD'; add.inputs[1].default_value=(.5,.5,.5); add.inputs[2].default_value=(.5,.5,.5); lk(geo.outputs['Normal'],add.inputs[0]); lk(add.outputs[0],em.inputs[0]); N=bake('EMIT',0)*2-1
    ln=np.linalg.norm(N,axis=2); mask=(ln>.8)&(ln<1.2); P=P[mask]; N=N[mask]/ln[mask][:,None]; M=marks(g); tr=cKDTree(plates); ch=np.array_split(np.arange(len(P)),max(1,len(P)//150000))
    with ThreadPool(3) as tp: R=tp.map(lambda i:body_paint(P[i],N[i],g,M,tr),ch,chunksize=1)
    C,Ro,Nn=[np.concatenate([r[k] for r in R]) for k in range(3)]; del R
    near=distance_transform_edt(~mask,return_distances=False,return_indices=True); idx=np.zeros((RES,RES),np.int32); idx[mask]=np.arange(len(P)); idx=idx[near[0],near[1]]; del near      # every empty texel takes its nearest painted one
    save('body_basecolor',C[idx][::-1]); orm('body_roughness',Ro[idx][::-1])
    i=bpy.data.images.new('_n',RES,RES,float_buffer=True,is_data=True); i.pixels.foreach_set(np.concatenate([Nn[idx]*.5+.5,np.ones((RES,RES,1),np.float32)],2).ravel()); src=new('ShaderNodeTexImage'); src.image=i; src.interpolation='Closest'
    nm=new('ShaderNodeNormalMap'); nm.space='OBJECT'; lk(src.outputs[0],nm.inputs[1]); df=new('ShaderNodeBsdfDiffuse'); lk(nm.outputs[0],df.inputs['Normal']); lk(df.outputs[0],out.inputs[0]); save('body_normal',bake('NORMAL',24)[::-1]); bpy.data.images.remove(i)
    o.data.materials.clear(); [o.data.materials.append(s) for s in slots]; bpy.data.materials.remove(mt); S.render.engine=eng
def plate_points(me,k=6):
    """dense points on the belly plates, so the distance to them is even along the edge"""
    V=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',V); V=V.reshape(-1,3); F=np.array([list(p.vertices)[:4] for p in me.polygons if len(p.vertices)==4]); a=(np.arange(k)+.5)/k
    return np.concatenate([V]+[V[F[:,0]]*(1-u)*(1-v)+V[F[:,1]]*u*(1-v)+V[F[:,2]]*u*v+V[F[:,3]]*(1-u)*v for u in a for v in a])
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
    sub=dict(Subsurface_Weight=.24,Subsurface_Radius=(1.,.74,.64),Subsurface_Scale=.030); pearl=dict(Coat_Weight=.20,Coat_Roughness=.30,Thin_Film_Thickness=345.,Thin_Film_IOR=1.36)
    M=dict(Skin=('body',1.,{**sub,**pearl}),Skin_Lid=('lid',1.,{**sub,**pearl}),Scale=('scale',.8,{**sub,'Subsurface_Weight':.10,'Subsurface_Scale':.015,'Coat_Weight':.32,'Coat_Roughness':.24,'Thin_Film_Thickness':345.,'Thin_Film_IOR':1.36}),
      Plate=('plate',.7,{**sub,'Coat_Weight':.16,'Coat_Roughness':.28}),Horn=('horn',.8,dict(Subsurface_Weight=.14,Subsurface_Radius=(1.,.7,.45),Subsurface_Scale=.03,Coat_Weight=.35,Coat_Roughness=.12)),
      Spike=('spike',.8,{**sub,**pearl,'Subsurface_Weight':.30}),WingBone=('wingbone',.8,{**sub,**pearl}),
      Membrane=('membrane',.7,dict(Transmission_Weight=.12,Subsurface_Weight=.60,Subsurface_Radius=(1.,.86,.97),Subsurface_Scale=.022,Subsurface_Anisotropy=.3,IOR=1.18,Coat_Weight=.10,Coat_Roughness=.35,Sheen_Weight=.10)),
      Tongue=('tongue',1.,{**sub,'Subsurface_Weight':.25,'Coat_Weight':.3,'Coat_Roughness':.15}),Lash=('lash',1.,dict(Specular_IOR_Level=.2)),MouthInterior=('body',.6,{**sub,'Subsurface_Weight':.2,'Coat_Weight':.25,'Coat_Roughness':.2}),Eye=('eye',0.,dict(emission=.9,Specular_IOR_Level=.22,Coat_Weight=.35,Coat_Roughness=.14,IOR=1.45)))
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
    pl=plate_points(ctx['objs']['plates'].data); g=ctx['grid']; bk=md(key,PAL,section('body colour','numpy textures'),str(RES),pl.round(4).tobytes(),g.V[::4,::4,::4].round(3).tobytes())
    bf=['body_basecolor','body_roughness','body_normal']; sf=['eye_emission','membrane_normal','lid_normal']; tk=md(PAL,section('numpy textures','materials'),inspect.getsource(tex_parts),inspect.getsource(tex_eye))
    if not cached('body',bk,bf):
        with open(WORK+'/render.lock','w') as fl:
            fcntl.flock(fl,fcntl.LOCK_EX)
            if not cached('body',bk,bf):                # another build may have finished it while we waited
                bake_body(o,g,pl); put('body',bk); print('baked body')
    if not cached('small',tk,sf):
        with open(TEX+'/.small.lock','w') as fl:
            fcntl.flock(fl,fcntl.LOCK_EX)
            if not cached('small',tk,sf): tex_small(); T=f'{TEX}/.t{os.getpid()}'; tex_parts.tex_parts(T); tex_eye.make(T); [os.replace(f'{T}/{x}',f'{TEX}/{x}') for x in os.listdir(T)]; os.rmdir(T); put('small',tk); print('wrote textures')
    materials(); remap(ctx['objs'],ctx['isl'])
    if 'MouthInterior' not in me.materials: me.materials.append(bpy.data.materials['MouthInterior'])
    me.polygons.foreach_set('material_index',((L//2)==12).astype(np.int32)); me.update()
    for i in bpy.data.images:
        if i.source=='FILE' and not i.packed_file:
            i.pack(); n=os.path.basename(i.filepath)
            for x in('_'*1000,'//textures/'+n): i.filepath_raw=i.packed_files[0].filepath=x      # no path of the build machine in the file; the long name first, else the end of the old path stays in memory and is saved
