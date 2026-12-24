"""Implicit-surface sculpt of the dragon body. Faces -Y, Z up, +X = character left."""
import os; [os.environ.setdefault(k,'1') for k in('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS')]
import numpy as np, sys, multiprocessing as mp
from scipy.ndimage import gaussian_filter, map_coordinates
from skimage.measure import marching_cubes
A=lambda *v: np.array(v,np.float32)
def smin(a,b,k):
    h=np.clip(k-np.abs(a-b),0,None)/k; return np.minimum(a,b)-h*h*k*.25
def smax(a,b,k): return -smin(-a,-b,k)
def rotm(rx=0,ry=0,rz=0):
    rx,ry,rz=np.radians([rx,ry,rz]); c,s=np.cos,np.sin
    X=np.array([[1,0,0],[0,c(rx),-s(rx)],[0,s(rx),c(rx)]]);Y=np.array([[c(ry),0,s(ry)],[0,1,0],[-s(ry),0,c(ry)]]);Z=np.array([[c(rz),-s(rz),0],[s(rz),c(rz),0],[0,0,1]])
    return (Z@Y@X).astype(np.float32)
def ell(p,c,r,R=None):
    q=p-A(*c)
    if R is not None: q=q@R
    r=A(*r); k0=np.linalg.norm(q/r,axis=-1); k1=np.linalg.norm(q/(r*r),axis=-1)
    return k0*(k0-1)/np.maximum(k1,1e-6)
def cap(p,a,b,ra,rb):
    a,b=A(*a),A(*b); ba=b-a; t=np.clip(((p-a)@ba)/(ba@ba),0,1)
    return np.linalg.norm(p-a-t[...,None]*ba,axis=-1)-(ra+(rb-ra)*t)
def chain(p,pts,k=.05):
    d=None
    for (a,ra),(b,rb) in zip(pts[:-1],pts[1:]):
        c=cap(p,a,b,ra,rb); d=c if d is None else smin(d,c,k)
    return d
def catmull(P,n):
    P=np.array(P,float); Q=np.vstack([2*P[0]-P[1],P,2*P[-1]-P[-2]]); out=[]
    for i in range(len(P)-1):
        a,b,c,d=Q[i:i+4]
        for t in np.linspace(0,1,n,endpoint=False):
            out.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return np.array(out+[P[-1]])
ss=lambda x:(lambda t:t*t*(3-2*t))(np.clip(x,0,1))

# ---- shared landmarks (used by rig + accessories as well)
H=np.array([0,-.62,1.70])                       # head centre
EYE=H+np.array([.196,-.232,.085]); ER=.160      # left eye centre / radius
EYED=np.array([.36,-1,.03]); EYED=EYED/np.linalg.norm(EYED)
TAIL=[(0,.52,.60,.24),(0,.80,.50,.185),(0,1.08,.375,.145),(0,1.36,.27,.112),(0,1.64,.21,.084),(0,1.92,.205,.058),(0,2.16,.25,.030)]
NECK=[(0,-.24,.86,.27),(0,-.39,1.04,.205),(0,-.46,1.22,.170),(0,-.50,1.40,.165),(0,-.53,1.55,.18)]
FL=dict(shoulder=(.245,-.27,.74),elbow=(.315,-.20,.45),wrist=(.315,-.30,.17),paw=(.315,-.37,.075))
HL=dict(hip=(.225,.42,.58),knee=(.335,.24,.34),hock=(.335,.47,.17),paw=(.335,.33,.07))
def toes(px,py,s=1):   # base, knuckle, tip for 4 toes
    o=[]
    for dx,ang,L in((-.104,-14,.90),(-.0355,-4.5,1.),(.0355,4.5,1.),(.104,14,.90)):
        a=np.radians(ang); d=np.array([np.sin(a),-np.cos(a),0])
        b=np.array([px+dx*s,py-.03*s,.075*s]); o.append((b,b+d*.075*L*s+[0,0,.012*s],b+d*.145*L*s+[0,0,-.030*s]))
    return o
FT=toes(FL['paw'][0],FL['paw'][1]); HT=toes(HL['paw'][0],HL['paw'][1],1.08)

