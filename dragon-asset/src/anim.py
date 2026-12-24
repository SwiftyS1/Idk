"""Animation library for RIG_dragon. 24 fps, in place, loops close exactly.
Rotations are authored in armature space: D(bone) = D(parent) * Q(bone), so +X pitches the nose down,
+Z turns to the character's left, +Y tilts the crown to the left. See CONTRACT.md for bone names."""
import bpy, math, numpy as np
from mathutils import Quaternion as Qt, Vector as Ve
from scipy.interpolate import PchipInterpolator
FPS=24; TAU=2*math.pi
sin,cos,pi=math.sin,math.cos,math.pi
ss=lambda x:(lambda t:t*t*(3-2*t))(min(1,max(0,x)))
def R(*ops):
    """R(('z',20),('x',-5)): left-to-right composition, degrees."""
    q=Qt()
    for a,d in ops: q=q@Qt({'x':(1,0,0),'y':(0,1,0),'z':(0,0,1)}[a] if isinstance(a,str) else a,math.radians(d))
    return q
def kf(t,*pts): return float(PchipInterpolator([p[0] for p in pts],[p[1] for p in pts])(min(max(t,pts[0][0]),pts[-1][0])))
def blink(f,at,n=7):
    x=(f-at)/n; return 0. if x<=0 or x>=1 else sin(pi*x)**.6

class Pose:
    def __init__(s): s.q={};s.w={};s.l={};s.p={};s.f={}
    def rot(s,b,*ops): s.q[b]=s.q.get(b,Qt())@R(*ops); return s
    def world(s,b,*ops): s.w[b]=R(*ops); return s               # orientation relative to rest, in armature space
    def loc(s,b,*v): s.l[b]=s.l.get(b,Ve())+Ve(v); return s
    def both(s,b,*ops):                                          # mirrored pair
        s.rot(b+'.L',*ops); s.rot(b+'.R',*[(a,d if a=='x' else -d) for a,d in ops]); return s
    def bloc(s,b,x,y,z): s.loc(b+'.L',x,y,z); s.loc(b+'.R',-x,y,z); return s
    def tail(s,elev,yaw):                                        # absolute elevation / yaw of each tail bone
        for i,(e,y) in enumerate(zip(elev,yaw)): s.w[f'tail{i+1}']=('tail',e,y)
    def fold(s,v): s.f={'L':v,'R':v}
    def foot(s,f,x=0,y=0,z=0,pitch=0,curl=None):
        """ball-of-foot control; pitch>0 lifts the heel, toes counter-rotate so they stay flat"""
        n,sd=f.split('.'); s.loc(f'CTRL-{n}.{sd}',x,y,z); s.rot(f'CTRL-{n}.{sd}',('x',pitch)); c=-pitch*1.06 if curl is None else curl
        t={'forefoot':'foretoe','hindfoot':'hindtoe'}[n]
        for i in range(1,5): s.rot(f'{t}{i}.{sd}',('x',c))

FACE=('blink_L','blink_R','smile','cheek','jaw_open')
class Rig:
    def __init__(s,ob):
        s.ob=ob; s.B=ob.data.bones; s.rest={b.name:b.matrix_local.to_quaternion() for b in s.B}; s.miss=set(); s.order=[]
        def walk_(b):
            s.order.append(b.name)
            for c in b.children: walk_(c)
        for b in s.B:
            if b.parent is None: walk_(b)
        s.elev={b.name:math.degrees(math.atan2((b.tail_local-b.head_local).z,(b.tail_local-b.head_local).y)) for b in s.B if b.name.startswith('tail')}
    def solve(s,p):
        for k in list(p.q)+list(p.w)+list(p.l):
            if k not in s.B: s.miss.add(k)
        D={};out={}
        for n in s.order:
            b=s.B[n]; Dp=D[b.parent.name] if b.parent and b.use_inherit_rotation else Qt(); q=p.q.get(n,Qt())
            if n in p.w:
                w=p.w[n]; w=R(('z',w[2]),('x',w[1]-s.elev[n])) if isinstance(w,tuple) else w; q=Dp.inverted()@w@q
            D[n]=Dp@q; r=s.rest[n]; out[n]=(r.inverted()@q@r, r.inverted()@p.l.get(n,Ve()))
        return out

