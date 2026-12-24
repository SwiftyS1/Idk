"""Studio stage: cyclorama, soft key / fill / rim, wing back-light, eye window, backdrop pool, world, colour management, named cameras.
Everything hangs off STUDIO_rotator, which render.py turns to the camera's azimuth, so each view gets the same light.
BACKDROP lights only the set, GLOW_wings only the membranes and EYE_window only shows in the eyes (light linking)."""
import bpy,math
from mathutils import Vector
D2R=math.radians
# name: (azimuth deg [0 = in front, + = towards character left; hero is relative to the posed head], elevation, lens or None=ortho, margin)
FULL=dict(hero=(26,6,70,1.10),front=(0,0,None,1.07),side=(90,0,None,1.07),rear=(180,0,None,1.07),rig_pose=(16,10,70,1.10))
ORTHO_ASPECT=2/3      # height / width of the orthographic sheets: the dragon is longer than it is tall
# name: (follow bone, rest-space target, rest-space view direction (target->camera), framed size)
CLOSE=dict(close_face=('head',(.12,-.53,1.91),(.52,-1,.08),1.78),close_eyes=('head',(.03,-.93,1.78),(.30,-1,.05),.80),close_horns=('head',(.10,-.38,2.07),(.65,-1,.16),1.12),
  close_scales=('thigh.L',(.352,.355,.552),(1,-.60,.10),.46),close_claws=('forefoot.L',(.315,-.45,.095),(.55,-1,.30),.50),close_wing=(None,(1.04,.16,1.24),(.75,-1,.10),1.42))
# depth of field: name: (focus point in the target's space, aperture diameter in metres). Blur at depth offset x = aperture*x/distance
DOF=dict(hero=.022,close_face=.030,close_eyes=.006,close_horns=.022,close_scales=.010,close_claws=.012,close_wing=.020)
def setcam(o,pos,tgt):
    o.location=pos; o.rotation_euler=(Vector(tgt)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
def viewdir(az,el): return Vector((math.sin(D2R(az))*math.cos(D2R(el)),-math.cos(D2R(az))*math.cos(D2R(el)),math.sin(D2R(el))))
def _mat(name,col,rough=.9):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Specular IOR Level'].default_value=.2; return m
def link(o,recv,block=None,on=True):
    """light o only reaches the objects in recv (on=False: everything but those) and is only blocked by those in block"""
    for k,L in(('receiver_collection',recv),('blocker_collection',block)):
        if L is None: continue
        c=bpy.data.collections.new(f'LL_{o.name}_{k[:4]}'); [c.objects.link(x) for x in L]; setattr(o.light_linking,k,c)
        if not on:
            for x in c.collection_objects: x.light_linking.link_state='EXCLUDE'
def aim_backdrop(cam):
    """centre the pool of light on the set exactly behind the subject, for any camera height"""
    rot=bpy.data.objects['STUDIO_rotator']; bpy.context.view_layer.update(); M=rot.matrix_world.inverted()@cam.matrix_world; p=M.translation; d=M.to_3x3()@Vector((0,0,-1))
    q=p.copy(); n=0
    while n<4000:                                       # walk along the view axis to the floor or the wall
        q=q+d*.01; n+=1; f=COVE_R-math.sqrt(max(COVE_R**2-min(max(q.y-COVE_Y,0),COVE_R)**2,0))
        if q.y>=COVE_Y+COVE_R-.02 or q.z<=f: break
    b=bpy.data.objects['BACKDROP']; q.z+=.25; setcam(b,(0,q.y-6.,q.z+3.),q)
COVE_Y,COVE_R=3.2,2.6
def cyc(name,m,C,rot,tilt=0.):
    """floor -> quarter-round cove -> wall; tilt drops the floor from 0.8 m in front towards the camera, so an eye-level view still sees ground and the feet stand on a flat part"""
    prof=[(y,-tilt*max(-y-.8,0)) for y in(-17,-12,-9,-6,-4,-2,-1,-.8,0,1.5,COVE_Y)]+[(COVE_Y+COVE_R*math.sin(a),COVE_R-COVE_R*math.cos(a)) for a in [math.pi/2*i/32 for i in range(1,33)]]+[(COVE_Y+COVE_R,6),(COVE_Y+COVE_R,11)]
    v=[(x,y,z) for y,z in prof for x in(-14,14)]; f=[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(prof)-1)]
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.shade_smooth(); me.materials.append(m); o=bpy.data.objects.new(name,me); C.objects.link(o); o.parent=rot; return o
def window(l):
    """soft two-by-two window: bright panes with blurred edges, brighter at the top"""
    l.use_nodes=True; nt=l.node_tree; nt.nodes.clear(); N=nt.nodes.new; L=nt.links.new; g=N('ShaderNodeNewGeometry'); x=N('ShaderNodeSeparateXYZ'); L(g.outputs['Parametric'],x.inputs[0])
    def M(op,a,b): 
        n=N('ShaderNodeMath'); n.operation=op
        for i,q in enumerate((a,b)):
            if isinstance(q,(int,float)): n.inputs[i].default_value=q
            else: L(q,n.inputs[i])
        return n.outputs[0]
    def step(v,a,b):
        n=N('ShaderNodeMapRange'); n.interpolation_type='SMOOTHSTEP'; n.inputs['From Min'].default_value=a; n.inputs['From Max'].default_value=b; L(v,n.inputs['Value']); return n.outputs[0]
    k=1.
    for ax in(0,1):
        c=M('ABSOLUTE',M('SUBTRACT',x.outputs[ax],.5),0); k=M('MULTIPLY',k,M('MULTIPLY',step(c,.015,.06),step(c,.5,.40)))
    e=N('ShaderNodeEmission'); L(k,e.inputs[1]); o=N('ShaderNodeOutputLight'); L(e.outputs[0],o.inputs[0])
