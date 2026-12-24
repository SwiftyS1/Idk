"""Stage 0: turn numpy geometry into named Blender objects. ctx = dict(objs, weights, isl, grid)"""
import bpy,sys,os,pickle,numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE); import sculpt
_S='/tmp/claude-0/s/039046603321/scratchpad'   # original build machine
WORK=os.environ.get('DRAGON_WORK') or (_S if os.path.isdir(_S) else os.path.join(HERE,'..','.work'))
SLOTS=dict(horns=['Horn'],spikes=['Spike'],tailtip=['Spike'],claws=['Horn'],eyes=['Eye'],lids=['Skin_Lid','Lash'],brows=['Lash'],tongue=['Tongue'],plates=['Plate'],scales=['Scale'],
  wings_bones=['WingBone','Horn'],wings_membrane=['Membrane'],ears_bones=['WingBone'],ears_membrane=['Membrane'])
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; C=bpy.data.collections.new('Dragon'); S.collection.children.link(C)
    d=np.load(WORK+'/body.npz'); g=sculpt.Grid.__new__(sculpt.Grid); g.V,g.lo,g.h=d['V'],d['lo'],float(d['h'])
    mat=lambda n:bpy.data.materials.get(n) or bpy.data.materials.new(n)
    objs,W,I={},{},{}
    q=dict(np.load(HERE+'/../data/body_quads.npz'))
    v=q['v'].copy(); lo,top=v[:,2].min(),.06; k=v[:,2]<top                      # flatten soles: remap [lo,top] -> [0,top] so the feet stand on z=0
    if lo<0: v[k,2]=(v[k,2]-lo)/(top-lo)*top
    q['v']=v; m=bpy.data.meshes.new('DRG_body'); m.from_pydata(q['v'].tolist(),[],[[i for i in f if i>=0] for f in q['f'].tolist()]); m.shade_smooth()
    o=bpy.data.objects.new('DRG_body',m); C.objects.link(o); m.materials.append(mat('Skin')); objs['body']=o
    for k,(v,f,uv,mi,w,isl) in pickle.load(open(WORK+'/parts.pkl','rb')).items():
        m=bpy.data.meshes.new('DRG_'+k); m.from_pydata(v.tolist(),[],f); m.shade_smooth()
        for s in SLOTS[k]: m.materials.append(mat(s))
        m.polygons.foreach_set('material_index',mi); u=m.uv_layers.new(name='UVMap'); li=np.empty(len(m.loops),int); m.loops.foreach_get('vertex_index',li); u.data.foreach_set('uv',uv[li].ravel().astype(np.float32)); m.update()
        o=bpy.data.objects.new('DRG_'+k,m); C.objects.link(o); objs[k]=o; W[k]=w; I[k]=isl
    print('base: parts',WORK+'/parts.pkl',{k:len(objs[k].data.vertices) for k in('scales','wings_membrane')})
    return dict(objs=objs,weights=W,isl=I,grid=g,collection=C)
