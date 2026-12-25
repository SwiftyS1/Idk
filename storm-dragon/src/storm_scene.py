"""Storm night for the storm dragon.
apply(ctx): the pearl studio (same camera, light and object names) as a stormy night with bloom.
fx(ctx): lightning, rock, quartz, waves and drops in collection StormFX, composed for CAM_hero in the Sit pose."""
import bpy,math,numpy as np,studio,crystal,parts
from mathutils import Vector
from parts import nz
FLOOR=-.38      # main picture only: the floor drops so the rock under the paws (top z=0) stands out of it

# ---------- shader helpers
def _nodes(name):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear()
    def N(t,inp=(),**kw):
        n=nt.nodes.new(t)
        for k,x in kw.items(): setattr(n,k,x)
        for k,x in dict(inp).items():
            if isinstance(x,bpy.types.NodeSocket): nt.links.new(x,n.inputs[k])
            else: n.inputs[k].default_value=x
        return n
    return m,N
def _math(N,op,a,b=0.): return N('ShaderNodeMath',{0:a,1:b},operation=op).outputs[0]
def _smooth(N,x,a,b): return N('ShaderNodeMapRange',{'Value':x,'From Min':a,'From Max':b},interpolation_type='SMOOTHSTEP').outputs[0]
def _ramp(N,x,stops):
    n=N('ShaderNodeValToRGB',{0:x}); e=n.color_ramp.elements
    while len(e)<len(stops): e.new(1.)
    for q,(p,c) in zip(e,stops): q.position=p; q.color=(*c,1)
    return n.outputs[0]

def set_mat():
    """one material for floor and wall: wet near-black floor, navy sky with a blue glow that stays behind the subject (window coordinates)"""
    m,N=_nodes('StormSky'); tc=N('ShaderNodeTexCoord'); w=N('ShaderNodeSeparateXYZ',{0:tc.outputs['Window']}); o=N('ShaderNodeSeparateXYZ',{0:tc.outputs['Object']})
    dx=_math(N,'SUBTRACT',w.outputs[0],.5); dy=_math(N,'SUBTRACT',w.outputs[1],.54)
    r=_math(N,'SQRT',_math(N,'ADD',_math(N,'MULTIPLY',dx,dx),_math(N,'MULTIPLY',dy,dy)))
    cl=N('ShaderNodeTexNoise',{'Vector':tc.outputs['Object'],'Scale':.9,'Detail':5.,'Roughness':.65}).outputs['Fac']
    r=_math(N,'ADD',r,_math(N,'MULTIPLY',_math(N,'SUBTRACT',cl,.5),.55))      # torn cloud edge
    glow=_ramp(N,r,[(0.,(.002,.022,.085)),(.2,(.0006,.007,.035)),(.42,(.0002,.0012,.008)),(.75,(.0001,.0004,.002))])
    far=_smooth(N,o.outputs[1],.3,4.5)
    col=N('ShaderNodeMix',{'Factor':far,'A':(.0002,.0008,.006,1),'B':glow},data_type='RGBA').outputs['Result']
    rip=N('ShaderNodeTexNoise',{'Vector':tc.outputs['Object'],'Scale':3.5,'Detail':2.}).outputs['Fac']
    bump=N('ShaderNodeBump',{'Height':rip,'Strength':.25,'Distance':.12}).outputs[0]
    p=N('ShaderNodeBsdfPrincipled',{'Base Color':(.002,.006,.022,1),'Roughness':_math(N,'ADD',.1,_math(N,'MULTIPLY',far,.8)),'Specular IOR Level':.35,'Normal':bump,'Emission Color':col,'Emission Strength':1.})
    N('ShaderNodeOutputMaterial',{0:p.outputs[0]}); return m