def apply(ctx):
    S=bpy.context.scene; C=bpy.data.collections.new('Studio'); S.collection.children.link(C)
    rot=bpy.data.objects.new('STUDIO_rotator',None); C.objects.link(rot)
    m=_mat('StudioWarm',(.50,.478,.452)); sets=[cyc('STUDIO_cyc',m,C,rot),cyc('STUDIO_wall',m,C,rot,.03)]      # STUDIO_wall = same set with a sloping floor, for the orthographic sheets
    w=sets[1]; w.hide_render=True; w.hide_viewport=True
    def area(n,pos,tgt,size,e,col,sy=None):
        l=bpy.data.lights.new(n,'AREA'); l.energy=e; l.size=size; l.color=col
        if sy: l.shape='RECTANGLE'; l.size_y=sy
        o=bpy.data.objects.new(n,l); C.objects.link(o); setcam(o,pos,tgt); o.parent=rot; o.visible_camera=False; return o
    objs=[o for o in bpy.data.objects if o.type=='MESH' and o.name.startswith('DRG_')]; memb=[o for o in objs if o.name.endswith('_membrane')]; eyes=[o for o in objs if o.name=='DRG_eyes']
    k=area('KEY_soft',(-4.2,-2.4,3.9),(0,0,1.1),2.4,680,(1,.935,.85))
    f=area('FILL_soft',(4.6,-3.2,1.8),(0,0,1.0),3.6,45,(.80,.89,1))
    rl=area('RIM_L',(-1.5,4.3,3.4),(0,0,1.4),.9,96,(.88,.94,1),2.6); rr=area('RIM_R',(1.5,4.3,3.2),(0,0,1.3),.9,109,(.92,.96,1),2.6)
    g=area('GLOW_wings',(0,3.2,2.2),(0,0,1.3),3.0,310,(1,.86,.88),2.0)
    b=area('BACKDROP',(0,-1.,4),(0,5,1),2.6,130,(1,.955,.89)); b.data.spread=D2R(80)
    w=area('EYE_window',(2.1,-3.7,4.4),(0,-.8,1.8),2.2,130,(1,.98,.95)); window(w.data)
    if objs: link(g,memb,memb); link(w,eyes,eyes); link(k,eyes,on=False); link(f,eyes,on=False)
    link(b,sets,sets)
    for l in(rl,rr): l.data.spread=D2R(80)      # they stand close to the wall; a wider beam draws hard edges on it. Further to the side they shine past the cheek onto the nose
    W=bpy.data.worlds.new('StudioWorld'); W.use_nodes=True; b=W.node_tree.nodes['Background']; b.inputs[0].default_value=(.90,.94,1,1); b.inputs[1].default_value=.075; S.world=W
    def cam(n,ortho): 
        c=bpy.data.cameras.new('CAM_'+n); o=bpy.data.objects.new('CAM_'+n,c); C.objects.link(o); c.clip_end=60
        if ortho: c.type='ORTHO'
        c.sensor_width=36; return o
    for n,(az,el,lens,mg) in FULL.items():
        o=cam(n,lens is None); d=viewdir(az,el); t=Vector((0,.25 if n!='hero' else .05,1.2))
        if lens: o.data.lens=lens
        else: o.data.ortho_scale=4.2
        setcam(o,t+d*(8 if lens else 5),t)
    for n,(bone,t,d,size) in CLOSE.items():
        o=cam(n,False); o.data.lens=100; d=Vector(d).normalized(); setcam(o,Vector(t)+d*size*100/36,t)
    S.camera=bpy.data.objects['CAM_hero']; rot.rotation_euler.z=D2R(FULL['hero'][0])
    S.render.engine='CYCLES'; c=S.cycles; c.device='CPU'; c.samples=40; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.use_adaptive_sampling=True; c.adaptive_threshold=.04
    c.max_bounces=7; c.diffuse_bounces=3; c.glossy_bounces=3; c.transmission_bounces=4; c.transparent_max_bounces=8; c.caustics_reflective=c.caustics_refractive=False; c.sample_clamp_indirect=4; c.sample_clamp_direct=0      # no direct clamp: it cuts off light by how it was sampled, which draws hard edges on walls, floor and skin
    S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=0
    S.render.resolution_x=S.render.resolution_y=1600; S.render.fps=24; S.render.image_settings.file_format='PNG'
