"""Animation library for RIG_dragon. 24 fps, in place, loops close exactly.
Rotations are authored in armature space: D(bone) = D(parent) * Q(bone), so +X pitches the nose down,
+Z turns to the character's left, +Y tilts the crown to the left. See CONTRACT.md for bone names."""
import bpy, math, functools, numpy as np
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
def blink(f,*at): return max(float(np.interp(f-a,(0,1,2,3,4,5,6,8),(0,.55,1,1,.70,.38,.14,0))) for a in at)    # two frames to close, five to open
def fade(f,n,k=8): return 1-ss((f-n+k)/k)                       # brings leftover ringing to zero at the end of a one-shot clip

# secondary motion: damped springs, so parts lag, overshoot and settle the way a real mass does
def step_(t,hz,z):
    """0 -> 1 answer of a damped spring, t in seconds"""
    if t<=0: return 0.
    w=TAU*hz; k=math.sqrt(1-z*z); return 1-math.exp(-z*w*t)*(cos(w*k*t)+z/k*sin(w*k*t))
def beats(f,n,keys,hz=1.6,z=.7,loop=True,delay=0.):
    """move to each (frame, value) target in turn; a loop starts from its last target, a one-shot from 0"""
    v=prev=keys[-1][1] if loop else 0.
    for m in (range(3,-1,-1) if loop else (0,)):
        for a,x in keys: v+=(x-prev)*step_((f+m*n-a-delay)/FPS,hz,z); prev=x
    return v if loop else v*fade(f,n) if not keys[-1][1] else v
def glance(f,n,keys,hz=1.25,z=.68,loop=True,lead=3):
    """keys (frame, yaw, pitch, roll): the eyes jump first, the head follows `lead` frames later. -> head yaw, pitch, roll, gaze x, gaze z"""
    k=lambda i:[(a[0],a[i]) for a in keys]; eye=[beats(f,n,k(i),5.5,.92,loop) for i in (1,2)]; h=[beats(f,n,k(i),hz,z,loop,lead+(2 if i==3 else 0)) for i in (1,2,3)]
    g=[max(-.42,min(.42,1.5*math.tan(math.radians(e-x)))) for e,x in zip(eye,h)]; return *h,g[0],-.6*g[1]
def spring(x,hz,z,loop=True):
    """run a per-frame signal through a damped spring"""
    x=np.asarray(x,float); n=len(x); X=np.tile(x,5) if loop else x; y,v=X[0],0.; w=TAU*hz; dt=1/(FPS*8); out=[]
    for i in range(len(X)):
        out.append(y); b=X[min(i+1,len(X)-1)]
        for q in range(8): t=X[i]+(b-X[i])*(q+1)/8; v+=dt*(w*w*(t-y)-2*z*w*v); y+=dt*v
    return np.array(out[-n:])
def drag(x,hz,z,loop=True): return np.asarray(x,float)-spring(x,hz,z,loop)      # how far a sprung part trails behind its carrier
def chain(x,k,hz,z,gain=1.,loop=True):
    """k links, each chasing the one before it"""
    o=[]; x=np.asarray(x,float)
    for _ in range(k): x=spring(x,hz,z,loop)*gain; o.append(x)
    return o
def track(fn,n,loop=True): return np.array([fn(f) for f in range(n+(0 if loop else 1))])

class Pose:
    def __init__(s): s.q={};s.w={};s.l={};s.p={};s.f={};s.s={}
    def rot(s,b,*ops): s.q[b]=s.q.get(b,Qt())@R(*ops); return s
    def world(s,b,*ops): s.w[b]=R(*ops); return s               # orientation relative to rest, in armature space
    def loc(s,b,*v): s.l[b]=s.l.get(b,Ve())+Ve(v); return s
    def scale(s,b,v): s.s[b]=v; return s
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
            D[n]=Dp@q; r=s.rest[n]; out[n]=(r.inverted()@q@r, r.inverted()@p.l.get(n,Ve()), p.s.get(n,1.))
        return out

# --------------------------------------------------------------------------- shared body language
SCALED=('spine','chest',*(f'{b}.{s}' for b in('thigh','shin') for s in'LR'))      # the only bones that scale: breathing, and the haunch in Sit
def lung(ph): x=ph%1.; return .5-.5*cos(TAU*(.5*x/.42 if x<.42 else .5+.5*(x-.42)/.58))      # 0..1, quicker in than out
def breathe(p,ph,a=1.):
    """a breath swells the chest, reaches the belly a moment later, then lifts neck, wings and ears; ph counts whole breaths"""
    c,b,k,e=lung(ph),lung(ph-.11),lung(ph-.15),lung(ph-.24); bs=1+.026*a*b; p.scale('spine',bs); p.scale('chest',(1+.034*a*c)/bs)
    p.loc('COG',0,0,.004*a*c); p.rot('chest',('x',-1.6*a*(c-.5))); p.rot('spine',('x',.7*a*(b-.5))); p.rot('neck1',('x',1.4*a*(k-.5))); p.rot('neck3',('x',.9*a*(e-.5)))
    p.both('wing_upper',('y',-2.4*a*(k-.5))); p.both('ear1',('z',2.4*a*(e-.5)))