# --------------------------------------------------------------------------- the clips: f(frame, length) -> Pose
def base_life(p,ph,a=1.):
    """breathing + soft secondary motion shared by the calm clips; ph counts whole breaths"""
    b=sin(TAU*ph); p.rot('chest',('x',-1.3*a*b)); p.rot('spine',('x',.5*a*b)); p.rot('neck1',('x',.9*a*sin(TAU*ph-.6))); p.rot('neck3',('x',.6*a*sin(TAU*ph-1.2)))
    p.both('wing_upper',('y',-1.6*a*sin(TAU*ph-.4))); p.both('ear1',('z',2.*a*sin(TAU*ph-1.)))
REST_EL=[-25,-23,-21,-16,-7,5,16]
def tailwave(p,ph,amp,el=REST_EL,lag=.55):
    p.tail([e+amp*.12*sin(TAU*ph*2-i*lag) for i,e in enumerate(el)],[amp*(.35+.65*i/6)*sin(TAU*ph-i*lag) for i in range(7)])
def drape(p,k,ph=0.,up=-14,fold=.12):
    """relaxed half-spread wings: wrist high, fingers hanging. k 0..1 blends from full spread. Avoids fold=.3-.7, where finger 1 swings overhead"""
    p.both('wing_upper',('y',up*k),('z',-10*k)); p.both('wing_fore',('y',4*k)); p.fold(fold*k)
    for i,row in enumerate([(30,20,18),(16,8,6),(6,2,0),(0,0,0)]):
        for j,v in enumerate(row): p.both(f'wing_finger{i+1}_{j+1}',('y',v*k+(.5*sin(TAU*ph-.6) if j else 0)))
def idle(f,n):
    p=Pose(); u=f/n; base_life(p,2*u); p.loc('COG',.010*sin(TAU*u),0,-.010+.006*sin(TAU*2*u-.3)); p.rot('COG',('y',.8*sin(TAU*u)))
    y=7*sin(TAU*u-.5)+2*sin(TAU*2*u); p.rot('neck2',('z',.4*y)); p.rot('head',('z',.6*y),('y',2.5*sin(TAU*u+.6)),('x',1.5*sin(TAU*2*u-1.4)))
    p.loc('CTRL-gaze',.25*sin(TAU*u-.2),0,.03*sin(TAU*2*u)); tailwave(p,u,13); b=max(blink(f,30),blink(f,78)); p.p.update(blink_L=b,blink_R=b,smile=.25)
    p.rot('ear1.L',('z',10*blink(f,52,12))); drape(p,1,2*u,up=-4,fold=.15); return p
STRIDE=dict(Walk=(.30,.64),Run=(.36,.34))        # stance length, duty factor
def gait(p,name,u,feet,lift,flex,fore=0.,roll=26):
    """fore = shifts the fore-foot stance back under the shoulder (+Y)"""
    L,d=STRIDE[name]
    for ft,off in feet.items():
        x=(u-off)%1.; o=fore if ft.startswith('fore') else 0.
        if x<d:                                                    # planted: constant velocity backwards (+Y)
            p.foot(ft,0,o-L/2+L*x/d,0,roll*ss((x/d-.72)/.28))
        else:
            k=(x-d)/(1-d); v=L/d*(1-d)                             # hermite swing: leaves and lands at ground speed
            h00,h10,h01,h11=2*k**3-3*k*k+1,k**3-2*k*k+k,-2*k**3+3*k*k,k**3-k*k
            y=h00*L/2+h10*v-h01*L/2+h11*v; z=lift*sin(pi*k)*(1-.25*k)
            pit=roll*(1-ss(k/.45))+flex*sin(pi*k)**2; p.foot(ft,0,o+y,z,pit,curl=-1.06*pit*(1-ss(k/.45))-14*sin(pi*k))