def toe_set(p,T,s):
    """four separate toes: raised knuckle, rounded end, pad on the floor; soft creases in between"""
    d=None
    for b,k,tp in T:
        t=smin(cap(p,b,k,.033*s,.0405*s),cap(p,k,tp,.0405*s,.0355*s),.008); t=smin(t,cap(p,(k[0],k[1],.036*s),(tp[0],tp[1],.034*s),.030*s,.0345*s),.016); d=t if d is None else smin(d,t,.011)
    for a,b in zip(T,T[1:]):      # thick round web between neighbours, so no toe crease ends in a paper-thin edge
        g=lambda q,r:((q[0]+r[0])/2,(q[1]+r[1])/2,.036*s); d=smin(d,cap(p,g(a[0],b[0]),g(a[1]*.4+a[2]*.6,b[1]*.4+b[2]*.6),.023*s,.018*s),.015)
    return d
def mouth_z(q):   # q relative to H ; height of smile line
    t=np.clip((q[...,1]+.62)/.48,0,1); return -.212+.185*t**2.8-.012*np.exp(-(q[...,0]/.05)**2)

def head(p):
    q=p-H.astype(np.float32); z=lambda *a,**k: ell(q,*a,**k)
    d=z((0,.03,.075),(.420,.37,.36))
    d=smin(d,z((0,-.03,-.10),(.405,.335,.235)),.10)                    # wide cheeks
    d=smin(d,ell(q,(.290,-.17,-.105),(.125,.15,.115)),.09)            # smile apple
    muzz=z((0,-.33,-.120),(.295,.30,.165)); muzz=smin(muzz,z((0,-.54,-.075),(.225,.140,.120)),.08)
    d=smin(d,muzz,.10)
    d=smin(d,z((0,-.27,-.240),(.285,.33,.105)),.05)                   # lower jaw
    d=smin(d,ell(q,(.105,-.615,-.020),(.065,.060,.050)),.045)          # nostril mounds
    br=cap(q,(.10,-.285,.255),(.27,-.215,.262),.034,.018); d=smin(d,br,.14)   # brow ridge
    d0=d
    e=q-(EYE-H).astype(np.float32); re=np.linalg.norm(e,axis=-1)
    d=smin(d,re-(ER+.040),.07)                                       # lid ring
    R=rotm(0,0,np.degrees(np.arctan2(EYED[0],-EYED[1])))
    op=ell(e,EYED*.20,(.120,.20,.138),R)
    d=smax(d,-op,.022); d=smax(d,-(re-(ER+.010)),.008)
    d=smax(d,-ell(q,(.112,-.680,-.012),(.024,.045,.018),rotm(0,-22,18)),.014)
    # mouth: thin lip gap opening into a cavity
    zm=mouth_z(q); f=.75+.25*ss((-.13-q[...,1])/.05); 
    slit=np.abs(q[...,2]-zm)-.0085*f
    slit=np.maximum(slit,q[...,1]+.14); slit=np.maximum(slit,-d0-(.045+.30*ss((-.27-q[...,1])/.15)))   # shallow near the corner: stay clear of the eye socket
    cav=ell(q-np.stack([0*zm,0*zm,zm],-1),(0,-.32,0),(.205,.23,.045)); cav=np.maximum(cav,(ER+.045)-re)
    lip=np.exp(-(( np.abs(q[...,2]-zm)-.028)/.020)**2)*ss((-.10-q[...,1])/.12)*.006
    d=d-lip
    return smax(d,-smin(slit,cav,.02),.012)