def brows(p,l=0.,r=0.,tilt=0.):
    """height of the left / right brow in cm; tilt > 0 = worried (inner ends up), < 0 = determined"""
    p.loc('brow.L',0,0,.01*l); p.loc('brow.R',0,0,.01*r); p.both('brow',('y',tilt))
def twitch(f,at,n=11): x=(f-at)/n; return 0. if x<=0 or x>=1 else sin(TAU*1.5*x)*(1-x)*min(1,4*x)*1.5            # quick flick with a small rebound
REST_EL=[-25,-23,-21,-16,-7,5,16]
def drape(p,k,ph=0.,up=-14,fold=.12,tip=0.,flare=0.):
    """relaxed half-spread wings: wrist high, fingers hanging side by side. k 0..1 blends from full spread; tip = extra droop towards the
    finger ends (lag). Avoids fold=.3-.7, where finger 1 swings overhead"""
    p.both('wing_upper',('y',up*k),('z',-10*k)); p.both('wing_fore',('y',4*k)); p.fold(fold*k)
    for i,row in enumerate(DRAPE):
        for j,v in enumerate(row): p.both(f'wing_finger{i+1}_{j+1}',('y',v*k+(tip*(.25+.35*j)*(1-.15*i)+(.6*sin(TAU*ph-.9-.5*j) if j else 0))))
DRAPE=[(20,10,4),(13,6,3),(6,2,0),(0,0,0)]
def tuck(p,v): p.fold(v); p.both('wing_upper',('z',-14*v),('y',-10*v))       # folded wings are held just clear of the thighs

# --------------------------------------------------------------------------- the clips: f(frame, length) -> Pose
IDLE_LOOK=[(9,13,-3,3),(43,-12,3,-5),(79,0,0,0)]
@functools.lru_cache(None)
def idle_sec(n):
    sway=track(lambda f:beats(f,n,[(13,1),(49,-1),(84,0)],.8,.85),n); drive=track(lambda f:11*sin(TAU*f/n)-7*sway[f],n); flick=track(lambda f:twitch(f,58,16)+.7*twitch(f,20,14),n)
    return dict(sway=sway,tail=chain(drive,7,1.5,.55,1.05),flick=flick,wing=drag(track(lambda f:14*beats(f,n,[(66,1),(72,0)],2.2,.6),n),1.8,.4))
def idle(f,n):
    p=Pose(); u=f/n; s=idle_sec(n); w=s['sway'][f]; breathe(p,2*u); y,x,r,gx,gz=glance(f,n,IDLE_LOOK)
    p.loc('COG',.017*w,0,-.010-.003*w*w); p.rot('COG',('y',.9*w)); p.rot('pelvis',('y',-1.5*w),('z',1.4*w)); p.rot('chest',('y',.9*w),('z',.12*y))      # weight goes onto one hip, shoulders answer
    p.rot('neck1',('z',.15*y)); p.rot('neck2',('z',.3*y),('x',.3*x)); p.rot('head',('z',.45*y),('y',r-.9*w),('x',.7*x)); p.loc('CTRL-gaze',gx,0,gz+.03)
    p.tail([e+1.6*sin(TAU*2*u-i*.5)+(5*s['flick'][f] if i>4 else 0) for i,e in enumerate(REST_EL)],[s['tail'][i][f]+(9*(i-3)/3*s['flick'][f] if i>3 else 0) for i in range(7)])
    b=blink(f,8,42,78,85); br=beats(f,n,[(11,1),(46,.2),(80,0)],3,.8); brows(p,.9*br-.4*b,.5*br-.4*b); p.p.update(blink_L=b,blink_R=b,smile=.30+.18*beats(f,n,[(50,1),(82,0)],1.5,.8),cheek=.12*br)
    e=6*beats(f,n,[(7,-1),(20,0),(41,-1),(56,0)],3.2,.45); p.both('ear1',('z',e)); p.both('ear2',('z',.8*e)); p.rot('ear1.L',('z',11*twitch(f,30))); p.rot('ear2.L',('z',9*twitch(f,32))); p.rot('ear1.R',('z',-9*twitch(f,66))); p.rot('ear2.R',('z',-8*twitch(f,68)))
    g=beats(f,n,[(66,1),(72,0)],2.2,.6); p.both('wing_upper',('y',-5*g)); drape(p,1,2*u,up=-4,fold=.15,tip=s['wing'][f]); return p