def walk(f,n):
    p=Pose(); u=f/n; gait(p,'Walk',u,{'hindfoot.L':0,'forefoot.L':.25,'hindfoot.R':.5,'forefoot.R':.75},.085,24)
    s=sin(TAU*u); s2=sin(2*TAU*u)
    p.loc('COG',.016*sin(TAU*(u-.07)),0,-.030+.010*cos(2*TAU*(u-.10))); p.rot('pelvis',('z',4.5*cos(TAU*u)),('y',-3*s)); p.rot('spine',('z',-3*cos(TAU*(u-.12)))); p.rot('chest',('z',-3.5*cos(TAU*(u-.25))),('y',2.5*sin(TAU*(u-.25))))
    p.rot('neck1',('x',1.6*s2)); p.rot('neck3',('x',1.6*sin(2*TAU*u-1.))); p.world('head',('z',2.5*s),('y',2.2*sin(TAU*u+.5)),('x',1.8*sin(2*TAU*u-1.4)))
    p.both('ear1',('z',3*sin(2*TAU*u-1.2))); p.both('ear2',('z',4*sin(2*TAU*u-2.))); p.both('wing_upper',('y',-2.5*sin(2*TAU*u-.8)))
    tailwave(p,u,15,el=[-18,-16,-14,-8,0,9,18]); p.fold(.8); b=blink(f,20,6); p.p.update(smile=.45,blink_L=b,blink_R=b); return p
def run(f,n):
    p=Pose(); u=f/n; gait(p,'Run',u,{'hindfoot.L':.0,'hindfoot.R':.10,'forefoot.L':.46,'forefoot.R':.56},.15,34,fore=.10)
    c=cos(TAU*(u-.18)); p.loc('COG',0,-.015*sin(TAU*u),-.050+.030*cos(TAU*(u-.97))+.012*cos(2*TAU*(u-.97))); p.rot('COG',('x',-5*cos(TAU*(u-.27))))
    p.rot('pelvis',('x',-5*cos(TAU*(u-.95)))); p.rot('spine',('x',2.8*cos(TAU*(u-.95)))); p.rot('chest',('x',2*cos(TAU*(u-.95)))); p.rot('neck1',('x',6+3*c)); p.rot('neck2',('x',4)); p.world('head',('x',2+3*sin(TAU*u-.6)),('y',1.5*sin(TAU*u)))
    p.both('ear1',('z',14+6*sin(TAU*u-1.))); p.both('ear2',('z',8+8*sin(TAU*u-2.))); p.both('wing_upper',('y',-5*sin(TAU*u-.5)))
    p.tail([v+9*sin(TAU*u-i*.5) for i,v in enumerate([-8,-4,0,4,8,12,16])],[5*sin(TAU*u-i*.4) for i in range(7)])
    p.fold(.85); p.p.update(smile=.8,cheek=.5,jaw_open=.28+.08*sin(TAU*u)); return p
def flight_wings(p,up,tw=55,sweep=0,lag=0.):
    """up = elevation of the arm in degrees (+ up); tw lays the membrane out behind the arm; sweep > 0 swings the arm back towards the tail"""
    p.both('wing_upper',('z',sweep),('y',-up),('x',tw)); p.both('wing_fore',('y',lag))
    for i in range(4): p.both(f'wing_finger{i+1}_2',('y',.5*lag)); p.both(f'wing_finger{i+1}_3',('y',.6*lag))
def fly(f,n):
    p=Pose(); u=f/n; a=TAU*u; w=cos(a)-.18*cos(2*a)                 # quick down-stroke, softer recovery
    flight_wings(p,4+36*w,58+10*sin(a),sweep=22,lag=14*sin(a-.35)-2)
    z=.70-.055*cos(a-1.05); p.loc('COG',0,0,z); p.rot('COG',('x',-14+3*sin(a)))
    p.rot('spine',('x',2*sin(a-.4))); p.rot('neck1',('x',9)); p.rot('neck2',('x',4+2*sin(a))); p.world('head',('x',1.5*sin(a-.8)))
    for sd,k in(('L',0),('R',.7)):
        sg=1 if sd=='L' else -1
        p.foot('forefoot.'+sd,-.03*sg,-.005+.018*sin(a-k),z+.215+.012*sin(a-1),62,curl=14); p.foot('hindfoot.'+sd,-.02*sg,.20+.02*sin(a-k-.6),z-.075+.02*sin(a-1.4),68,curl=12)
    p.tail([-22+3*sin(a),-20+5*sin(a-.5),-14+7*sin(a-1),-6+9*sin(a-1.5),2+10*sin(a-2),10+11*sin(a-2.5),18+12*sin(a-3)],[4*sin(a-i*.4) for i in range(7)])
    p.both('ear1',('z',8+7*sin(a-.8))); p.both('ear2',('z',6+9*sin(a-1.6))); p.fold(0); p.p.update(smile=.8,cheek=.4,jaw_open=.18); return p
