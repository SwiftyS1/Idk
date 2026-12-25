"""Draft scene: the pearl studio (same cameras and light names, so render.py works unchanged) turned to night. The scene worker replaces this file."""
import bpy,studio
def apply(ctx):
    studio.apply(ctx); m=bpy.data.materials['StudioWarm'].node_tree.nodes['Principled BSDF']; m.inputs['Base Color'].default_value=(.006,.012,.035,1)
    for n,(e,c) in dict(KEY_soft=(520,(.72,.86,1)),FILL_soft=(60,(.35,.55,1)),RIM_L=(420,(.25,.55,1)),RIM_R=(420,(.25,.55,1)),GLOW_wings=(260,(.2,.45,1))).items(): l=bpy.data.objects[n].data; l.energy=e; l.color=c
    b=bpy.data.worlds['StudioWorld'].node_tree.nodes['Background']; b.inputs[0].default_value=(.05,.12,.4,1); b.inputs[1].default_value=.15
def fx(ctx): pass