STRIDE=dict(Walk=(.30,.64),Run=(.32,.34))        # stance length, duty factor
def gait(p,name,u,feet,lift,flex,fore=0.,aft=0.,roll=26,hind=1.):
    """fore, aft = move the ground contact of the fore / hind feet back (+Y). In Run the two must stay about .22 apart: when all four feet
    gather under the body, closer steps push the front legs through the hind legs (10 cm deep with fore=.10, aft=0). hind = share of lift and flex for the hind feet"""
    L,d=STRIDE[name]
    for ft,off in feet.items():
        x=(u-off)%1.; o=fore if ft.startswith('fore') else aft
        if x<d:                                                    # planted: constant velocity backwards (+Y)
            p.foot(ft,0,o-L/2+L*x/d,0,roll*ss((x/d-.72)/.28))
        else:
            k=(x-d)/(1-d); v=L/d*(1-d)                             # hermite swing: leaves and lands at ground speed
            h00,h10,h01,h11=2*k**3-3*k*k+1,k**3-2*k*k+k,-2*k**3+3*k*k,k**3-k*k
            y=h00*L/2+h10*v-h01*L/2+h11*v; sh=1 if ft.startswith('fore') else hind; z=lift*sh*sin(pi*k)*(1-.25*k)
            pit=roll*(1-ss(k/.45))+flex*sh*sin(pi*k)**2; p.foot(ft,0,o+y,z,pit,curl=-1.06*pit*(1-ss(k/.45))-14*sin(pi*k))
def walk_z(u): return -.030+.010*cos(2*TAU*(u-.10))
@functools.lru_cache(None)
def walk_sec(n):
    z=track(lambda f:walk_z(f/n),n); hip=track(lambda f:6*cos(TAU*f/n),n)
    return dict(ear=drag(z,3.4,.28)*420,ear2=drag(z,2.6,.28)*420,wing=drag(z,2.4,.35)*170,tip=drag(z,2.,.3)*330,tz=chain(-drag(z,2.2,.4)*330,7,3.4,.5),tail=chain(-1.5*hip,7,1.9,.5,1.04))
def walk(f,n):
    p=Pose(); u=f/n; a=TAU*u; q=walk_sec(n); gait(p,'Walk',u,{'hindfoot.L':0,'forefoot.L':.25,'hindfoot.R':.5,'forefoot.R':.75},.085,24)
    # hips lean over the planted hind foot and swing with it, shoulders do the same a quarter step later, the head cancels both
    s=sin(a); p.loc('COG',.016*sin(a-.44),0,walk_z(u)); p.rot('pelvis',('z',6*cos(a)),('y',-3.6*sin(a-.1))); p.rot('spine',('z',-3.5*cos(a-.75)),('x',.8*sin(2*a)))
    p.rot('chest',('z',-4.6*cos(a-1.57)),('y',3.4*sin(a-1.57)),('x',-1.*sin(2*a-.5)))
    p.rot('neck1',('x',2.2*sin(2*a-.2)),('z',1.2*sin(a-1.))); p.rot('neck2',('x',-.6*sin(2*a-.6))); p.rot('neck3',('x',1.9*sin(2*a-1.1)))
    p.world('head',('z',3.*sin(a-.3)),('y',-2.6*sin(a-.9)),('x',-1.5+2.2*sin(2*a-1.5)))
    e=q['ear'][f]; e2=q['ear2'][f]; p.both('ear1',('y',e),('z',3+2*sin(2*a-1.2))); p.both('ear2',('y',.9*e2),('z',3*sin(2*a-2.2)))
    p.tail([v+q['tz'][i][f]*min(1,.2+.3*i) for i,v in enumerate([-18,-16,-14,-8,0,9,18])],[q['tail'][i][f]*(.2,.45,.75,.95,1.1,1.2,1.3)[i] for i in range(7)])
    tuck(p,.8); p.both('wing_upper',('y',q['wing'][f]),('z',-5)); [p.both(f'wing_finger{i+1}_{j}',('y',.3*q['tip'][f])) for i in range(4) for j in (2,3)]
    b=blink(f,19); brows(p,.5+.2*s-.3*b,.5-.2*s-.3*b); p.p.update(smile=.55,cheek=.18,blink_L=b,blink_R=b); p.loc('CTRL-gaze',.10*sin(a-.1),0,.04); return p