def bloom(S):
    """a tight glow on every bright edge, a wide blue one around the lightning only, then the film curve"""
    S.use_nodes=True; nt=S.node_tree; nt.nodes.clear(); out=nt.nodes.new('CompositorNodeRLayers').outputs['Image']
    for thr,strength,size,tint in((1.4,.4,.25,(1,1,1,1)),(6.,.4,.75,(.12,.45,1,1))):
        g=nt.nodes.new('CompositorNodeGlare'); g.glare_type='BLOOM'; g.quality='HIGH'
        for k,x in dict(Threshold=thr,Strength=strength,Size=size,Saturation=1.,Tint=tint).items(): g.inputs[k].default_value=x
        nt.links.new(out,g.inputs['Image']); out=g.outputs['Image']
    # per-channel film curve (1-exp(-1.6x))^1.5: bright blue runs through ice blue to white; the ready-made view transforms turn it violet
    sp=nt.nodes.new('CompositorNodeSeparateColor'); co=nt.nodes.new('CompositorNodeCombineColor'); nt.links.new(out,sp.inputs[0])
    def m(op,x,y):
        n=nt.nodes.new('CompositorNodeMath'); n.operation=op
        for i,v in enumerate((x,y)):
            if isinstance(v,float): n.inputs[i].default_value=v
            else: nt.links.new(v,n.inputs[i])
        return n.outputs[0]
    for i in range(3): nt.links.new(m('POWER',m('SUBTRACT',1.,m('POWER',math.e,m('MULTIPLY',sp.outputs[i],-1.6))),1.5),co.inputs[i])
    h=nt.nodes.new('CompositorNodeHueSat'); h.inputs['Saturation'].default_value=1.1; nt.links.new(co.outputs[0],h.inputs['Image'])
    nt.links.new(h.outputs['Image'],nt.nodes.new('CompositorNodeComposite').inputs['Image']); S.render.use_compositing=True
    S.view_settings.view_transform='Standard'; S.view_settings.look='None'

def apply(ctx):
    studio.apply(ctx); S=bpy.context.scene; O=bpy.data.objects
    m=set_mat(); sets=[O['STUDIO_cyc'],O['STUDIO_wall']]
    for o in sets: o.data.materials[0]=m
    def light(n,e,col,pos=None,tgt=None):
        o=O[n]; o.data.energy=e; o.data.color=col
        if pos: studio.setcam(o,pos,tgt)
    light('KEY_soft',1050,(.84,.92,1.)); light('FILL_soft',12,(.45,.75,1.))
    light('RIM_L',680,(.3,.7,1.),(-3.0,2.6,2.7),(0,0,1.2)); light('RIM_R',680,(.3,.7,1.),(3.0,2.6,2.5),(0,0,1.2))
    light('GLOW_wings',220,(.3,.7,1.)); light('BACKDROP',6,(.2,.6,1.)); light('EYE_window',130,(.85,.93,1.))
    for n in('RIM_L','RIM_R'): O[n].data.spread=math.radians(120); studio.link(O[n],sets,on=False)      # no lamp rectangles in the wet floor
    b=bpy.data.worlds['StudioWorld'].node_tree.nodes['Background']; b.inputs[0].default_value=(.02,.08,.35,1); b.inputs[1].default_value=.1
    bloom(S)

