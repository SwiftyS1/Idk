"""Draft surface: plain colours plus one glowing edge texture for the crystals. The surface worker replaces this file."""
import bpy,os,numpy as np
from PIL import Image
TEX=os.path.normpath(os.path.dirname(os.path.abspath(__file__))+'/../textures')
def apply(ctx):
    n=1024; v,u=np.meshgrid(1-(np.arange(n)+.5)/n,((np.arange(n)+.5)/n*4)%1,indexing='ij'); e=np.exp(-(np.minimum(u,1-u)/.05)**2)+.8*np.clip((v-.93)/.07,0,1); f=f'{TEX}/crystal_emission.png'
    Image.fromarray((np.clip(e[...,None]*np.array([.45,.80,1.]),0,1)*255).astype(np.uint8)).save(f)
    col=dict(Skin=(.010,.030,.12),Skin_Lid=(.012,.035,.13),Scale=(.012,.045,.20),Plate=(.10,.24,.60),Crystal=(.015,.07,.36),WingBone=(.04,.13,.45),Membrane=(.006,.016,.075),Tongue=(.10,.12,.4),Lash=(.004,.008,.03),Eye=(.02,.25,.9),Bolt=(.6,.9,1))
    for k,c in col.items():
        m=bpy.data.materials.get(k) or bpy.data.materials.new(k); m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*c,1); p.inputs['Roughness'].default_value=.28
        if k=='Crystal': t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(f); m.node_tree.links.new(t.outputs[0],p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value=4
        if k in('Bolt','Eye'): p.inputs['Emission Color'].default_value=(.45,.8,1,1); p.inputs['Emission Strength'].default_value=12 if k=='Bolt' else .6