def run_z(u): return -.012+.020*cos(TAU*(u-.97))+.012*cos(2*TAU*(u-.97))      # not lower: the hind legs push off near u=.35, and a low body squeezes the knee onto the paw
@functools.lru_cache(None)
def run_sec(n):
    z=track(lambda f:run_z(f/n),n); flex=track(lambda f:cos(TAU*(f/n-.95)),n)
    return dict(ear=drag(z,3.2,.3)*190,ear2=drag(z,2.4,.3)*230,wing=drag(z,2.6,.35)*110,tip=drag(z,2.,.3)*170,tz=chain(11*flex-drag(z,2.4,.4)*60,7,3.2,.5,1.04),ty=chain(track(lambda f:5*sin(TAU*f/n),n),7,3.,.5,1.03))
def run(f,n):
    p=Pose(); u=f/n; a=TAU*u; q=run_sec(n); gait(p,'Run',u,{'hindfoot.L':.0,'hindfoot.R':.10,'forefoot.L':.46,'forefoot.R':.56},.15,34,fore=-.045,aft=.24,hind=.6)
    c=cos(TAU*(u-.18)); h=cos(TAU*(u-.95)); p.loc('COG',0,-.015*sin(a),run_z(u)); p.rot('COG',('x',3.5-3.5*cos(TAU*(u-.27))))
    p.rot('pelvis',('x',-5*h)); p.rot('spine',('x',2.8*h)); p.rot('chest',('x',2*h))
    p.rot('neck1',('x',6+4*c)); p.rot('neck2',('x',4-1.5*c)); p.world('head',('x',1+3.4*sin(a-.7)),('y',2.2*sin(a-.4)),('z',-1.6*sin(a-.9)))
    p.both('ear1',('z',17+3*sin(a-1.)),('y',q['ear'][f])); p.both('ear2',('z',10+4*sin(a-2.)),('y',q['ear2'][f]))
    p.tail([v+q['tz'][i][f] for i,v in enumerate([-8,-4,0,4,8,12,16])],[q['ty'][i][f] for i in range(7)])
    tuck(p,.85); p.both('wing_upper',('y',q['wing'][f])); [p.both(f'wing_finger{i+1}_{j}',('y',.35*q['tip'][f])) for i in range(4) for j in (2,3)]
    brows(p,.9+.3*sin(a),.9+.3*sin(a)); p.loc('CTRL-gaze',0,0,.05); p.p.update(smile=.9,cheek=.5+.08*sin(a-.6),jaw_open=.28+.10*sin(a-.9)); return p
def flight_wings(p,up,tw=55,sweep=0,lag=0.,curl=0.):
    """up = elevation of the arm in degrees (+ up); tw lays the membrane out behind the arm; sweep > 0 swings the arm back towards the tail;
    lag > 0 = tips hang below the arm; curl gathers the fingers"""
    p.both('wing_upper',('z',sweep),('y',-up),('x',tw)); p.both('wing_fore',('y',lag+.6*curl))
    for i in range(4): p.both(f'wing_finger{i+1}_1',('y',curl*(.8-.25*i))); p.both(f'wing_finger{i+1}_2',('y',.6*lag+.3*curl)); p.both(f'wing_finger{i+1}_3',('y',.8*lag))
def flap(u): return TAU*(.5*u/.42 if u<.42 else .5+.5*(u-.42)/.58)      # wing phase: 0 top, pi bottom; ten frames down, fourteen up
def fly_z(u): return .70-.060*cos(TAU*u-.95)
@functools.lru_cache(None)
def fly_sec(n):
    z=track(lambda f:fly_z(f/n),n); el=track(lambda f:cos(flap(f/n)),n); fz=spring(z,3.,.35)
    return dict(lag=-drag(el,2.6,.55)*26,ear=drag(z,2.6,.3)*110,ear2=drag(z,2.,.3)*130,fore=spring(z,3.2,.4),hind=fz,tz=chain(-drag(z,1.8,.4)*150,7,2.4,.5,1.08),ty=chain(track(lambda f:4*sin(TAU*f/n),n),7,2.4,.5,1.05))
