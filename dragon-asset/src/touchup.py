"""Final body touch-ups after retopology: unfold faces, close the lips at the front, then rebuild the skin around the
eyes and nostrils as clean concentric quad loops (the 2 cm retopology quads are too coarse for a round rim in close-up).
usage: touchup.py <quad.npz> <body.npz> <out.npz>"""
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import inspect,numpy as np,sculpt
from collections import defaultdict,Counter
from scipy.ndimage import gaussian_filter,map_coordinates
from scipy.spatial import cKDTree
from sculpt import H,EYE,EYED,ER,mouth_z,ss

# ------------------------------------------------------------ smooth face surface
LO,HI,CELL=np.array([-.06,-1.42,1.34]),np.array([.52,-.60,2.10]),.004
def _swap(src,a,b): assert a in src,a; return src.replace(a,b)
def lip_gap(y): return .75-.50*ss((-y-.42)/.12)              # lip gap relative to its .0085 half height: narrows towards the front
class Face(sculpt.Grid):
    """the sculpted head without nostrils, sampled finely and read with cubic interpolation"""
    def __init__(s):
        src=inspect.getsource(sculpt.head); i=src.index('    d=smax(d,-ell(q,(.112,-.680')
        src=src[:i]+src[src.index('\n',i)+1:]; src=_swap(src,'f=.75+.25*ss((-.13-q[...,1])/.05)','f=.25*ss((-.13-q[...,1])/.05)+lip_gap(q[...,1])')
        ns=dict(vars(sculpt),lip_gap=lip_gap); exec(src,ns); exec(inspect.getsource(sculpt.field),ns)
        ax=[np.arange(a,b,CELL) for a,b in zip(LO,HI)]; V=np.stack([ns['field'](np.stack(np.meshgrid(ax[0][i:i+1],ax[1],ax[2],indexing='ij'),-1).astype(np.float32))[0] for i in range(len(ax[0]))])
        s.V=gaussian_filter(V.astype(float),1.5); s.lo=LO; s.h=CELL
    def f(s,p): return map_coordinates(s.V,((p-s.lo)/s.h).T,order=1,mode='nearest')
    def cubic(s,p):
        if not hasattr(s,'C'): from scipy.ndimage import spline_filter; s.C=spline_filter(s.V,3)
        return map_coordinates(s.C,((p-s.lo)/s.h).T,order=3,prefilter=False,mode='nearest')
    def grad(s,p,e=.002):
        g=np.stack([s.cubic(p+d)-s.cubic(p-d) for d in np.eye(3)*e],-1); return g/np.maximum(np.linalg.norm(g,axis=-1,keepdims=True),1e-9)
    def project(s,p,it=6):
        for _ in range(it): p=p-np.clip(s.cubic(p),-.01,.01)[:,None]*s.grad(p)
        return p

# ------------------------------------------------------------ mesh helpers
def polys(f): return [[int(i) for i in x if i>=0] for x in f]
def ring_nb(F):
    nb=defaultdict(set)
    for x in F:
        for i in range(len(x)): nb[x[i]].add(x[i-1]); nb[x[i-1]].add(x[i])
    return nb
def unfold(v,f,g):
    F=np.where(f<0,f[:,:1],f); nb=ring_nb(polys(f))
    def folded(v):
        n=np.cross(v[F[:,2]]-v[F[:,0]],v[F[:,3]]-v[F[:,1]]); n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12); return np.where((n*g.grad(v[F].mean(1))).sum(1)<0)[0]
    b0=folded(v); core=set(F[b0].ravel()); I=np.array(sorted(core|{j for i in core for j in nb[i]}),int); it=0
    while len(I) and len(folded(v)) and it<40:
        u=v.copy()
        for i in I: u[i]=v[i]*.5+.5*v[list(nb[i])].mean(0)
        u[I]=g.project(u[I],3); v=u; it+=1
    print('folded faces',len(b0),'->',len(folded(v)),'iterations',it); return v