JSWEEP=22
def jump(f,n):
    p=Pose(); z=.04+.58*(1-((f-24)/8)**2) if 16<=f<=32 else kf(f,(0,0),(9,-.17),(12,-.16),(16,.04),(32,.04),(36,-.15),(44,-.004),(50,0),(n,0))
    pt=kf(f,(0,0),(9,5),(16,-20),(24,-4),(31,9),(36,4),(44,.4),(50,0),(n,0)); p.loc('COG',0,kf(f,(0,0),(9,.05),(16,-.04),(24,0),(32,-.02),(37,.02),(50,0),(n,0)),z); p.rot('COG',('x',pt))
    air=max(0,min(1,kf(f,(0,0),(15,0),(18,.45),(24,1),(29,.4),(32,0),(n,0))))
    for ft in('forefoot.L','forefoot.R','hindfoot.L','hindfoot.R'):
        fo=ft.startswith('fore'); t0=13.5 if fo else 16; t1=32 if fo else 33
        h=0 if f<=t0 or f>=t1 else max(0,kf(f,(t0,0),(24,.74 if fo else .60),(t1,0)))
        rl=kf(f,(0,0),(10,0),(t0,30),(20,50),(27,20),(t1,0),(n,0)); p.foot(ft,0,(-.05 if fo else .10)*air,h,rl,curl=-1.06*rl*(1-ss(h/.30))+14*air*ss(h/.30))
    p.rot('spine',('x',kf(f,(0,0),(9,-5),(16,4),(24,3),(36,-4),(46,0),(n,0)))); p.rot('neck1',('x',kf(f,(0,0),(9,8),(16,-3),(24,4),(36,9),(46,0),(n,0)))); p.world('head',('x',kf(f,(0,0),(9,-4),(16,-8),(24,0),(36,5),(44,-2),(n,0))))
    k=kf(f,(0,0),(9,0),(16,1),(29,1),(40,0),(n,0)); up=kf(f,(0,0),(9,14),(15,42),(21,-26),(26,18),(31,30),(38,-5),(n,0)); flight_wings(p,up,52*k,sweep=JSWEEP*k,lag=kf(f,(0,0),(10,-4),(17,12),(23,-8),(30,4),(40,0),(n,0)))
    drape(p,kf(f,(0,1),(6,.95),(15,0),(33,0),(46,1),(n,1)),0,up=-4,fold=.15); p.tail([kf(f-i*.8,(0,v),(9,v+16),(17,v+15),(24,v-6),(29,v+4),(35,v+20),(43,v+3),(50,v),(n,v)) for i,v in enumerate(REST_EL)],[0]*7)
    er=kf(f,(0,0),(9,12),(17,20),(25,-8),(33,-12),(42,4),(n,0)); p.both('ear1',('z',er)); p.both('ear2',('z',er*.8))
    b=blink(f,31,9)*.9; sm=kf(f,(0,.25),(9,.1),(18,.9),(38,.9),(n,.25)); p.p.update(smile=sm,cheek=max(0,sm-.3),jaw_open=kf(f,(0,0),(12,0),(20,.4),(30,.3),(38,0),(n,0)),blink_L=b,blink_R=b); return p