def fly(f,n):
    p=Pose(); u=f/n; a=TAU*u; w=flap(u); q=fly_sec(n); up=sin(w)<0; rec=sin(w)**2 if up else 0.; pw=sin(w) if not up else 0.       # rec: half-closed, light recovery; pw: full-span power stroke
    flight_wings(p,4+35.5*cos(w),58+9*pw-6*rec,sweep=22+6*rec,lag=q['lag'][f]+5*rec,curl=15*rec)
    z=fly_z(u); p.loc('COG',0,-.016*sin(a-.6),z); p.rot('COG',('x',-14-3.5*sin(a-.5)))
    p.rot('spine',('x',1.8*sin(a-.6))); p.rot('neck1',('x',9+2.5*sin(a-.9))); p.rot('neck2',('x',4+2*sin(a-1.3))); p.world('head',('x',.5+2.2*sin(a-1.9)),('y',1.2*sin(a-.4)))
    for sd,k in(('L',0),('R',.7)):
        sg=1 if sd=='L' else -1; F=q['fore'][f]; Hd=q['hind'][f]
        p.foot('forefoot.'+sd,-.03*sg,-.005+.018*sin(a-k),F+.215+.010*sin(a-1-k),62+4*sin(a-1.6-k),curl=14+6*sin(a-2.-k)); p.foot('hindfoot.'+sd,.0*sg,.38+.02*sin(a-k-.6),Hd-.14+.014*sin(a-1.4-k),62+4*sin(a-2.-k),curl=12+6*sin(a-2.4-k))
    p.tail([v+q['tz'][i][f] for i,v in enumerate([-22,-20,-14,-6,2,10,18])],[q['ty'][i][f] for i in range(7)])
    p.both('ear1',('z',9+4*sin(a-1.2)),('y',q['ear'][f])); p.both('ear2',('z',7+6*sin(a-2.)),('y',q['ear2'][f])); p.fold(0)
    brows(p,.8+.5*pw,.8+.5*pw); p.loc('CTRL-gaze',0,0,.05); p.p.update(smile=.85,cheek=.35+.2*pw,jaw_open=.16+.12*pw); return p
JSWEEP=22
def jump_z(f,n): return .04+.58*(1-((f-24)/8)**2) if 16<=f<=32 else kf(f,(0,0),(3,.008),(10,-.155),(13,-.158),(16,.04),(32,.04),(36,-.15),(42,.008),(47,-.004),(51,0),(n,0))
def jump_el(f,n): return kf(f,(0,0),(9,14),(15,42),(21,-28),(26,18),(31,32),(38,-6),(44,2),(50,0),(n,0))
def jump_wiggle(f): return sin(TAU*(f-6)/5.)*ss((f-6)/2)*(1-ss((f-12)/3)) if 6<f<15 else 0.                             # cat-like bottom wiggle before the leap
@functools.lru_cache(None)
def jump_sec(n):
    L=False; z=track(lambda f:jump_z(f,n),n,L); el=track(lambda f:jump_el(f,n),n,L); w=np.array([fade(f,n) for f in range(n+1)])
    return dict(lag=-drag(el,3.,.5,L)*.34*w,ear=drag(z,2.6,.32,L)*70*w,ear2=drag(z,2.,.32,L)*80*w,tz=[np.maximum(c*w,-2-70*np.maximum(z,0)) for c in chain(-drag(z,2.,.45,L)*80,7,3.2,.6,1.04,L)],ty=[c*w for c in chain(track(lambda f:-9*jump_wiggle(f),n,L),7,3.4,.4,1.08,L)])