# ---------- hero camera, as render.py will frame it
def hero_frame(ctx):
    """camera matrix, frame width per unit depth and dragon points (Sit, frame 1)"""
    S=bpy.context.scene; rig=ctx.get('rig') or bpy.data.objects.get('RIG_dragon'); old=None; frame=S.frame_current
    if rig and 'Sit' in bpy.data.actions:
        ad=rig.animation_data or rig.animation_data_create(); old=(ad.action,ad.use_nla); ad.use_nla=False; ad.action=bpy.data.actions['Sit']
        if len(ad.action.slots) and ad.action_slot is None: ad.action_slot=ad.action.slots[0]
        S.frame_set(1)
    bpy.context.view_layer.update(); yaw=0.
    if rig:
        d=(rig.matrix_world@rig.pose.bones['head'].matrix@rig.data.bones['head'].matrix_local.inverted()).to_3x3()@Vector((0,-1,0)); yaw=math.degrees(math.atan2(d.x,-d.y))
    dg=bpy.context.evaluated_depsgraph_get(); P=[]
    for o in bpy.data.objects:
        if o.type=='MESH' and o.name.startswith('DRG_') and not o.hide_render:
            e=o.evaluated_get(dg); v=np.empty(len(e.data.vertices)*3,np.float32); e.data.vertices.foreach_get('co',v); M=np.array(e.matrix_world); P.append(v.reshape(-1,3)@M[:3,:3].T+M[:3,3])
    P=np.vstack(P)
    if old: ad.action,ad.use_nla=old; S.frame_set(frame)
    az,el,lens,mg=studio.FULL['hero']; az+=yaw; d=studio.viewdir(az,el); R=np.array((-d).to_track_quat('-Z','Y').to_matrix()); s=36/lens
    t=(P.min(0)+P.max(0))/2; dist=8.
    for _ in range(8):
        c=t+np.array(d)*dist; Q=(P-c)@R; q=Q[:,:2]/-Q[:,2:]/s; lo,hi=q.min(0),q.max(0); t=t+R[:,:2]@((lo+hi)/2)*dist*s; dist*=max(hi-lo)*mg
    return t+np.array(d)*dist,R,s,dist,P
class Frame:
    """place things by where they show in the main picture: u right, v up (0..1), k = metres behind the dragon's middle"""
    def __init__(f,c,R,s,dist,shift): f.c,f.R,f.s,f.D,f.shift=c,R,s,dist,shift
    def __call__(f,u,v,k=0.):
        z=f.D+k; return f.c+f.R@np.array([(u-.5)*f.s*z,(v-.5+f.shift)*f.s*z,-z])

# ---------- meshes
def obj(C,name,v,f,m,uv=None,smooth=True):
    me=bpy.data.meshes.new(name); me.from_pydata(np.asarray(v).tolist(),[],f)
    if smooth: me.shade_smooth()
    me.materials.append(m)
    if uv is not None:
        u=me.uv_layers.new(name='UVMap'); li=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',li); u.data.foreach_set('uv',np.asarray(uv)[li].ravel().astype(np.float32))
    me.update(); o=bpy.data.objects.new(name,me); C.objects.link(o); return o
def fractal(a,b,depth,amp,rng):
    """midpoint displacement between two points"""
    P=[np.array(a,float),np.array(b,float)]
    for i in range(depth):
        Q=[P[0]]
        for x,y in zip(P,P[1:]): L=np.linalg.norm(y-x); Q+=[(x+y)/2+rng.normal(0,1,3)*L*amp,y]
        P=Q
    return np.array(P)
def tube(C,P,r0,r1,m):
    r=np.linspace(r0,r1,len(P)); v,f,uv=parts.sweep(P,r,seg=4,cap0=True); obj(C,'FX_bolt',v,f,m,uv)

def bolt_mats():
    out=[]
    for n,c,e in(('StormBolt',(.35,.65,1.),10.),('StormBoltFine',(.07,.33,1.),7.)):
        m,N=_nodes(n); N('ShaderNodeOutputMaterial',{0:N('ShaderNodeEmission',{'Color':(*c,1),'Strength':e}).outputs[0]}); out.append(m)
    return out