SIT=dict(z=-.115,cog=-33,pel=-10,fy=.08,clav=22,che=4,te=(-4,-12,-9,-3,1,18,48))   # tuned numerically: fore feet reach, tail rests on the floor
def sit(f=0,n=96):
    p=Pose(); u=f/n; b=sin(TAU*2*u); sl=sin(TAU*u)
    p.loc('COG',0,.02,SIT['z']); p.rot('COG',('x',SIT['cog'])); p.rot('pelvis',('x',SIT['pel'])); p.rot('spine',('x',-2+.4*b)); p.rot('chest',('x',SIT['che']-1.2*b)); p.both('foreleg_clav',('x',SIT['clav']))
    # hind feet beside the belly, fore feet between them and planted under the chest
    for sd,s in(('L',1),('R',-1)): p.foot('hindfoot.'+sd,.085*s,-.27,0); p.rot('CTRL-hindfoot.'+sd,('z',14*s)); p.foot('forefoot.'+sd,-.085*s,SIT['fy'],0); p.loc('CTRL-hindpole.'+sd,.28*s,-.1,.15)
    # the look over the right shoulder is shared out along the neck
    p.world('neck1',('z',-9),('x',-8-.6*b)); p.world('neck2',('z',-20),('x',-5)); p.world('neck3',('z',-32),('x',-2))
    p.world('head',('z',-46+2*sl),('y',-5+1.5*sl),('x',-4+.8*sin(TAU*2*u-1)))
    p.tail([*SIT['te'][:6],SIT['te'][6]+3*sl],[v-(i/6)**2*3*(1-cos(TAU*u)) for i,v in enumerate([14,42,74,103,127,146,158])])
    # half-spread wings: wrist high, fingers hanging in a bat-like drape
    drape(p,1,2*u); p.both('wing_upper',('y',-1.2*b))
    p.both('ear1',('z',2*sin(TAU*2*u-1))); p.loc('CTRL-gaze',.10+.10*sin(TAU*u-.3),0,.06)
    p.bloc('brow',0,0,.012); bl=max(blink(f,34),blink(f,45,6)); p.p.update(smile=.7,cheek=.35,blink_L=bl,blink_R=bl); return p
def curious(f,n):
    p=Pose(); u=f/n; base_life(p,2*u,.8); K=lambda *v:kf(f,(0,0),*v,(n,0))
    t=K((10,-3),(20,19),(38,20),(50,-15),(64,-15)); y=K((10,-4),(20,16),(38,16),(50,-18),(64,-17)); fw=K((8,-.3),(20,1),(38,1),(50,.8),(64,.8))
    p.rot('neck1',('x',9*fw),('z',.2*y)); p.rot('neck2',('x',3*fw),('z',.2*y),('y',.15*t)); p.world('head',('z',y),('y',t),('x',-3*fw)); p.loc('COG',-.02*fw,-.035*max(0,fw),-.022*max(0,fw)); p.rot('COG',('x',3*fw))
    lf=max(0,K((14,0),(22,1),(36,1),(46,0),(64,0))); pl=ss((lf-.12)/.88); p.foot('forefoot.L',-.02*lf,.03*lf,.19*ss(lf/.8),34*pl,curl=-20*pl)
    e=K((8,4),(17,-18),(40,-16),(50,-14),(64,-12)); p.both('ear1',('z',e),('y',.5*e)); p.both('ear2',('z',e*.7)); br=max(0,K((8,0),(18,1),(64,.9))); sw=ss((f-42)/8)
    p.loc('brow.L',0,0,(.028-.014*sw)*br); p.loc('brow.R',0,0,(.012+.016*sw)*br)
    p.loc('CTRL-gaze',K((14,.35),(38,.35),(48,-.4),(64,-.35)),0,.10*br); b=max(blink(f,9),blink(f,43),blink(f,58,6)); p.p.update(blink_L=b,blink_R=b,smile=.25+.45*br,cheek=.35*br)
    tailwave(p,u,17); drape(p,1-.35*br,2*u,up=-4,fold=.15); return p
def wingfold(f,n):
    p=Pose(); base_life(p,2*f/n,.6); p.fold(min(1,max(0,kf(f,(0,0),(6,0),(30,1),(42,1),(66,0),(n,0))))); tailwave(p,f/n,8); p.p.update(smile=.25); return p
CLIPS=[('Idle',idle,96,3),('Walk',walk,32,1),('Run',run,16,1),('Jump',jump,56,1),('Fly',fly,24,1),('Sit',sit,96,3),('Curious',curious,72,2),('WingFold',wingfold,72,2)]

# --------------------------------------------------------------------------- writing
def curves(act,ob):
    if getattr(act,'is_action_layered',False):
        sl=act.slots[0] if act.slots else act.slots.new('OBJECT',ob.name)
        la=act.layers[0] if act.layers else act.layers.new('Layer'); st=la.strips[0] if la.strips else la.strips.new(type='KEYFRAME'); return st.channelbag(sl,ensure=True).fcurves,sl
    return act.fcurves,None