def relax(P,F,ids,surf,it):
    nb=ring_nb(F); ids=[i for i in ids if i in nb]; L=[list(nb[i]) for i in ids]; ids=np.array(ids); mid=np.abs(P[ids,0])<1e-9
    for _ in range(it): q=.4*P[ids]+.6*np.array([P[l].mean(0) for l in L]); q[mid,0]=0; q=surf.project(q,2); q[mid,0]=0; P[ids]=q
    return P

# ------------------------------------------------------------ concentric loops
def patch(P,F,gone,phase,at,coarse,fine,back,inner,surf,name):
    """cut out the vertices `gone` and fill the hole with loops. at(phi,s)->points, s runs outside (+) to inside (-).
    coarse / back: loops with as many columns as the hole has edges, fine: loops with twice as many, inner(xy in unit disc)->end cap."""
    keep=[x for x in F if not any(gone[i] for i in x)]; de={(x[i-1],x[i]) for x in keep for i in range(len(x))}; touched={i for x in F if any(gone[j] for j in x) for i in x}
    nx={a:b for a,b in de if (b,a) not in de and a in touched and b in touched and not(P[a,0]==0 and P[b,0]==0)}
    a=next(iter(nx)); loop=[a]
    while nx[loop[-1]]!=a: loop.append(nx[loop[-1]])
    assert len(loop)==len(nx) and len(set(loop))==len(loop),(name,'hole is not one simple loop',len(loop),len(nx)); M=len(loop); assert M%2==0,(name,'odd hole',M)
    pb,sb=phase(P[loop]); pb=np.unwrap(pb); flip=pb[-1]<pb[0]
    if flip: loop=loop[::-1]; pb,sb=phase(P[loop]); pb=np.unwrap(pb)
    base=np.mean(pb-2*np.pi*np.arange(M)/M); col=lambda n:base+2*np.pi*np.arange(n)/n
    V=[P]; n0=len(P); N=[n0]; new=[]
    def add(p): V.append(p); N[0]+=len(p); return list(range(N[0]-len(p),N[0]))
    def strip(a,b): k=len(a); new.extend([a[i],b[i],b[(i+1)%k],a[(i+1)%k]] for i in range(k))
    def split(a,b,s0,s1):                    # 2 columns -> 4 with quads only; a = few, b = many
        k=len(a); n=2*k; c=col(n); ph=[]; ss_=[]
        for i in range(0,n,4): ph+=[c[i]+.62*(c[1]-c[0])*1.3,c[i]+2*(c[1]-c[0]),c[i]+4*(c[1]-c[0])-.62*(c[1]-c[0])*1.3]; ss_+=[s0*.45+s1*.55,s0*.62+s1*.38,s0*.45+s1*.55]
        m=add(at(np.array(ph),np.array(ss_)))
        for j in range(k//2):
            A,C,B=a[2*j],a[2*j+1],a[(2*j+2)%k]; b0,b1,b2,b3,b4=[b[(4*j+t)%n] for t in range(5)]; p,q,r=m[3*j:3*j+3]
            new.extend([[A,b0,b1,p],[p,b1,b2,q],[q,b2,b3,r],[r,b3,b4,B],[A,p,q,C],[C,q,r,B]])
    prev=loop; band=list(loop)
    for k,s in enumerate(coarse):
        t=(k+1)/len(coarse); r=add(at(pb*(1-t)+col(M)*t,sb*(1-t)*(1-t)+s*(1-(1-t)*(1-t)) if k<len(coarse)-1 else np.full(M,s))); strip(prev,r); prev=r; band+=r
    r=add(at(col(2*M),np.full(2*M,fine[0]))); split(prev,r,coarse[-1],fine[0]); prev=r; m0=N[0]
    for s in fine[1:]: r=add(at(col(2*M),np.full(2*M,s))); strip(prev,r); prev=r
    q0=len(new); r=add(at(col(M),np.full(M,back[0]))); split(r,prev,back[0],fine[-1]); new[q0:]=[x[::-1] for x in new[q0:]]; prev=r
    for s in back[1:]: r=add(at(col(M),np.full(M,s))); strip(prev,r); prev=r
    # end cap: a square grid on the last loop, spread evenly over the unit disc
    A=M//4; B=M//2-A; G=-np.ones((A+1,B+1),int); rim=[(i,0) for i in range(A)]+[(A,j) for j in range(B)]+[(i,B) for i in range(A,0,-1)]+[(0,j) for j in range(B,0,-1)]
    for k,(i,j) in enumerate(rim): G[i,j]=prev[k]
    X=np.zeros((A+1,B+1,2)); c=col(M)
    for k,(i,j) in enumerate(rim): X[i,j]=np.cos(c[k]),np.sin(c[k])
    for _ in range(1500): X[1:-1,1:-1]=.25*(X[2:,1:-1]+X[:-2,1:-1]+X[1:-1,2:]+X[1:-1,:-2])
    G[1:-1,1:-1]=np.reshape(add(inner(X[1:-1,1:-1].reshape(-1,2))),(A-1,B-1))
    new+= [[int(G[i,j]),int(G[i,j+1]),int(G[i+1,j+1]),int(G[i+1,j])] for i in range(A) for j in range(B)]
    P=np.vstack(V)
    # winding: the new faces must run against the edge direction of the kept faces next to them
    e=(loop[0],loop[1]); own=any((x[i-1],x[i])==e for x in new for i in range(4)); 
    if own==(e in de): new=[x[::-1] for x in new]
    F=keep+new
    ring=set(loop); nb=ring_nb(F)
    for _ in range(4): ring|={j for i in ring for j in nb[i] if j<n0}
    P=relax(P,F,sorted(ring|{i for i in band if i>=n0 and i not in band[-M:]}),surf,25)
    print(f'{name}: hole {M} edges, {len(new)} new faces, kept {len(keep)}'); return P,F

def axes(d): d=d/np.linalg.norm(d); x=np.cross(d,[0,0,1.]); x/=np.linalg.norm(x); x*=np.sign(x[0]); u=np.cross(x,d); return x,u*np.sign(u[2]),d
def table(T,S):          # T[phi,s,3] on uniform grids -> cubic lookup, periodic in phi
    from scipy.ndimage import spline_filter1d
    k=8; C=np.concatenate([T[-k:],T,T[:k]]); C=spline_filter1d(spline_filter1d(C,3,axis=0),3,axis=1); n=len(T)
    def at(phi,s):
        a=np.mod(phi,2*np.pi)/(2*np.pi)*n+k; b=(np.asarray(s)-S[0])/(S[1]-S[0]); return np.stack([map_coordinates(C[...,i],[a,b],order=3,prefilter=False,mode='nearest') for i in range(3)],-1)
    return at
def eye(P,F,surf):
    """socket rim: cross-sections of the sculpt through the eye axis; s = arc length from the socket edge outwards"""
    from skimage.measure import find_contours
    x,u,d=axes(EYED); nphi=240; th=np.linspace(0,1.9,381); rr=np.arange(.150,.300,.001); S=np.linspace(-.09,.075,331); T=np.zeros((nphi,len(S),3))
    ph=2*np.pi*np.arange(nphi)/nphi; D=lambda t,p:(np.cos(t)[...,None]*d+np.sin(t)[...,None]*(np.cos(p)[...,None]*x+np.sin(p)[...,None]*u))
    for k,p in enumerate(ph):
        t,r=np.meshgrid(th,rr,indexing='ij'); q=EYE+D(t,np.full_like(t,p))*r[...,None]; v=surf.cubic(q.reshape(-1,3)).reshape(t.shape)
        c=next(c for c in find_contours(v,0) if min(c[0,1]*(c[0,0]>378)+99*(c[0,0]<=378),c[-1,1]*(c[-1,0]>378)+99*(c[-1,0]<=378))<30); c=np.stack([np.interp(c[:,0],np.arange(len(th)),th),np.interp(c[:,1],np.arange(len(rr)),rr)],1)
        if c[0,1]>c[-1,1]: c=c[::-1]                                        # start in the socket
        q=EYE+D(c[:,0],np.full(len(c),p))*c[:,1:]; a=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
        j=np.argmax(c[:,1]>ER+.0150); w=(ER+.0150-c[j-1,1])/(c[j,1]-c[j-1,1]); a-=a[j-1]+w*(a[j]-a[j-1])
        if a[0]>S[0] or a[-1]<S[-1]: print('short section',k,a[0],a[-1])
        T[k]=np.stack([np.interp(S,a,q[:,i]) for i in range(3)],1)
    e=T-EYE; r=np.linalg.norm(e,axis=2,keepdims=True); T=EYE+e*(1+np.maximum((ER+.0097)/r-1,0)*(1-ss((S[None,:,None]+.012)/.012)))       # keep room for the eyelids
    e=T-EYE; r=np.linalg.norm(e,axis=2,keepdims=True); T=EYE+e*(1+((ER+GAP)/r-1)*(1-ss((S[None,:,None]+.022)/.018)))      # then hug the eyeball: a wide gap beside it is a black band
    T=gaussian_filter(T,(1.5,2,0),mode=('wrap','nearest','nearest')); at=table(T,S); kd=cKDTree(T.reshape(-1,3))
    def phase(p): i=kd.query(p)[1]; return ph[i//len(S)],S[i%len(S)]
    e=P-EYE; re=np.linalg.norm(e,axis=1); dist,i=kd.query(P); s=S[i%len(S)]
    gone=(re<.1765)|((dist<.012)&(s<EYE_CUT)&(re<.28))
    te=np.mean(np.arccos(np.clip(((T[:,0]-EYE)@d)/np.linalg.norm(T[:,0]-EYE,axis=1),-1,1)))
    def inner(X):
        r=np.linalg.norm(X,axis=1); p=np.arctan2(X[:,1],X[:,0]); edge=at(p,np.full(len(p),S[0]+.005))-EYE; edge/=np.linalg.norm(edge,axis=1,keepdims=True)
        t0=np.arccos(np.clip(edge@d,-1,1)); t=np.pi-(np.pi-t0)*r; return EYE+(ER+GAP)*D(t,p)
    return patch(P,F,gone,phase,at,EYE_ROWS[0],EYE_ROWS[1],EYE_ROWS[2],inner,surf,'eye')
GAP=.0035; EYE_CUT=.050; EYE_ROWS=([.040,.030],[.0215,.0165,.0125,.0090,.0060,.0030,0.,-.0035,-.0085,-.016],[-.032,-.055,-.085])
NC=H+np.array([.112,-.665,-.010]); NR=(.0225,.0190); ND=.042          # nostril: centre, opening half axes, depth
def nostril(P,F,surf):
    c=surf.project(NC[None],10)[0]; n=surf.grad(c[None])[0]; x,u,d=axes(n); nphi=96; ph=2*np.pi*np.arange(nphi)/nphi; S=np.linspace(0,.075,151)
    a=-.45; w=np.cos(ph-a),np.sin(ph-a); R=1/np.sqrt((w[0]/NR[0])**2+(w[1]/NR[1])**2)*(1+.07*np.cos(ph-a))       # soft oval, a little fuller on the outside
    T=c+(np.cos(ph)[:,None]*x+np.sin(ph)[:,None]*u)[:,None]*S[None,:,None]; T=T.reshape(-1,3)
    for _ in range(12): T=T-(surf.cubic(T)/np.maximum(np.abs((surf.grad(T)*d).sum(1)),.3))[:,None]*d           # onto the skin along the axis
    T=T.reshape(nphi,len(S),3); base=table(T,S); kd=cKDTree(T.reshape(-1,3))
    def phase(p): i=kd.query(p)[1]; return ph[i//len(S)],S[i%len(S)]
    def at(phi,s):
        r=s/np.interp(np.mod(phi,2*np.pi),np.r_[ph,2*np.pi],np.r_[R,R[0]]); k=-ND*np.exp(-(r/.90)**3)+.0045*np.exp(-((r-1.75)/.50)**2); return base(phi,s)+k[:,None]*d
    dist,i=kd.query(P); gone=(dist<.03)&(S[i%len(S)]<NOSE_CUT); k=np.linalg.norm(P-c,axis=1)<.09; gone&=k
    inner=lambda X:at(np.arctan2(X[:,1],X[:,0]),np.linalg.norm(X,axis=1)*NOSE_ROWS[2][-1])
    return patch(P,F,gone,phase,at,*NOSE_ROWS,inner,surf,'nostril')
NOSE_CUT=.062; NOSE_ROWS=([.054],[.046,.040,.035,.0305,.0265,.023,.020,.017,.014],[.010])

# ------------------------------------------------------------ paws
def refine(P,F,sel):
    """split the faces `sel` into four; the faces around them take up the extra edge points with quads and a few triangles"""
    sel=set(sel); ed=lambda x:[frozenset((x[i],x[(i+1)%len(x)])) for i in range(len(x))]
    while True:
        E={e:None for k in sorted(sel) for e in ed(F[k])}; more=set()
        for k,x in enumerate(F):
            n=[e in E for e in ed(x)]
            if k not in sel and (sum(n)>len(x)-2 or n in([1,0,1,0],[0,1,0,1])): more.add(k)
        if not more: break
        sel|=more
    mid={e:len(P)+i for i,e in enumerate(E)}; V=list(P)+[P[list(e)].mean(0) for e in E]; out=[]
    for k,x in enumerate(F):
        n=len(x); m=[mid.get(e) for e in ed(x)]; c=[i for i in range(n) if m[i] is not None]
        if not c: out.append(x); continue
        if len(c)==1: i=c[0]; a,b,*r=x[i:]+x[:i]; out+=[[a,m[i]]+r[-2:],[m[i],b,r[0]]] if n==4 else [[a,m[i],r[0]],[m[i],b,r[0]]]; continue
        z=len(V); V.append(P[x].mean(0))
        if k in sel: out+=[[x[i],m[i],z,m[i-1]] for i in range(n)]
        else: i=[i for i in range(n) if m[i] is not None and m[i-1] is not None][0]; a,b,c_,d=[x[(i+j)%n] for j in(-1,0,1,2)]; out+=[[m[i-1],b,m[i],z],[z,m[i],c_,d],[a,m[i-1],z,d]]
    return np.array(V),out
class Paws:
    """the sculpted paws read straight from the formula: the stored 1 cm grid is too coarse for toes"""
    f=staticmethod(lambda p:sculpt.field(p.astype(np.float32)).astype(float))
    def grad(s,p): g=np.stack([s.f(p+e)-s.f(p-e) for e in np.eye(3)*.0015],-1); return g/np.maximum(np.linalg.norm(g,axis=1,keepdims=True),1e-9)
    def project(s,p,it=2):
        for _ in range(it): p=p-np.clip(s.f(p),-.01,.01)[:,None]*s.grad(p)
        return p
    def folded(s,P,F,w):
        X=[x for x in F if (w[x]>.5).all()]; c=np.array([P[x].mean(0) for x in X]); n=np.array([np.cross(P[x[2]]-P[x[0]],P[x[-1]]-P[x[1]]) for x in X]); n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12); return int(((n*s.grad(c)).sum(1)<.3).sum())
    def settle(s,P,F,ids,it):
        """slide the points over the surface until neighbouring edges are about equally long (longer edges pull harder)"""
        e=np.array(sorted({(x[i-j],x[i-1+j]) for x in F for i in range(len(x)) for j in(0,1)})); m=np.zeros(len(P),bool); m[ids]=True; i,j=e[m[e[:,0]]].T; P=P.copy()
        for _ in range(it): d=P[j]-P[i]; l=np.linalg.norm(d,axis=1); q=np.stack([np.bincount(i,l*d[:,k],len(P)) for k in range(3)],1)/np.maximum(np.bincount(i,l,len(P)),1e-9)[:,None]; P[ids]=s.project(P[ids]+.55*q[ids],1)
        c=np.bincount(i,minlength=len(P))[ids,None]
        for _ in range(4): P[ids]=.5*P[ids]+.5*np.stack([np.bincount(i,P[j,k],len(P)) for k in range(3)],1)[ids]/c      # off the formula at last: irons out ripples where mesh lines cross a crease at an angle
        return P
def paws(P,F):
    """left paws: finer faces settled on the sculpted toes, finest where the shape bends most; nothing changes from the ankle up"""
    top=lambda p:np.where(p[:,1]<0,.185,np.interp(p[:,1],[.315,.56],[.200,.110])); low=P[:,2]<top(P)-.004; n0,f0=len(P),len(F); S=Paws(); sel=[k for k,x in enumerate(F) if low[x].all()]
    for it,tol in PAW:
        P,F=refine(P,F,sel); h=P.copy(); w=ss((top(P)-P[:,2])/.045); w[np.setdiff1d(np.arange(len(P)),[i for x in F for i in x])]=0; I=np.where(w>0)[0]; P=S.settle(P,F,I,it); P=h+(P-h)*w[:,None]; P[I,2]=np.maximum(P[I,2],0)
        N=np.zeros_like(P); N[I]=S.grad(P[I]); bend=lambda a,b:np.linalg.norm(P[a]-P[b])*np.arccos(np.clip(N[a]@N[b],-1,1))/8      # how far the flat edge cuts under the curved surface
        sel=[k for k,x in enumerate(F) if (w[x]>.9).all() and max(bend(x[i],x[i-1]) for i in range(len(x)))>tol]
        print('paws: verts',n0,'->',len(P),'faces',f0,'->',len(F),'too coarse',len(sel))
    assert not S.folded(P,F,w),'folded faces at the paws'; return P,F
PAW=((110,.0008),(80,.0008))      # settling steps, then the largest allowed flat-to-round error in metres

def lips(P,surf):
    """bring both lips together at the front: slide them towards the smile line, then settle on the narrowed sculpt"""
    q=P-H; zm=mouth_z(q); s=q[:,2]-zm; m=(np.abs(s)<.05)&(q[:,1]<-.40)&(np.abs(s)>1e-4)
    d=.0085*(1.-(lip_gap(q[:,1])+.25)); P=P.copy(); P[m,2]-=(np.sign(s)*d*(1-ss((np.abs(s)-.012)/.038)))[m]; return P

def soften(P,F):
    """blend the crease where the muzzle meets the cheek, then the mesh steps at the end of the mouth line (left half)"""
    q=P-H; x=P[:,[0,2]]; a,b=np.array([.165,1.675]),np.array([.315,1.585]); d=np.linalg.norm(x-a-np.clip((x-a)@(b-a)/((b-a)@(b-a)),0,1)[:,None]*(b-a),axis=1); away=lambda c:np.linalg.norm(P-c,axis=1)
    crease=ss((-P[:,1]-.90)/.08)*(1-ss((d-.030)/.050))*ss((away(EYE)-ER-.026)/.022)*ss((away(H+[.112,-.680,-.012])-.045)/.030)*ss((q[:,2]-mouth_z(q)-.012)/.02)      # clear of eye rim, nostril and lip
    corner=1-ss((away(H+[.412,-.150,-.045])-.022)/.050); return iron(iron(P,F,crease,40),F,corner,30)
def iron(P,F,w,n):
    nb=ring_nb(F); I=[i for i in np.where(w>1e-4)[0] if i in nb]; N=[list(nb[i]) for i in I]; h=P.copy(); P=P.copy()
    for _ in range(n): P[I]+=.5*w[I,None]*(np.array([P[j].mean(0) for j in N])-P[I])
    print('softened',len(I),'verts, max mm %.1f'%(1000*np.linalg.norm(P-h,axis=1).max())); return P
def bridge(P,F):
    """whole mesh: round out the sharp groove between the eyes, clear of the eye rims"""
    q=P-H; d=np.linalg.norm(P*np.where(P[:,:1]<0,[[-1,1,1]],1)-EYE,axis=1)-ER; return iron(P,F,ss((d-.026)/.022)*ss((q[:,2]-.055)/.04)*(1-ss((q[:,2]-.33)/.06))*(1-ss((np.abs(q[:,0])-.05)/.05))*(q[:,1]<-.1),30)
def main(qf,bf,out):
    q=np.load(qf); d=np.load(bf); g=sculpt.Grid.__new__(sculpt.Grid); g.V,g.lo,g.h=d['V'],d['lo'],float(d['h']); surf=Face()
    v=unfold(q['v'].copy(),q['f'],g); h=P=lips(v,surf)
    k=np.where((np.abs(v[:,0])<.46)&(v[:,1]<-.66)&(v[:,2]>1.40)&(v[:,2]<2.04))[0]; w=ss((-.66-v[k,1])/.08)*ss((v[k,2]-1.40)/.06)*ss((2.04-v[k,2])/.08)
    a=P[k]*[1,1,1]; sg=np.where(a[:,0]<0,-1.,1.); a[:,0]*=sg; b=surf.project(a); mv=np.linalg.norm(b-a,axis=1); b=a+(b-a)*(w*(mv<.006))[:,None]; b[np.abs(a[:,0])<1e-9,0]=0; b[:,0]*=sg; P[k]=b
    print('settled on the fine face surface',len(k),'mean mm %.2f, left alone %d'%(1000*mv.mean(),(mv>=.006).sum()))
    # work on the character's left half, mirror at the end
    P[np.abs(P[:,0])<1e-9,0]=0; pair=cKDTree(P).query(P*[-1,1,1])[1]; F=polys(q['f'])
    mid=[x for x in F if P[x,0].min()<0<P[x,0].max()]; F=[x for x in F if P[x,0].min()>=0]          # mid: quads lying across the mirror plane
    P,F=eye(P,F,surf); P,F=nostril(P,F,surf); P=soften(P,F); P,F=paws(P,F)
    # mirror; surviving faces keep their original order and first vertex, so weights and scale binding elsewhere do not change
    n0=len(pair); left={frozenset(x) for x in F if max(x)<n0}; old=[x for x in polys(q['f']) if frozenset(x) in left or frozenset(int(pair[i]) for i in x) in left]+mid; order={frozenset(x):k for k,x in enumerate(polys(q['f']))}; old.sort(key=lambda x:order[frozenset(x)])
    new=[x for x in F if max(x)>=n0]; r=np.where(P[:n0,0]<0)[0]; P[r]=P[pair[r]]*[-1,1,1]; mi=np.r_[pair,np.arange(n0,len(P))+len(P)-n0]; assert P[n0:,0].min()>0
    P=np.vstack([P,P[n0:]*[-1,1,1]]); F=old+new+[[int(mi[i]) for i in x[::-1]] for x in new]
    use=np.unique([i for x in F for i in x]); ix=-np.ones(len(P),int); ix[use]=np.arange(len(use)); P=P[use]; F=[[int(ix[i]) for i in x] for x in F]
    e=Counter(tuple(sorted((x[i-1],x[i]))) for x in F for i in range(len(x))); de=Counter((x[i-1],x[i]) for x in F for i in range(len(x)))
    assert set(e.values())=={2} and max(de.values())==1 and len(P)-len(e)+len(F)==2,('topology',Counter(e.values()),max(de.values()),len(P)-len(e)+len(F))
    P=bridge(P,F); assert np.isfinite(P).all(); np.savez(out,v=P,f=np.array([x+[-1]*(4-len(x)) for x in F])); print('touch-up: verts',len(P),'faces',len(F),'quads %.2f%%'%(100*np.mean([len(x)==4 for x in F])),'->',out)
if __name__=='__main__': main(*sys.argv[1:4])