def lightning(C,F,rng):
    main,fine=bolt_mats()
    # (u,v,depth) way points: from the top left, top right and from behind
    for way,r in(([(-.02,.93,2.2),(.13,.80,2.0),(.07,.62,2.1),(.15,.47,1.9)],.018),([(.18,1.03,2.4),(.25,.82,2.2),(.21,.66,2.4),(.31,.52,2.6)],.015),
                 ([(1.02,.96,2.0),(.86,.82,2.1),(.93,.66,1.9),(.82,.50,2.0)],.019),([(.77,1.03,2.5),(.72,.84,2.3),(.79,.70,2.5),(.70,.55,2.8)],.015),
                 ([(-.03,.56,2.6),(.10,.45,2.4),(.11,.30,2.6),(.24,.22,2.8)],.012),([(1.03,.57,2.3),(.88,.47,2.2),(.91,.33,2.4),(.76,.23,2.6)],.012),([(.52,1.04,3.0),(.60,.90,2.9),(.57,.78,3.0),(.67,.66,3.1)],.011),
                 ([(.18,.77,2.0),(.33,.64,1.9),(.31,.46,2.0),(.40,.31,1.9),(.37,.17,2.0)],.014),([(.86,.76,2.0),(.72,.62,1.9),(.75,.44,2.0),(.66,.32,1.9),(.72,.16,2.0)],.014)):
        P=[F(*p) for p in way]; T=np.vstack([fractal(a,b,4,.17,rng)[:-1] for a,b in zip(P,P[1:])]+[P[-1:]]); tube(C,T,r,r*.3,main)
        for i in rng.choice(np.arange(4,len(T)-6),5,replace=False):
            d=nz(T[i+4]-T[i-4]); side=nz(np.cross(d,F.R[:,2]))*rng.choice([-1,1]); end=T[i]+(d*.6+side*rng.uniform(.5,1.))*rng.uniform(.22,.55)
            B=fractal(T[i],end,4,.18,rng); tube(C,B,r*.45,.0012,fine)
            j=rng.integers(5,12); tube(C,fractal(B[j],B[j]+(d+side*-.3)*rng.uniform(.1,.22),3,.2,rng),r*.2,.001,fine)

def rock_mat():
    m,N=_nodes('StormRock'); tc=N('ShaderNodeTexCoord')
    n=N('ShaderNodeTexVoronoi',{'Vector':tc.outputs['Object'],'Scale':2.6},feature='DISTANCE_TO_EDGE').outputs['Distance']
    crack=_math(N,'SUBTRACT',1.,_smooth(N,n,0.,.022))
    noise=N('ShaderNodeTexNoise',{'Vector':tc.outputs['Object'],'Scale':4.,'Detail':5.}).outputs['Fac']
    bump=N('ShaderNodeBump',{'Height':noise,'Strength':.6,'Distance':.1}).outputs[0]
    p=N('ShaderNodeBsdfPrincipled',{'Base Color':_ramp(N,noise,[(.35,(.002,.010,.040)),(.7,(.008,.045,.15))]),'Roughness':.5,'Specular IOR Level':.18,'Normal':bump,'Emission Color':(.08,.35,1,1),'Emission Strength':_math(N,'MULTIPLY',crack,_smooth(N,noise,.45,.7))})
    N('ShaderNodeOutputMaterial',{0:p.outputs[0]}); return m
def rock(C,P,rng,m):
    """flat top just under z=0, outline from the footprint of paws and tail, broken slopes down to the floor"""
    low=P[P[:,2]<.12][:,:2]; c=np.array([(low[:,0].min()+low[:,0].max())/2,(low[:,1].min()+low[:,1].max())/2]); d=low-c; th=np.arctan2(d[:,1],d[:,0]); rad=np.hypot(*d.T)
    n=56; A=np.linspace(-math.pi,math.pi,n,endpoint=False)
    R=np.array([max((rad[np.abs(np.angle(np.exp(1j*(th-a))))<.3]).max(initial=.35),.35) for a in A]); R=np.maximum(R,(np.roll(R,1)+np.roll(R,-1))/2)+.05; R=R+np.repeat(rng.uniform(0,.24,14),4)*np.tile([1,.9,1,.55],14)      # four points per broken side
    rings=[(.45,-.004,0),(1.,-.008,0),(1.03,-.09,.02),(1.20,-.12,.07),(1.22,-.25,.05),(1.48,-.29,.12),(1.55,FLOOR-.05,.10)]
    v=[(c[0],c[1],-.004)]
    for k,(s,z,j) in enumerate(rings):
        for a,r in zip(A,R):
            q=r*s+(rng.uniform(0,j*2) if j else 0); v.append((c[0]+math.cos(a)*q,c[1]+math.sin(a)*q,z+(rng.uniform(-j,j*.3) if j else -rng.uniform(0,.004))))
    I=lambda k,i:1+k*n+i%n
    f=[(0,I(0,i),I(0,i+1)) for i in range(n)]
    for k in range(len(rings)-1):
        for i in range(n): a,b,c_,d_=I(k,i),I(k+1,i),I(k+1,i+1),I(k,i+1); f+=[(a,b,c_),(a,c_,d_)]
    obj(C,'FX_rock',v,f,m,smooth=False)

