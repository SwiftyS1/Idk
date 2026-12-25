"""Storm dragon: the pearl dragon's body mesh, skeleton, controls and moves with crystal parts, a new surface and a storm scene.
python storm_build.py OUT.blend [--scene SCENE.blend]
DRAGON_WORK holds body.npz and pearl_parts.pkl (body.npz and parts.pkl of the pearl build).
STAGES=surface,rig,anim,scene (default). STAGES=surface,scene skips skeleton and moves: a quick look in the rest pose."""
import os,sys,pickle,importlib
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE,os.path.normpath(HERE+'/../../dragon-asset/src')]
import bpy,numpy as np,base,parts,sculpt
WORK=base.WORK; STAGES=os.environ.get('STAGES','surface,rig,anim,scene').split(',')
base.SLOTS.update(horns=['Crystal'],spikes=['Crystal'],tailtip=['Crystal'],claws=['Crystal'],brows=['Crystal'],ears_bones=['Crystal'],wings_bones=['WingBone','Crystal'],bolts=['Bolt'])
def opt(n):
    try: return importlib.import_module(n)
    except ModuleNotFoundError as e:
        if e.name!=n: raise
        print('not there yet:',n)
def join(a,b):
    """two Part.get() results as one"""
    n=len(a[0]); return np.vstack([a[0],b[0]]),list(a[1])+[tuple(i+n for i in f) for f in b[1]],np.vstack([a[2],b[2]]),list(a[3])+list(b[3]),list(a[4])+list(b[4]),np.r_[a[5],b[5]+a[5].max()+1]
def make_parts():
    d=np.load(WORK+'/body.npz'); g=sculpt.Grid.__new__(sculpt.Grid); g.V,g.lo,g.h=d['V'],d['lo'],float(d['h']); sk=parts.Skin()
    R=pickle.load(open(WORK+'/pearl_parts.pkl','rb')); pearl=dict(R)
    for n in('storm_head','storm_body'):
        m=opt(n)
        if m: R.update(m.parts(g,sk,pearl))
    if 'spikes_body' in R: R['spikes']=join(R['spikes'],R.pop('spikes_body'))
    bad=[k for k,v in R.items() if np.isnan(v[0]).any()]; assert not bad,f'not a number in {bad}'
    bolts=R.pop('bolts',None); pickle.dump(R,open(WORK+'/parts.pkl','wb')); return bolts
def add_bolts(ctx,b):
    """the lightning on the body is a mesh of its own; each point follows the skin right under it"""
    v,f,uv,mi,_,_=b; m=bpy.data.meshes.new('DRG_bolts'); m.from_pydata(v.tolist(),[],f); m.shade_smooth(); m.materials.append(bpy.data.materials.get('Bolt') or bpy.data.materials.new('Bolt'))
    u=m.uv_layers.new(name='UVMap'); li=np.empty(len(m.loops),int); m.loops.foreach_get('vertex_index',li); u.data.foreach_set('uv',uv[li].ravel().astype(np.float32)); m.update()
    o=bpy.data.objects.new('DRG_bolts',m); ctx['collection'].objects.link(o)
    if 'rig' in ctx:
        import rig; from mathutils import Matrix
        X=rig.one_side(rig.skin_binder(ctx['objs']['body'])(np.asarray(v,float),ctx['skin']['body']),np.asarray(v)[:,0],ctx['bone_names'])
        rig.assign(o,X,ctx['bone_names']); o.parent=ctx['rig']; o.matrix_parent_inverse=Matrix.Identity(4); md=o.modifiers.new('Armature','ARMATURE'); md.object=ctx['rig']
    ctx['objs']['bolts']=o
def reshape(objs,warp):
    """bend the finished meshes and their shape keys with one smooth function of space, so everything that touches still touches"""
    for o in objs.values():
        for b in([k.data for k in o.data.shape_keys.key_blocks] if o.data.shape_keys else [])+[o.data.vertices]:
            a=np.empty(len(b)*3); b.foreach_get('co',a); b.foreach_set('co',warp(a.reshape(-1,3)).ravel())
        o.data.update()
def save(p): bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(p),compress=True); print('saved',p)
if __name__=='__main__':
    out=sys.argv[1]; bolts=make_parts(); ctx=base.build()
    for s in STAGES:
        m={'surface':opt('storm_surface'),'scene':opt('storm_scene')}.get(s) or importlib.import_module(s); m.apply(ctx); print('stage ok:',s)
        if s==('rig' if 'rig' in STAGES else 'surface'):
            if bolts: add_bolts(ctx,bolts)
            h=opt('storm_head')
            if h and hasattr(h,'warp'): reshape(ctx['objs'],h.warp)
    save(out)
    if '--scene' in sys.argv: opt('storm_scene').fx(ctx); save(sys.argv[sys.argv.index('--scene')+1])