def jump(f,n):
    p=Pose(); q=jump_sec(n); z=jump_z(f,n); K=lambda *v:kf(f,(0,0),*v,(n,0)); wg=jump_wiggle(f)
    p.loc('COG',.010*wg,K((9,.05),(13,.05),(16,-.04),(24,0),(32,-.02),(37,.02),(50,0)),z); p.rot('COG',('x',K((9,5),(12,5.5),(16,-20),(24,-4),(31,9),(36,4),(44,-.8),(50,0)))); p.rot('pelvis',('z',3.5*wg),('y',-2*wg))
    air=max(0,min(1,K((15,0),(18,.45),(24,1),(29,.4),(32,0))))
    for ft in('forefoot.L','forefoot.R','hindfoot.L','hindfoot.R'):
        fo=ft.startswith('fore'); t0=13.5 if fo else 16; t1=32 if fo else 33
        h=0 if f<=t0 or f>=t1 else max(0,kf(f,(t0,0),(24,.74 if fo else .60),(t1,0)))
        rl=kf(f,(0,0),(10,0),(t0,30),(20,50),(27,20),(t1,0),(n,0)); p.foot(ft,0,(-.05 if fo else .10)*air,h,rl,curl=-1.06*rl*(1-ss(h/.30))+14*air*ss(h/.30))
    # neck folds into the crouch, stretches at take-off, folds again on landing; the head keeps its eyes on the target
    p.rot('spine',('x',K((9,-5),(16,4),(24,3),(36,-4),(46,.5)))); p.rot('neck1',('x',K((9,10),(13,11),(17,-7),(24,3),(31,2),(36,11),(43,-2),(49,0)))); p.rot('neck2',('x',K((10,3),(17,-4),(25,1),(36,4),(43,-1),(49,0))))
    p.world('head',('x',K((3,2),(9,-7),(13,-8),(17,-13),(24,0),(30,8),(37,9),(44,-4),(50,0))),('y',K((40,0),(46,5),(51,1))),('z',-.5*5*wg))
    k=K((9,0),(16,1),(29,1),(40,0)); flight_wings(p,jump_el(f,n),52*k,sweep=JSWEEP*k,lag=q['lag'][f])
    drape(p,kf(f,(0,1),(6,.95),(15,0),(33,0),(46,1),(n,1)),0,up=-4,fold=.15); hold=K((9,12),(17,8),(24,0),(31,4),(43,0))
    p.tail([v+hold+q['tz'][i][f] for i,v in enumerate(REST_EL)],[q['ty'][i][f] for i in range(7)])
    er=K((4,-6),(9,14),(13,14),(18,20),(25,-8),(33,-12),(42,6),(48,-3)); p.both('ear1',('z',er),('y',q['ear'][f])); p.both('ear2',('z',er*.8),('y',q['ear2'][f]))
    b=blink(f,3)*.9; b=max(b,float(np.interp(f,(31,33,35,37,41),(0,.7,.95,.8,0)))); sm=kf(f,(0,.30),(9,.35),(18,.95),(34,.8),(42,1),(n,.30)); bw=K((5,.8),(11,-.7),(18,1.6),(28,1.4),(35,-.6),(43,1.2),(51,.2)); brows(p,bw,bw,K((11,-5),(17,0)))
    p.p.update(smile=sm,cheek=max(0,.8*(sm-.35)),jaw_open=K((12,.03),(19,.45),(29,.30),(34,.08),(37,.14),(43,.10),(49,0)),blink_L=b,blink_R=b); p.loc('CTRL-gaze',0,0,K((5,.12),(13,.16),(22,.05),(30,-.12),(38,0))); return p
SIT=dict(z=-.109,cog=-32.4,pel=-8.8,fy=.08,clav=22,che=4,hf=(.123,-.256,20),knee=(.339,-.1,.145),haunch=1.31,te=(-5,-13.5,-9.5,-3,1,18,48))   # tuned numerically: fore feet reach, tail rests on the floor
@functools.lru_cache(None)
def sit_sec(n): return dict(tip=drag(track(lambda f:10*lung(2*f/n-.15),n),1.2,.4),wag=chain(track(lambda f:beats(f,n,[(22,1),(34,-.6),(44,.5),(54,0)],1.6,.6),n),3,3.,.45,1.1))
def sit(f=0,n=96):
    p=Pose(); u=f/n; q=sit_sec(n); c,b,k,e=lung(2*u),lung(2*u-.11),lung(2*u-.15),lung(2*u-.24); sl=sin(TAU*u)      # no swelling here: the folded elbows are at their limit
    p.loc('COG',0,.02,SIT['z']); p.rot('COG',('x',SIT['cog'])); p.rot('pelvis',('x',SIT['pel'])); p.rot('spine',('x',-2+.3*(b-.5))); p.rot('chest',('x',SIT['che']-.8*(c-.5))); p.both('foreleg_clav',('x',SIT['clav']))
    # hind feet beside the belly, fore feet between them and planted under the chest
    for sd,s in(('L',1),('R',-1)):
        (x,y,t),(kx,ky,kz),h=SIT['hf'],SIT['knee'],SIT['haunch']; p.foot('hindfoot.'+sd,x*s,y,0); p.rot('CTRL-hindfoot.'+sd,('z',t*s)); p.loc('CTRL-hindpole.'+sd,kx*s,ky,kz); p.foot('forefoot.'+sd,-.085*s,SIT['fy'],0)
        p.scale('thigh.'+sd,h); p.scale('shin.'+sd,1/h)      # the folded thigh swells into the round haunch of the drawing
    # the look over the right shoulder is shared out along the neck; halfway round the eyes slide to the viewer and the head tips after them
    y,x,r,gx,gz=glance(f,n,[(30,7,1,6),(74,0,0,0)],1.1,.75)
    p.world('neck1',('z',-9),('x',-8-1.2*(k-.5))); p.world('neck2',('z',-20+.1*y),('x',-5)); p.world('neck3',('z',-32+.35*y),('x',-2+.8*(e-.5)))
    p.world('head',('z',-46+y+1.2*sl),('y',-5+r),('x',-4+x+1.4*(e-.5)))
    p.tail([*SIT['te'][:6],SIT['te'][6]+3*sl+6*q['wag'][2][f]],[v-(i/6)**2*3*(1-cos(TAU*u))+(q['wag'][i-4][f]*(4,8,14)[i-4] if i>3 else 0) for i,v in enumerate([14,42,74,103,127,146,158])])
    # half-spread wings: wrist high, fingers hanging in a bat-like drape
    drape(p,1,2*u,tip=q['tip'][f]); p.both('wing_upper',('y',-2.*(k-.5)))
    w=beats(f,n,[(27,-1),(42,0)],3,.5); p.both('ear1',('z',2.4*(e-.5)+5*w)); p.both('ear2',('z',2*(lung(2*u-.32)-.5)+4*w)); p.rot('ear1.R',('z',-9*twitch(f,58))); p.rot('ear2.R',('z',-8*twitch(f,60)))
    p.loc('CTRL-gaze',.10+.04*sl+gx,0,.06+gz); m=beats(f,n,[(34,1),(72,0)],1.8,.7); bl=blink(f,28,72,79); brows(p,1.4+.7*m-.4*bl,.9-.5*m-.4*bl); p.p.update(smile=.72+.2*m,cheek=.35+.2*m,blink_L=bl,blink_R=bl); return p