def quartz(C,F,rng,rockm):
    Pt=parts.Part()
    # (u of root, u of tip, v of tip, depth, half width): left ones stay under the tail, right ones outside the paws
    for u0,u,v,k,w in((.02,-.02,.27,-.5,.11),(.07,.09,.19,-.7,.10),(.13,.17,.13,-.9,.085),(-.01,-.06,.15,-.9,.09),(.19,.23,.075,-1.0,.065),(.10,.06,.10,-1.1,.075),
                      (.97,1.02,.31,-.3,.12),(.91,.90,.21,-.6,.10),(.85,.83,.11,-.9,.085),(1.0,1.04,.18,-.9,.09),(.80,.78,.055,-1.1,.06),(.93,.96,.11,-1.1,.075),
                      (.30,.27,.035,-1.0,.05),(.66,.70,.012,-1.1,.05)):
        w*=2.1; tip=F(u,v,k); root=F(u0+(.05 if u0<.5 else -.05),-.02,k); root[2]=FLOOR-.04
        if tip[2]<FLOOR+.14: tip[2]=FLOOR+.14
        d=tip-root; L=np.linalg.norm(d); crystal.shard(Pt,root,d,L,w,w*.85,sides=int(rng.integers(5,7)),n=5,belly=.68,root=.9,rng=rng)
        for i in range(2):      # small ones at the foot
            d2=nz(d)+rng.uniform(-.8,.8,3)*[1,1,.3]; crystal.shard(Pt,root+rng.uniform(-.09,.09,3)*[1,1,0],d2,L*rng.uniform(.35,.55),w*.55,w*.5,sides=5,n=4,belly=.55,root=.85,rng=rng)
    v,f,uv,mi,_,_=Pt.get(); m=bpy.data.materials.get('Crystal')
    if m:      # calmer than the crystals of the dragon, so the dragon stays the brightest thing in front
        m=m.copy(); m.name='StormQuartz'; next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Emission Strength'].default_value*=.45
    m=m or rockm; obj(C,'FX_quartz',v,f,m,uv,smooth=False)

def water_mat():
    """clear blue water: see-through in the middle, bright rims (ribbon edges, grazing angles) and foam on the crests"""
    m,N=_nodes('StormWater'); uv=N('ShaderNodeSeparateXYZ',{0:N('ShaderNodeTexCoord').outputs['UV']}); u,v=uv.outputs[0],uv.outputs[1]
    pos=N('ShaderNodeNewGeometry').outputs['Position']
    flow=N('ShaderNodeTexNoise',{'Vector':N('ShaderNodeCombineXYZ',{0:_math(N,'MULTIPLY',u,16.),1:_math(N,'MULTIPLY',v,5.)}).outputs[0],'Scale':1.,'Detail':2.,'Distortion':.8}).outputs['Fac']
    lace=N('ShaderNodeTexVoronoi',{'Vector':pos,'Scale':13.},feature='DISTANCE_TO_EDGE').outputs['Distance']
    edge=_math(N,'POWER',_math(N,'ABSOLUTE',_math(N,'SUBTRACT',_math(N,'MULTIPLY',u,2.),1.)),9.)
    streak=_smooth(N,_math(N,'ABSOLUTE',_math(N,'SUBTRACT',flow,.5)),.035,.0); foam=_math(N,'MULTIPLY',_smooth(N,v,.35,.9),_smooth(N,lace,.09,.01))
    x=_math(N,'ADD',_math(N,'ADD',edge,_math(N,'MULTIPLY',streak,.75)),_math(N,'MULTIPLY',foam,.8))
    col=_ramp(N,x,[(0.,(.001,.012,.09)),(.35,(.002,.055,.36)),(.7,(.03,.32,.95)),(1.,(.5,.86,1.))])
    e=N('ShaderNodeEmission',{'Color':col,'Strength':_math(N,'ADD',.8,_math(N,'MULTIPLY',_smooth(N,x,.5,1.1),1.6))}).outputs[0]
    a=_math(N,'MINIMUM',_math(N,'ADD',.30,_math(N,'MULTIPLY',x,.8)),.95)
    mix=N('ShaderNodeMixShader',{0:a,1:N('ShaderNodeBsdfTransparent').outputs[0],2:e}).outputs[0]
    N('ShaderNodeOutputMaterial',{0:mix}); return m
