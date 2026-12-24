"""Studio stage: cyclorama, soft key / fill / rim, world, colour management, named cameras.
Everything hangs off STUDIO_rotator, which render.py turns to the camera's azimuth, so each view gets the same light."""
import bpy,math
from mathutils import Vector
D2R=math.radians
# name: (azimuth deg [0 = in front, + = towards character left; hero is relative to the posed head], elevation, lens or None=ortho, margin)
FULL=dict(hero=(26,6,70,1.10),front=(0,0,None,1.10),side=(90,0,None,1.08),rear=(180,0,None,1.10),rig_pose=(38,12,70,1.12))
# name: (follow bone, rest-space target, rest-space view direction (target->camera), framed size)
CLOSE=dict(close_face=('head',(.03,-.58,1.93),(.52,-1,.08),1.90),close_eyes=('head',(.05,-.93,1.77),(.30,-1,.05),.62),close_horns=('head',(.03,-.42,2.27),(.65,-1,.22),1.12),
  close_scales=('thigh.L',(.36,.38,.56),(1,-.45,.30),.52),close_claws=('forefoot.L',(.315,-.47,.07),(.55,-1,.50),.44),close_wing=(None,(1.0,.16,1.27),(.75,-1,.10),1.30))
def setcam(o,pos,tgt):
    o.location=pos; o.rotation_euler=(Vector(tgt)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
def viewdir(az,el): return Vector((math.sin(D2R(az))*math.cos(D2R(el)),-math.cos(D2R(az))*math.cos(D2R(el)),math.sin(D2R(el))))
def _mat(name,col,rough=.9):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Specular IOR Level'].default_value=.2; return m
def apply(ctx):
    S=bpy.context.scene; C=bpy.data.collections.new('Studio'); S.collection.children.link(C)
    rot=bpy.data.objects.new('STUDIO_rotator',None); C.objects.link(rot)
    m=_mat('StudioWarm',(.80,.755,.695))
    # cyclorama: floor -> quarter-round cove -> wall
    prof=[(-9,0),(-4,0),(0,0),(3.2,0)]+[(3.2+2.6*math.sin(a),2.6-2.6*math.cos(a)) for a in [math.pi/2*i/16 for i in range(1,17)]]+[(5.8,6),(5.8,11)]
    v=[(x,y,z) for y,z in prof for x in(-14,14)]; f=[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(prof)-1)]
    me=bpy.data.meshes.new('STUDIO_cyc'); me.from_pydata(v,[],f); me.shade_smooth(); me.materials.append(m); cyc=bpy.data.objects.new('STUDIO_cyc',me); C.objects.link(cyc); cyc.parent=rot
    # self-lit wall: a vertical gradient close to what the cyclorama reads as
    wm=bpy.data.materials.new('StudioWall'); wm.use_nodes=True; nt=wm.node_tree; nt.nodes.clear(); e=nt.nodes.new('ShaderNodeEmission'); r=nt.nodes.new('ShaderNodeValToRGB'); g=nt.nodes.new('ShaderNodeNewGeometry'); x=nt.nodes.new('ShaderNodeSeparateXYZ'); mr=nt.nodes.new('ShaderNodeMapRange'); o=nt.nodes.new('ShaderNodeOutputMaterial')
    mr.inputs['From Min'].default_value=-1.; mr.inputs['From Max'].default_value=3.5; r.color_ramp.elements[0].color=(.66,.62,.565,1); r.color_ramp.elements[1].color=(.80,.765,.71,1)
    for a,b in((g.outputs['Position'],x.inputs[0]),(x.outputs['Z'],mr.inputs['Value']),(mr.outputs[0],r.inputs[0]),(r.outputs[0],e.inputs[0]),(e.outputs[0],o.inputs[0])): nt.links.new(a,b)
    # plain wall for the orthographic sheets (there the floor is edge-on, so it is hidden from camera only)
    me=bpy.data.meshes.new('STUDIO_wall'); me.from_pydata([(-14,5.7,-6),(14,5.7,-6),(14,5.7,11),(-14,5.7,11)],[],[(0,1,2,3)]); me.materials.append(wm); w=bpy.data.objects.new('STUDIO_wall',me); C.objects.link(w); w.parent=rot; w.visible_diffuse=w.visible_glossy=w.visible_shadow=False; w.hide_render=True; w.hide_viewport=True
    def area(n,pos,tgt,size,e,col,sy=None):
        l=bpy.data.lights.new(n,'AREA'); l.energy=e; l.size=size; l.color=col
        if sy: l.shape='RECTANGLE'; l.size_y=sy
        o=bpy.data.objects.new(n,l); C.objects.link(o); setcam(o,pos,tgt); o.parent=rot; o.visible_camera=False; return o
    area('KEY_soft',(-2.7,-4.2,4.3),(0,0,1.1),2.0,300,(1,.935,.845))
    area('FILL_soft',(4.4,-3.4,2.0),(0,0,1.0),3.4,32,(.86,.92,1))
    area('RIM_L',(-3.2,3.6,3.7),(0,0,1.3),1.3,150,(.80,.90,1),2.4); area('RIM_R',(3.4,3.4,3.3),(0,0,1.2),1.1,90,(1,.93,.86),2.2)
    area('BACKDROP',(0,1.6,6.5),(0,5.6,1.8),4,190,(1,.965,.915))
    W=bpy.data.worlds.new('StudioWorld'); W.use_nodes=True; b=W.node_tree.nodes['Background']; b.inputs[0].default_value=(.93,.95,1,1); b.inputs[1].default_value=.17; S.world=W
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
    c.max_bounces=7; c.diffuse_bounces=3; c.glossy_bounces=3; c.transmission_bounces=4; c.transparent_max_bounces=8; c.caustics_reflective=c.caustics_refractive=False; c.sample_clamp_indirect=6
    S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=0
    S.render.resolution_x=S.render.resolution_y=1600; S.render.fps=24; S.render.image_settings.file_format='PNG'
