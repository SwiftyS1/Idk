"""Do front and hind legs pass through each other?  python check_legs.py dragon.blend [Action ...]
Prints the deepest overlap in every action; exit code 1 if one is deeper than LIMIT. validate.py does not test this.
LIMIT: soft parts may press 3 cm into each other, as they do in Sit (28 mm). The run that went wrong was 103 mm deep."""
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); blend,*want=sys.argv[1:]; sys.argv=['check_legs']
import bpy,numpy as np,validate as V; from mathutils import Vector; from mathutils.bvhtree import BVHTree
LIMIT=30; bpy.ops.wm.open_mainfile(filepath=blend); rig=next(o for o in bpy.data.objects if o.type=='ARMATURE'); body=next(o for o in V.skinned(rig) if V.key(o)=='DRG_body')
name={g.index:g.name for g in body.vertex_groups}; W={a+s:np.zeros(len(body.data.vertices)) for a in 'FH' for s in('.L','.R')}
for v in body.data.vertices:
    for e in v.groups:
        n=name[e.group]; k='F' if any(t in n for t in('fore','upperarm')) else 'H' if any(t in n for t in('thigh','shin','metatarsus','hind')) else None
        if k and n[-2:] in('.L','.R'): W[k+n[-2:]][v.index]+=e.weight
face=[tuple(p.vertices) for p in body.data.polygons]; tri={k:[f for f in face if (w[list(f)]>.8).all()] for k,w in W.items()}; pts={k:np.where(w>.8)[0] for k,w in W.items()}
assert all(len(p)>500 for p in pts.values()),{k:len(p) for k,p in pts.items()}      # a renamed bone must not make the check pass
def depth(c):
    C=[Vector(x) for x in c]; worst=0
    for a,b in(('F.L','H.L'),('F.R','H.R')):
        for p,q in((a,b),(b,a)):
            lo,hi=c[pts[q]].min(0),c[pts[q]].max(0); I=[i for i in pts[p] if (c[i]>=lo).all() and (c[i]<=hi).all()]; t=BVHTree.FromPolygons(C,tri[q]) if I else None
            for i in I:
                co,no,_,_=t.find_nearest(C[i],.12)
                if co is not None and (C[i]-co).length>worst and (C[i]-co).normalized().dot(no)<-.7: worst=(C[i]-co).length      # behind the surface
    return worst*1000
bad=0; names=want or [a.name for a in bpy.data.actions if a.use_frame_range and not a.name.startswith('MCH')]; assert names,'no action to test'
for n in names:
    act=bpy.data.actions[n]; V.zero(rig); V.setact(rig,act,'OBJECT'); s,e=V.rng(act); d=[]
    for f in range(s,e+1): bpy.context.scene.frame_set(f); d.append((depth(V.deformed([body])['DRG_body']),f))
    m,f=max(d); bad+=m>LIMIT; print(f'{"FAIL" if m>LIMIT else "PASS"} {n}: legs overlap at most {m:.0f} mm (limit {LIMIT}), frame {f}',flush=True)
sys.exit(bad>0)
