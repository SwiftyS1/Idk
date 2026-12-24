"""Full build: python build.py [out.blend]. Stages are optional so each can be developed alone."""
import sys,os,importlib; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import bpy,base
stages=os.environ.get('STAGES','materials,rig,anim,studio').split(',')
ctx=base.build()
for s in stages:
    try: m=importlib.import_module(s)
    except ModuleNotFoundError as e:
        if e.name!=s: raise
        print('stage missing:',s); continue
    m.apply(ctx); print('stage ok:',s)
out=os.path.abspath(sys.argv[1]) if len(sys.argv)>1 else base.WORK+'/dragon.blend'
bpy.ops.wm.save_as_mainfile(filepath=out,compress=True); print('saved',out)