def write(rig,name,fn,n,step,allb):
    ob=rig.ob; old=bpy.data.actions.get(name)
    if old: bpy.data.actions.remove(old)
    act=bpy.data.actions.new(name); act.use_fake_user=True; fcs,slot=curves(act,ob); fr=sorted(set(list(range(0,n,step))+[n]))
    S=[(rig.solve(p),p) for p in (fn(0 if f==n else f,n) for f in fr)]; x=np.array(fr,float)+1
    def put(path,idx,val):
        val=np.asarray(val,float); flat=np.ptp(val)<1e-6; xs,vs=(x[[0,-1]],val[[0,-1]]) if flat else (x,val)
        fc=fcs.new(path,index=idx); fc.keyframe_points.add(len(xs)); fc.keyframe_points.foreach_set('co',np.stack([xs,vs],1).ravel())
        for k in fc.keyframe_points: k.interpolation='LINEAR' if step==1 else 'BEZIER'; k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
        if name!='Jump': fc.modifiers.new('CYCLES')
        fc.update()
    for b in allb:
        pb=ob.pose.bones[b]; q=np.array([s[0][b][0] for s in S]); P=f'pose.bones["{b}"].'
        for i in range(1,len(q)):
            if q[i]@q[i-1]<0: q[i]*=-1
        if pb.rotation_mode=='QUATERNION':
            for k in range(4): put(P+'rotation_quaternion',k,q[:,k])
        elif pb.rotation_mode!='AXIS_ANGLE':
            e=[Qt(v).to_euler(pb.rotation_mode) for v in q]
            for k in range(3): put(P+'rotation_euler',k,[v[k] for v in e])
        if not pb.bone.use_connect:
            l=np.array([s[0][b][1] for s in S])
            for k in range(3): put(P+'location',k,l[:,k])
    if 'CTRL-face' in ob.pose.bones:
        for c in FACE:
            if c in ob.pose.bones['CTRL-face']: put(f'pose.bones["CTRL-face"]["{c}"]',0,[s[1].p.get(c,0.) for s in S])
    for sd in 'LR':
        b='wing_upper.'+sd
        if b in ob.pose.bones and 'fold' in ob.pose.bones[b]: put(f'pose.bones["{b}"]["fold"]',0,[s[1].f.get(sd,0.) for s in S])
    act.use_frame_range=True; act.frame_start=1; act.frame_end=n+1; act.use_cyclic=name!='Jump'; return act,slot
def bones_used(rig):
    s=set()
    for _,fn,n,_ in CLIPS:
        p=fn(n//3,n); s|=set(p.q)|set(p.w)|set(p.l)
    return [b for b in rig.order if b in s]
def use(ob,name):
    """make one clip the active action (for previews / rendering)"""
    ad=ob.animation_data or ob.animation_data_create(); a=bpy.data.actions[name]; ad.action=a
    if hasattr(ad,'action_slot') and len(a.slots): ad.action_slot=a.slots[0]
    return a
def apply(ctx):
    ob=ctx.get('rig') or bpy.data.objects['RIG_dragon']; rig=Rig(ob); allb=bones_used(rig); S=bpy.context.scene; S.render.fps=FPS
    ad=ob.animation_data or ob.animation_data_create(); names=[c[0] for c in CLIPS]
    for t in [t for t in ad.nla_tracks if t.name in names]: ad.nla_tracks.remove(t)
    for name,fn,n,step in CLIPS:
        act,slot=write(rig,name,fn,n,step,allb); ad.action=None; t=ad.nla_tracks.new(); t.name=name; st=t.strips.new(name,1,act)
        if slot is not None and hasattr(st,'action_slot'): st.action_slot=slot
        t.mute=True
    if rig.miss: print('anim: bones missing from rig:',sorted(rig.miss))
    use(ob,'Idle'); S.frame_start,S.frame_end=1,97; S.frame_set(1); ctx['clips']={c[0]:c[2]+1 for c in CLIPS}
    print('anim: clips',ctx['clips'])