def spline(P,n):
    """Catmull-Rom through the points"""
    P=np.array(P); Q=np.vstack([2*P[0]-P[1],P,2*P[-1]-P[-2]]); out=[]
    for t in np.linspace(0,len(P)-1,n):
        i=min(int(t),len(P)-2); s=t-i; a,b,c,d=Q[i:i+4]
        out.append(.5*(2*b+(c-a)*s+(2*a-5*b+4*c-d)*s*s+(3*b-a-3*c+d)*s**3))
    return np.array(out)
def ribbon(C,F,m,P,w,twist,phase,across=7,rip=.025):
    """twisted tapered ribbon with ripples; u across, v along"""
    n=len(P); T=nz(np.gradient(P,axis=0)); view=F.R[:,2]; v=[]; uv=[]
    for i in range(n):
        s=i/(n-1); side=nz(np.cross(T[i],view)); a=twist*math.sin(s*5+phase); side=side*math.cos(a)+view*math.sin(a); nrm=np.cross(side,T[i])
        ww=w*1.3*(math.sin(math.pi*min(s*.85+.12,1))**.7)*(1-s**4)+.004
        for j in range(across):
            x=j/(across-1)*2-1
            v.append(P[i]+side*x*ww+nrm*(rip*math.sin(s*34+x*4+phase)+.35*ww*x*x)); uv.append((j/(across-1),s))
    f=[(i*across+j,i*across+j+1,(i+1)*across+j+1,(i+1)*across+j) for i in range(n-1) for j in range(across-1)]
    obj(C,'FX_water',v,f,m,uv)
def waves(C,F,rng):
    m=water_mat(); spines=[]
    # spine in (u,v): rises from the root and hooks over; depth; half width
    W=[([(.20,.12),(.05,.30),(.02,.55),(.06,.72),(.14,.79),(.21,.75),(.21,.68),(.16,.67)],1.6,.22),
       ([(.80,.14),(.95,.30),(.98,.55),(.94,.72),(.86,.79),(.79,.75),(.79,.68),(.84,.67)],1.6,.22),
       ([(.40,.10),(.19,.12),(.05,.24),(.03,.38),(.09,.45),(.15,.42),(.14,.36),(.10,.36)],1.3,.17),
       ([(.62,.10),(.82,.14),(.96,.28),(.97,.40),(.91,.46),(.85,.43),(.86,.37),(.90,.37)],1.3,.17),
       ([(.45,.04),(.23,.02),(.08,.05),(.00,.13),(.03,.20),(.09,.19),(.09,.14)],.8,.12),
       ([(.55,.04),(.77,.02),(.91,.06),(1.01,.14),(.98,.22),(.91,.21),(.91,.16)],.8,.12)]
    for k,(way,depth,w) in enumerate(W):
        P=spline([F(u,v,depth) for u,v in way],60); spines.append(P); ribbon(C,F,m,P,w,.7,k*1.7)
        for j in range(2):      # thinner strands beside the body of the wave
            off=rng.uniform(-.028,.028,2)
            ribbon(C,F,m,spline([F(u+off[0]*(1 if j else -1),v+off[1],depth+.15*(j*2-1)) for u,v in way],50),w*.4,1.4,k+j*2.4,across=5,rip=.015)
        T=nz(np.gradient(P,axis=0))
        for i in range(18,56,5):      # hooked foam claws off the outer side of the crest
            out=nz(np.cross(F.R[:,2],T[i])); 
            if (out@(P[i]-P[20:].mean(0)))<0: out=-out
            L=rng.uniform(.14,.28); b=P[i]+out*w*.55
            ribbon(C,F,m,spline([b,b+(out*.5+T[i]*.5)*L,b+(out*.6+T[i]*1.1)*L,b+(out*.15+T[i]*1.25)*L],14),w*.24,.4,i,across=3,rip=.006)
    return spines