# notices something low on its left - leans in, paw up, two sniffs - tips its head - then slides its eyes to the viewer with a grin
CUR_LOOK=[(5,20,3,0),(12,20,9,12),(33,14,2,-14),(43,-17,-3,-14),(62,0,0,0)]
@functools.lru_cache(None)
def curious_sec(n):
    L=False; w=np.array([fade(f,n) for f in range(n+1)]); y=track(lambda f:beats(f,n,[(8,-9),(26,6),(38,10),(48,-9),(56,9),(63,0)],1.8,.65,L),n,L); lean=track(lambda f:beats(f,n,[(12,1),(42,.35),(60,0)],1.5,.7,L),n,L)
    return dict(tail=[c*w for c in chain(y,7,2.4,.5,1.1,L)],lean=lean,tip=drag(lean,1.6,.35,L)*26*w)
def curious(f,n):
    p=Pose(); q=curious_sec(n); breathe(p,2*f/n,.8); B=lambda ks,hz=2.,z=.65:beats(f,n,ks,hz,z,False); fw=q['lean'][f]; y,x,r,gx,gz=glance(f,n,CUR_LOOK,1.45,.66,False)
    sn=sum(kf(f,(a,0),(a+2,1),(a+5,0)) for a in (21,27)); fz=B([(5,1),(10,0)],4,.8)                               # sniffs; and a tiny start when it notices
    p.loc('COG',-.02*fw,-.036*fw+.006*fz,-.022*max(0,fw)+.004*fz); p.rot('COG',('x',3*fw)); p.rot('pelvis',('z',2.5*fw),('y',1.5*fw)); p.rot('chest',('z',.14*y))
    p.rot('neck1',('x',9*fw-3*fz),('z',.18*y)); p.rot('neck2',('x',3.5*fw+1.6*sn),('z',.22*y),('y',.15*r)); p.world('head',('z',y),('y',r),('x',x-3*fw-3*sn-3*fz)); p.loc('CTRL-gaze',gx,0,gz+.05*fw)
    lf=max(0,kf(f,(0,0),(13,0),(21,1),(37,1),(46,0),(n,0))); pl=ss((lf-.12)/.88); p.foot('forefoot.L',-.02*lf,-.06*lf,.11*ss(lf/.8),30*pl,curl=-18*pl-5*pl*sin(TAU*f/9))
    e=B([(5,-22),(34,-13),(43,-20),(60,0)],3.4,.42); e2=B([(6,-20),(35,-9),(44,-18),(61,0)],2.6,.36); wig=twitch(f,50,12); p.both('ear1',('z',e),('y',.5*e)); p.both('ear2',('z',.7*e2),('y',.25*e2)); p.rot('ear1.R',('z',-9*wig)); p.rot('ear2.R',('z',-8*wig))
    br=B([(5,1.),(60,0)],4,.6); hm=B([(33,1),(60,0)],3,.7); sly=B([(44,1),(59,0)],2.6,.75); b=blink(f,2,42,61); hl=max(b,.16*sly); brows(p,2.2*br-1.7*hm+1.5*sly*0-.4*b,1.4*br+.9*hm-.4*b)
    p.p.update(blink_L=min(1,hl+.05*sly),blink_R=hl,smile=.30+.10*br+.65*sly-.15*hm*(1-sly),cheek=.15*br+.45*sly,jaw_open=.07*sn+.10*br*(1-ss((f-12)/6)))
    p.tail([v+2*fw*(i>3) for i,v in enumerate(REST_EL)],[q['tail'][i][f] for i in range(7)]); drape(p,1-.35*max(0,min(1,.9*fw)),2*f/n,up=-4,fold=.15,tip=q['tip'][f]); return p