def field(p):
    p=p.copy(); p[...,0]=np.abs(p[...,0])
    d=ell(p,(0,.33,.62),(.305,.32,.285))
    d=smin(d,ell(p,(0,.02,.63),(.285,.38,.275)),.12)
    d=smin(d,ell(p,(0,-.25,.755),(.290,.275,.31)),.14)
    n=catmull(NECK,4); d=smin(d,chain(p,[(x[:3],x[3]) for x in n],.02),.12)
    t=catmull(TAIL,4); d=smin(d,chain(p,[(x[:3],x[3]) for x in t],.02),.12)
    # fore leg
    s,e,w,pw=[FL[k] for k in('shoulder','elbow','wrist','paw')]
    l=smin(ell(p,s,(.145,.165,.205),rotm(-8,-14,0)),cap(p,s,e,.135,.108),.08); l=smin(l,cap(p,e,w,.112,.088),.06)
    l=smin(l,ell(p,pw+A(0,.040,0),(.120,.095,.078)),.06)
    d=smin(d,smin(l,toe_set(p,FT,1),.020),.075)
    # hind leg
    h,kn,hk,pw=[HL[k] for k in('hip','knee','hock','paw')]
    l=smin(ell(p,(h[0]+.035,h[1]-.02,h[2]-.03),(.165,.245,.265),rotm(28,-8,0)),cap(p,h,kn,.17,.120),.09)
    l=smin(l,cap(p,kn,hk,.118,.080),.07); l=smin(l,cap(p,hk,pw,.082,.080),.05); l=smin(l,ell(p,pw+A(0,.045,0),(.124,.105,.075)),.05)
    d=smin(d,smin(l,toe_set(p,HT,1.08),.020),.075)
    d=smax(d,-p[...,2],.016)      # flat soles on the floor
    # wing-root muscle
    d=smin(d,cap(p,(.10,-.10,.93),(.21,-.01,1.03),.085,.050),.09)
    hd=head(p); near=np.linalg.norm(p-H.astype(np.float32),axis=-1)
    # blend neck into skull but keep the carved mouth/eyes crisp
    k=.10; b=smin(d,hd,k); return np.where(p[...,1]<H[1]-.13, np.where(p[...,2]>1.30,np.minimum(d,hd),b), b)

def _slab(a): return a[0],field(np.stack(np.meshgrid(*a[1],indexing='ij'),-1).astype(np.float32))
class Grid:
    lo=np.array([-.62,-1.36,-.03]); hi=np.array([.62,2.24,2.16])
    def __init__(s,h=.010,roi=None):
        if roi is not None: s.lo,s.hi=map(np.array,roi)
        s.h=h; ax=[]
        nx=int(np.ceil(s.hi[0]/h)); s.lo=np.array([-(nx+.5)*h,s.lo[1],s.lo[2]])   # symmetric sampling
        n=[2*nx+2]+[int((s.hi[i]-s.lo[i])/h)+1 for i in(1,2)]
        ax=[s.lo[i]+np.arange(n[i])*h for i in range(3)]
        V=np.empty(n,np.float32)
        half=n[0]//2
        with mp.get_context('fork').Pool(4) as P:
            for i,b in P.imap_unordered(_slab,[(i,[ax[0][i:min(i+8,n[0])],ax[1],ax[2]]) for i in range(half,n[0],8)]): V[i:i+8]=b
        V[:half]=V[half:][::-1]
        s.V=gaussian_filter(V,.6)
    def f(s,p): return map_coordinates(s.V,((p-s.lo)/s.h).T,order=1,mode='nearest')
    def grad(s,p,e=.006):
        g=np.stack([s.f(p+d)-s.f(p-d) for d in np.eye(3)*e],-1); return g/np.maximum(np.linalg.norm(g,axis=-1,keepdims=True),1e-9)
    def project(s,p,it=4,m=.8):
        for _ in range(it): p=p-(np.clip(s.f(p),-.02,.02)*m)[:,None]*s.grad(p)
        return p
    def ray(s,o,d,tmax=1.,n=160,first=True):
        """distance along d from inside point o to the outer surface (nan if none)"""
        o=np.atleast_2d(o);d=np.atleast_2d(d); T=np.linspace(0,tmax,n); F=np.stack([s.f(o+d*t) for t in T],1)
        ins=F<0; out=np.full(len(o),np.nan)
        for i in range(len(o)):
            j=np.where(ins[i][:-1]&~ins[i][1:])[0]
            if len(j): j=j[0] if first else j[-1]; a,b=F[i,j],F[i,j+1]; out[i]=T[j]+(T[j+1]-T[j])*a/(a-b)
        return out
    def mesh(s):
        v,f,_,_=marching_cubes(s.V,0,spacing=(s.h,)*3); return v+s.lo,f[:,::-1]
if __name__=='__main__':
    g=Grid(float(sys.argv[2]) if len(sys.argv)>2 else .010); v,f=g.mesh(); np.savez(sys.argv[1],v=v,f=f,V=g.V,lo=g.lo,h=g.h); print(v.shape,f.shape,v.min(0),v.max(0))