def drops(C,F,spines,rng):
    m,N=_nodes('StormDrop')
    lw=N('ShaderNodeLayerWeight',{'Blend':.35}).outputs['Facing']
    e=N('ShaderNodeEmission',{'Color':_ramp(N,lw,[(.15,(.002,.03,.12)),(.5,(.02,.25,.7)),(.78,(.7,.93,1.))]),'Strength':2.}).outputs[0]
    N('ShaderNodeOutputMaterial',{0:e})
    import bmesh
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=2,radius=1.); me=bpy.data.meshes.new('FX_drop'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.materials.append(m)
    centre=F(.5,.5,0)
    for i in range(125):
        S=spines[i%len(spines)]; p=S[rng.integers(12,len(S))]; away=nz(p-centre-F.R[:,2]*((p-centre)@F.R[:,2]))
        p=p+away*(.12+abs(rng.normal(0,.2)))+rng.normal(0,.09,3)+F.R[:,2]*.15; p[2]=max(p[2],FLOOR+.05)
        o=bpy.data.objects.new('FX_drop',me); C.objects.link(o); o.location=p; r=.016+.04*rng.random()**2.5; o.scale=(r,r,r*rng.uniform(1,1.25))

def fx(ctx):
    S=bpy.context.scene; C=bpy.data.collections.new('StormFX'); S.collection.children.link(C); rng=np.random.default_rng(7)
    c,R,s,dist,P=hero_frame(ctx); shift=-.03      # render.py fits the dragon alone: move the view down a little to show the rock
    bpy.data.objects['CAM_hero'].data.shift_y=shift; F=Frame(c,R,s,dist,shift)
    bpy.data.objects['STUDIO_cyc'].location.z=FLOOR
    rm=rock_mat(); rock(C,P,rng,rm); quartz(C,F,rng,rm)
    l=bpy.data.lights.new('FX_edge','AREA'); l.energy=40; l.size=1.5; l.color=(.25,.6,1.); o=bpy.data.objects.new('FX_edge',l); C.objects.link(o); o.visible_camera=False
    studio.setcam(o,F(.5,.75,-1.5),F(.5,0,-.5)); studio.link(o,[x for x in C.objects if x.name.startswith(('FX_rock','FX_quartz'))])
    lightning(C,F,rng); drops(C,F,waves(C,F,rng),rng)
    # checks: triangles of the set, and nothing of it closer than 2 cm to the dragon
    from mathutils.kdtree import KDTree
    T=KDTree(len(P)); [T.insert(p,i) for i,p in enumerate(P)]; T.balance(); tri=0
    for o in [o for o in C.objects if o.type=='MESH']:
        tri+=sum(len(p.vertices)-2 for p in o.data.polygons)
        if o.name!='FX_rock':
            hit=sum(1 for v in o.data.vertices if T.find(o.matrix_basis@v.co)[2]<.02)
            if hit: print('  fx touches dragon:',o.name,hit)
    print('StormFX triangles',tri,'objects',len(C.objects))