@functools.lru_cache(None)
def wingfold_sec(n):
    L=False; w=np.array([fade(f,n) for f in range(n+1)]); v=track(lambda f:wing_v(f,n),n,L); return dict(tip=drag(v,2.4,.35,L)*30*w,tail=[c*w for c in chain(track(lambda f:beats(f,n,[(6,7),(30,-8),(46,6),(62,0)],1.4,.6,L),n,L),7,2.4,.5,1.08,L)])
def wing_v(f,n): return min(1,max(0,kf(f,(0,0),(8,0),(27,1),(43,1),(62,0),(n,0))))
def wingfold(f,n):
    """a lift first, then both wings close with the tips trailing; it checks one over its shoulder, shrugs them home and opens again with a stretch"""
    p=Pose(); q=wingfold_sec(n); breathe(p,2*f/n,.6); v=wing_v(f,n); K=lambda *k:kf(f,(0,0),*k,(n,0)); tuck(p,v); y,x,r,gx,gz=glance(f,n,[(10,-24,2,-5),(37,0,0,0)],1.3,.7,False)
    p.both('wing_upper',('y',K((6,-7),(14,0),(30,2),(34,-4),(39,0),(46,-3),(60,-8),(67,1.5)))); [p.both(f'wing_finger{i+1}_{j}',('y',(.3+.25*(j-2))*q['tip'][f])) for i in range(4) for j in (2,3)]
    p.rot('chest',('x',K((6,-2),(18,1),(34,-1.2),(44,1),(58,-3))),('z',.08*y)); p.loc('COG',0,0,K((6,.004),(20,-.008),(34,.002),(44,-.008),(58,.004)))
    p.rot('neck1',('z',.2*y),('x',K((6,-2),(20,2),(44,2),(58,-4)))); p.rot('neck2',('z',.3*y)); p.world('head',('z',y),('y',r),('x',x+K((6,-2),(20,2),(34,-2),(44,2),(58,-5)))); p.loc('CTRL-gaze',gx,0,gz)
    e=K((8,-8),(20,2),(34,-6),(46,4),(58,8),(66,-2)); p.both('ear1',('z',e)); p.both('ear2',('z',.7*e)); p.tail(REST_EL,[q['tail'][i][f] for i in range(7)])
    b=blink(f,9,36,57); sm=K((28,0),(38,1),(60,.6)); br=K((12,1),(30,.6),(40,1.1),(60,.8)); brows(p,.8*br-.4*b,1.1*br-.4*b); p.p.update(smile=.30+.35*sm,cheek=.3*sm,blink_L=b,blink_R=b); return p
CLIPS=[('Idle',idle,96,2),('Walk',walk,32,1),('Run',run,16,1),('Jump',jump,56,1),('Fly',fly,24,1),('Sit',sit,96,3),('Curious',curious,72,1),('WingFold',wingfold,72,2)]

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
    S=[(rig.solve(p),p) for p in (fn(0 if f==n else f,n) for f in fr)]; x=np.array(fr,float)+1; every=[S[0][1],*(fn(f,n) for f in range(1,n)),S[-1][1]]; xf=np.arange(n+1)+1.
    def put(path,idx,val,x=x):
        val=np.asarray(val,float); flat=np.ptp(val)<1e-6; xs,vs=(x[[0,-1]],val[[0,-1]]) if flat else (x,val)
        fc=fcs.new(path,index=idx); fc.keyframe_points.add(len(xs)); fc.keyframe_points.foreach_set('co',np.stack([xs,vs],1).ravel())
        for k in fc.keyframe_points: k.interpolation='LINEAR' if step==1 or x is xf else 'BEZIER'; k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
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
        if b in SCALED:
            for k in range(3): put(P+'scale',k,[s[0][b][2] for s in S])
    if 'CTRL-face' in ob.pose.bones:
        for c in FACE:
            if c in ob.pose.bones['CTRL-face']: put(f'pose.bones["CTRL-face"]["{c}"]',0,[p.p.get(c,0.) for p in every],xf)       # the face is keyed on every frame: a blink closes in two
    for sd in 'LR':
        b='wing_upper.'+sd
        if b in ob.pose.bones and 'fold' in ob.pose.bones[b]: put(f'pose.bones["{b}"]["fold"]',0,[s[1].f.get(sd,0.) for s in S])
    act.use_frame_range=True; act.frame_start=1; act.frame_end=n+1; act.use_cyclic=name!='Jump'; return act,slot
def bones_used(rig):
    s=set()
    for _,fn,n,_ in CLIPS:
        for f in (0,n//3,2*n//3): p=fn(f,n); s|=set(p.q)|set(p.w)|set(p.l)|set(p.s)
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
