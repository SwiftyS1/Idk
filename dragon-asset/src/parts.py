"""Hard-surface / accessory geometry generated against the sculpted surface. Pure numpy."""
import numpy as np
from sculpt import *
nz=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def bez(P,n):
    P=np.array(P,float); t=np.linspace(0,1,n)[:,None]
    while len(P)<3: P=np.array([P[0],(P[0]+P[1])/2,P[1]])
    if len(P)==3: return (1-t)**2*P[0]+2*t*(1-t)*P[1]+t*t*P[2]
    return (1-t)**3*P[0]+3*t*(1-t)**2*P[1]+3*t*t*(1-t)*P[2]+t**3*P[3]
class Part:
    """vertices, quads/tris, uvs per vertex, material slot per face, per-vertex weights"""
    def __init__(s): s.v=[];s.f=[];s.uv=[];s.m=[];s.w=[];s.n=0;s.isl=[];s.k=0
    def add(s,v,f,uv,m=0,w=None):
        v=np.asarray(v,float); s.v.append(v); s.f+=[tuple(int(i)+s.n for i in q) for q in f]; s.uv.append(np.asarray(uv,float))
        s.m+=([m]*len(f) if np.isscalar(m) else list(m)); s.w+=(w if isinstance(w,list) else [w]*len(v)); s.isl+=[s.k]*len(v); s.k+=1; s.n+=len(v); return s
    def mirror(s):
        def sw(w): return None if w is None else {(k[:-2]+'.R' if k.endswith('.L') else k):x for k,x in w.items()}
        for i in range(len(s.v)):pass
        V=np.vstack(s.v); U=np.vstack(s.uv); n=s.n; F=list(s.f); W=list(s.w); I=list(s.isl)
        s.v.append(V*[-1,1,1]); s.uv.append(U); s.f+=[tuple(i+n for i in q[::-1]) for q in F]; s.m+=list(s.m); s.w+=[sw(w) for w in W]; s.isl+=[i+s.k for i in I]; s.k*=2; s.n*=2; return s
    def get(s):
        def lim(w):      # at most 4 bone influences (real-time skinning limit)
            if not w or len(w)<=4: return w
            k=sorted(w.items(),key=lambda x:-x[1])[:4]; t=sum(x for _,x in k); return {a:x/t for a,x in k}
        return np.vstack(s.v),s.f,np.vstack(s.uv),s.m,[lim(w) for w in s.w],np.array(s.isl)
def sweep(P,a,b=None,ref=(0,0,1),seg=10,cap0=False,cap1=True):
    """tube along P; a = half-width across, b = half-width towards ref. Quads with fan caps."""
    P=np.array(P,float); n=len(P); a=np.broadcast_to(a,n); b=a if b is None else np.broadcast_to(b,n)
    T=nz(np.gradient(P,axis=0)); U=nz(np.cross(T[0],ref)); v=[]
    if np.linalg.norm(np.cross(T[0],ref))<.05: U=nz(np.cross(T[0],[1,0,.01]))
    uv=[]
    for i in range(n):
        U=nz(U-T[i]*(U@T[i])); W=np.cross(U,T[i])
        for j in range(seg):
            th=2*np.pi*j/seg; v.append(P[i]+U*a[i]*np.cos(th)+W*b[i]*np.sin(th)); uv.append((j/seg if j<=seg/2 else 1-j/seg,.02+.96*i/(n-1)))
    f=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(n-1) for j in range(seg)]
    if cap1: v.append(P[-1]+T[-1]*min(a[-1],b[-1])*.7); uv.append((.5,1)); k=len(v)-1; f+=[((n-1)*seg+j,(n-1)*seg+(j+1)%seg,k) for j in range(seg)]
    if cap0: v.append(P[0]); uv.append((.5,0)); k=len(v)-1; f+=[((j+1)%seg,j,k) for j in range(seg)]
    f=[q[::-1] for q in f]      # outward normals
    return np.array(v),f,np.array(uv)
def blade(p,d,L,w,t,curl=(0,0,0),side=(1,0,0),n=9,seg=8,base=.72):
    """flame / leaf shaped spike. w = width in the plane normal to `side`, t = thickness along side"""
    p=np.array(p,float);d=nz(np.array(d,float)); s=np.linspace(0,1,n); P=p+np.outer(s,d)*L+np.outer(s**2,curl)*L
    pr=np.where(s<.3,base+(1-base)*np.sin(s/.3*np.pi/2),np.cos((s-.3)/.7*np.pi/2)**.85); pr=np.maximum(pr,.03)
    ref=np.cross(d,nz(np.array(side,float))); return sweep(P,t*pr,w*pr,ref=ref,seg=seg,cap0=True)

# ------------------------------------------------------------------ landmarks for the wings (left side)
S=np.array([.165,-.03,1.02]); E_=np.array([.44,.15,1.29]); W=np.array([.74,.05,1.60])
FING=[[W,(1.22,.02,1.80),(1.58,.16,1.52),(1.66,.26,1.10)],[W,(1.02,.12,1.62),(1.27,.24,1.24),(1.30,.36,.86)],
      [W,(.86,.17,1.42),(.98,.28,1.10),(.95,.42,.76)],[W,(.70,.18,1.36),(.70,.30,1.06),(.62,.45,.76)]]
TERT=[E_,(.42,.26,1.12),(.36,.40,.86)]; ROOTB=[S,(.21,.12,.98),(.205,.27,.875)]
NS=13
def chainw(names,s):
    """linear-blend weights for a chain of equal length bones at parameter s"""
    n=len(names); x=s*n; w={}
    for i,b in enumerate(names):
        k=max(0,1-abs(x-(i+.5))) if 0<i<n-1 else (max(0,1-max(0,x-.5)) if i==0 else max(0,min(1,x-(n-1.5))))
        if n==1:k=1
        if k>1e-4:w[b]=k
    t=sum(w.values()); return {a:b/t for a,b in w.items()}
def mixw(a,b,t):
    o={k:v*(1-t) for k,v in a.items()}
    for k,v in b.items(): o[k]=o.get(k,0)+v*t
    return o
def fingn(i): return [f'wing_finger{i+1}_{j}.L' for j in(1,2,3)]
def wings(g_=None):
    B=Part(); M=Part()
    def tube(P,a,wf,ref=(0,1,0),**k):
        v,f,uv=sweep(P,a,ref=ref,seg=10,**k); n=len(P); ws=[wf(min(i//10,n-1)/(n-1)) for i in range(len(v))]
        if k.get('cap0'): ws[-1]=wf(0.)      # start-cap centre is appended last
        B.add(v,f,uv,0,ws)
    j=lambda s,a,b:mixw(a,b,float(ss((s-.0)/1.)))
    U,F={'wing_upper.L':1.},{'wing_fore.L':1.}
    s=np.linspace(0,1,9); tube(bez([S-[.05,.02,.05],(S+E_)/2+[-.03,.0,.05],E_],9),.047-.012*s+.008*np.exp(-((s-1)/.1)**2),lambda t:mixw(U,F,float(ss((t-.88)/.24))),cap0=True)
    tube(bez([E_,(E_+W)/2+[-.03,.02,.04],W],9),.036-.008*s+.012*np.exp(-((s-1)/.12)**2),lambda t:mixw(U,F,float(ss((t+.12)/.24))),cap0=True)
    curves=[]
    for i,c in enumerate(FING):
        P=bez(c,25); s=np.linspace(0,1,25); r=(.021-.0145*s+.0055*(np.exp(-((s-.36)/.045)**2)+np.exp(-((s-.68)/.04)**2)))*(1.1 if i==0 else 1)
        tube(P,r,lambda t,i=i:chainw(fingn(i),t),cap0=True)
    # little hooked claws: wing thumb + finger tips
    v,f,uv=blade(W+[0,-.01,.02],(.05,-.55,1),.12,.022,.019,curl=(0,-.5,-.25),base=.95); B.add(v,f,uv,1,F)
    sides=[(bez(c,60),fingn(i)) for i,c in enumerate(FING)]+[(bez(TERT,60),['wing_tert_1.L','wing_tert_2.L']),(bez(ROOTB,60),['spine'])]
    nt=10; V=[];Fc=[];UV=[];Ws=[]; idx={}
    for p in range(len(sides)-1):
        (A,na),(C,nb)=sides[p],sides[p+1]; sc=[.27,.27,.26,.22,.14][p]
        nrm=nz(np.cross(A[40]-A[0],C[40]-A[0])); nrm=nrm*np.sign(nrm[1])
        for a in range(NS):
            for t_ in range(nt+1):
                if t_==0 and p>0: idx[p,a,0]=idx[p-1,a,nt]; continue
                if a==0 and p<3 and t_>0: idx[p,a,t_]=idx[0,0,0]; continue      # single wrist vertex
                t=t_/nt; s=(a/(NS-1))**.9*(1-sc*np.sin(np.pi*t)**.8*(a/(NS-1))); s=max(s,0)
                g=lambda Q:np.array([np.interp(s*59,np.arange(60),Q[:,k]) for k in range(3)])
                q=g(A)*(1-t)+g(C)*t+nrm*.055*np.sin(np.pi*t)*np.sin(np.pi*min(1,s*.9+.05))
                if p==4 and g_ is not None:                                  # seat the root edge into the flank
                    e=C[int(round(s*59))]; q=q+(g_.project(e[None],12)[0]-.010*g_.grad(g_.project(e[None],12))[0]-e)*t**2
                w=mixw(chainw(na,s),chainw(nb,s),float(t if p==4 else ss(t)))
                if p>=3: w=mixw(F if p==3 else U,w,float(1-(1-ss(s/.35))*(t/(t+1.2*s+1e-9))))   # even spread along body and wrist
                idx[p,a,t_]=len(V); V.append(q); Ws.append(w); UV.append(((p+t)/5,a/(NS-1)))
        for a in range(NS-1):
            for t_ in range(nt):
                q=[idx[p,a,t_],idx[p,a+1,t_],idx[p,a+1,t_+1],idx[p,a,t_+1]]
                if a==0 and p<3: q=[idx[p,0,0],q[1],q[2]]      # fingers fan out of the wrist
                Fc.append(tuple(q))
    V=np.array(V); wr=idx[0,0,0]
    # thicken: two skins + rim
    N=np.zeros_like(V)
    for q in Fc:
        k=np.cross(V[q[1]]-V[q[0]],V[q[2]]-V[q[0]])
        for i in q:N[i]+=k
    N=nz(N); n=len(V); T=.0042; VV=np.vstack([V+N*T,V-N*T]); FF=list(Fc)+[tuple(i+n for i in q[::-1]) for q in Fc]
    from collections import Counter
    ec=Counter(frozenset((q[i],q[(i+1)%len(q)])) for q in Fc for i in range(len(q)))
    for q in Fc:
        for i in range(len(q)):
            a,b=q[i],q[(i+1)%len(q)]
            if ec[frozenset((a,b))]==1: FF.append((b,a,a+n,b+n))
    M.add(VV,FF,list(np.array(UV)*.994)+list(np.array(UV)*.994+.006),0,Ws*2)
    return B.mirror(),M.mirror()

def ears(g_=None):
    B=Part();M=Part(); o=H+np.array([.365,.115,-.075])
    tips=[(.27,.22,.64),(.47,.27,.39),(.50,.28,.12),(.38,.25,-.09)]; bow=[(-.02,.02,.16),(.04,.02,.12),(.05,.02,.05),(.04,.01,-.01)]
    base=[o+np.array(b) for b in[(-.045,.0,.105),(-.012,.012,.045),(.0,.012,-.020),(-.025,.0,-.085)]]
    if g_ is not None:
        b_=g_.project(np.array(base),25); base=list(b_-.016*g_.grad(b_))      # root the ribs in the skull, no gap at the jaw
    C=[]; wf=lambda s:mixw({'ear1.L':1.},{'ear2.L':1.},float(ss((s-.25)/.45)))
    for b,t,k in zip(base,tips,bow):
        P=bez([b,(b+b+np.array(t))/2+np.array(k),b+np.array(t)],14); C.append(P); s=np.linspace(0,1,14)
        P2=np.vstack([[b-np.array([.05,0,0])],P]); v,f,uv=sweep(P2,np.r_[.024,.022-.0165*s],ref=(0,1,0),seg=8); B.add(v,f,uv,0,[wf(max(0,min(i//8,14)-1)/13) for i in range(len(v))])
    nt=7;ns=10;V=[];UV=[];Ws=[];idx={};Fc=[]
    for p in range(3):
        for a in range(ns):
            for t_ in range(nt+1):
                if t_==0 and p>0: idx[p,a,0]=idx[p-1,a,nt]; continue
                t=t_/nt; s=a/(ns-1)*(1-.24*np.sin(np.pi*t)**.8*(a/(ns-1))); g=lambda Q:np.array([np.interp(s*13,np.arange(14),Q[:,k]) for k in range(3)])
                idx[p,a,t_]=len(V); V.append(g(C[p])*(1-t)+g(C[p+1])*t+np.array([.2,1,.0])*.03*np.sin(np.pi*t)*s); Ws.append(wf(s)); UV.append(((p+t)/3,a/(ns-1)))
        for a in range(ns-1):
            for t_ in range(nt): Fc.append((idx[p,a,t_],idx[p,a+1,t_],idx[p,a+1,t_+1],idx[p,a,t_+1]))
    V=np.array(V);N=np.zeros_like(V)
    for q in Fc:
        k=np.cross(V[q[1]]-V[q[0]],V[q[2]]-V[q[0]])
        for i in q:N[i]+=k
    N=nz(N);n=len(V);FF=list(Fc)+[tuple(i+n for i in q[::-1]) for q in Fc]
    from collections import Counter
    ec=Counter(frozenset((q[i],q[(i+1)%4])) for q in Fc for i in range(4))
    FF+=[(q[(i+1)%4],q[i],q[i]+n,q[(i+1)%4]+n) for q in Fc for i in range(4) if ec[frozenset((q[i],q[(i+1)%4]))]==1]
    M.add(np.vstack([V+N*.004,V-N*.004]),FF,list(np.array(UV)*.994)+list(np.array(UV)*.994+.006),0,Ws*2); return B.mirror(),M.mirror()

def horns():
    P_=Part(); s=np.linspace(0,1,64); P=bez([H+np.array(q) for q in[(.185,.09,.28),(.225,.17,.53),(.40,.38,.52),(.53,.37,.74)]],64)
    r=(.122*(1-s)+.046*s)*(1+.021*np.sin(s*np.pi*2*13)*np.clip((.80-s)/.45,0,1)*ss(s/.06)); r=r*np.where(s>.88,np.sqrt(np.maximum(1-((s-.88)/.124)**2,.05)),1)
    v,f,uv=sweep(P,r,seg=20,cap0=True); P_.add(v,f,uv,0,{'head':1.}); return P_.mirror()
def spikes(g):
    P=Part(); h=lambda y,z=.0:g.ray(H+[0,y,.0],[0,0,1.],.8)[0]
    for i,(y,L,w,dy,cz) in enumerate([(-.150,.20,.066,.95,.45),(-.050,.30,.086,1.05,.45),(.060,.33,.090,1.25,.38),(.165,.28,.080,1.6,.20),(.255,.21,.062,2.4,-.1)]):
        p=H+[0,y,h(y)-.025-.035*(i==0)]; v,f,uv=blade(p,(0,dy,1),L,w,.036,curl=(0,.30,cz)); P.add(v,f,uv,0,{'head':1.})
    for x,y,L in[(.070,-.03,.24),(.085,.09,.26)]:
        for sg in(1,-1):
            o=H+[sg*x,y,0]; p=o+[0,0,g.ray(o,[0,0,1.],.8)[0]-.052]; v,f,uv=blade(p,(sg*.35,1.15,1),L,.060,.030,curl=(sg*.1,.25,.4)); P.add(v,f,uv,0,{'head':1.})
    # cheek ruff
    for a,L in[(8,.15),(-18,.21),(-44,.20)]:      # any lower and the spike lands on the neck instead of the jaw
        for sg in(1,-1):
            r=np.radians(a); o=H+[0,.165-.02*(a<-40),-.10]; d=np.array([sg*np.cos(r),0,np.sin(r)]); p=o+d*(g.ray(o,d,.7)[0]-.055)
            v,f,uv=blade(p,(sg*.55*np.cos(r),1,.35*np.sin(r)-.15),L,.036,.015,curl=(sg*.35,0,-.1),side=np.cross([0,1,0],d)); 
            v,f,uv=blade(p,(sg*1.05*np.cos(r),1,.5*np.sin(r)-.05),L+.035,.044,.018,curl=(sg*.3,0,-.1),side=d); P.add(v,f,uv,0,{'head':1.})
    # dorsal line: neck, back, tail
    ax=[np.array(x[:3]) for x in NECK[::-1]]+[np.array([0,.05,.66])]+[np.array(x[:3]) for x in TAIL]; ax=catmull(ax,14); 
    L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(ax,axis=0),axis=1))]; T=nz(np.gradient(ax,axis=0)); s=.13
    while s<L[-1]-.10:
        o=np.array([np.interp(s,L,ax[:,k]) for k in range(3)]); t=nz(np.array([np.interp(s,L,T[:,k]) for k in range(3)])); d=np.cross([1,0,0],t); d=nz(d*(1 if d[1]*.5+d[2]>0 else -1))
        u=s/L[-1]; sz=.075+.030*np.sin(np.pi*min(1,u*1.25))-.030*max(0,(u-.6)/.4); k=g.ray(o,d,.6)[0]
        v,f,uv=blade(o+d*(k-.014),d+t*.85,sz*1.25,sz*.42,sz*.19,curl=t*.35); P.add(v,f,uv,0,None); s+=sz*1.18
    return P
def tailtip():
    P=Part(); p=np.array(TAIL[-1][:3]); d=nz(np.array([0,.92,.30])); w={'tail7':1.}
    for a,L,wd in[(0,.40,.075),(34,.32,.066),(-34,.32,.066),(66,.21,.050),(-66,.21,.050)]:
        r=np.radians(a); dd=nz(d*np.cos(r)+np.array([np.sin(r),0,.10])); v,f,uv=blade(p-d*(.035+.03*(a!=0)),dd,L,wd,.012,curl=np.array([-np.sin(r)*.25,.05,.28]),side=np.cross(dd,[np.cos(r),-np.sin(r),0]),n=13,base=.35); P.add(v,f,uv,0,w)
    v,f,uv=blade(p-d*.05,d*.75+np.array([0,0,1.]),.27,.058,.012,curl=np.array([0,.45,-.05]),n=13,base=.35); P.add(v,f,uv,0,w)
    return P
def claws():
    P=Part()
    for T,b,k in((FT,'foretoe',1),(HT,'hindtoe',1.08)):
        for i,(o,kn,t) in enumerate(T):
            d=nz((t-kn)*[1,1,0]); v,f,uv=blade(t-d*.012*k+[0,0,.004],d+[0,0,-.12],.122*k,.030*k,.026*k,curl=(0,0,-.32),base=.92); v[:,2]=np.maximum(v[:,2],.002); P.add(v,f,uv,0,{f'{b}{i+1}.L':1.})
    return P.mirror()
TRIM=.12      # stop plates this far (share of half width) before the leg
def plates(g,trim=True):
    """overlapping belly armour: throat -> chest -> belly. trim: stop each plate where the belly runs into a leg, instead of
    letting its corners run on inside the leg, where they would come out as soon as the leg swings"""
    P=Part(); ax=[np.array(x[:3]) for x in NECK[::-1]][1:]+[np.array([0,-.07,.69]),np.array([0,.12,.64]),np.array([0,.32,.62]),np.array([0,.50,.60])]
    ax=catmull(ax,20); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(ax,axis=0),axis=1))]; T=nz(np.gradient(ax,axis=0))
    n=2*8+1; rows=[-.18,.10,.35,.62,.85,.97,1.03,1.0]; hh=[.001,.006,.0105,.0145,.0165,.0155,.0095,-.006]
    def row(s,sz,r,q,h_,qe):
        """surface points of one plate row at the lateral positions q (-1..1); qe = where the plate ends"""
        hw=np.interp(s/L[-1],[0,.25,.45,.7,1],[.105,.125,.175,.175,.10]); O=[];D=[]
        for x in q:
            sr=np.clip(s+(r-.16*(x*x))*sz,0,L[-1]); o=np.array([np.interp(sr,L,ax[:,c]) for c in range(3)]); t=nz(np.array([np.interp(sr,L,T[:,c]) for c in range(3)]))
            vd=np.cross(t,[1,0,0]); O.append(o); D.append(nz(vd*(-1 if vd[2]*1+vd[1]*1>0 else 1)))
        O=np.array(O);D=np.array(D);Q=q*hw; dr=nz(D+np.outer(Q/.21,[.62,0,0])); O=O+np.outer(Q,[.55,0,0]); d=g.ray(O,dr,.6)
        if np.isnan(d).any(): d=np.where(np.isnan(d),np.nanmean(d),d)
        k=len(q)//2; e=8/k                                      # rays may slip past the belly onto a leg: clamp jumps outward from the centre
        for sg in(1,-1):
            for j in range(1,k+1): c_=k+sg*j; d[c_]=np.clip(d[c_],d[c_-sg]-.022*e,d[c_-sg]+.003*e)
        X=O+dr*d[:,None]; u=np.abs(q)/qe; return X,g.grad(X),h_*(1-u**4)-.005*u**6
    S=[]; s=.0
    while s<L[-1]-.06: sz=.080+.034*np.sin(np.pi*s/L[-1]); S.append((s,sz)); s+=sz
    E=np.ones((len(S),len(rows)))
    if trim:
        qf=np.linspace(-1,1,97)
        for a,(s,sz) in enumerate(S):
            for b,r in enumerate(rows):
                X,_,_=row(s,sz,r,qf,0,1.); bad=np.abs(qf)[g.f(X)<-.004]                # skin points that ended up inside a leg
                if len(bad): E[a,b]=max(.35,bad.min()-TRIM)
        pos=np.array([s+r*sz for s,sz in S for r in rows]); e=E.ravel(); lo=np.array([e[np.abs(pos-x)<.05].min() for x in pos])     # narrow and widen smoothly along the belly
        w=np.exp(-((pos[:,None]-pos[None])/.03)**2/2); E=np.minimum(e,(w@lo)/w.sum(1)).reshape(E.shape)
    for k,(s,sz) in enumerate(S):
        X=[];UV=[]
        for b,(r,h_) in enumerate(zip(rows,hh)):
            q=np.linspace(-1,1,n)*E[k,b]; x,N,h=row(s,sz,r,q,h_,E[k,b]); X.append(x+N*h[:,None]); UV+=[(j/(n-1),np.clip(r,0,1)) for j in range(n)]
        X=np.vstack(X); N=g.grad(X); m=len(rows); f=[(a*n+j,a*n+j+1,(a+1)*n+j+1,(a+1)*n+j) for a in range(m-1) for j in range(n-1)]
        c=np.cross(X[f[40][1]]-X[f[40][0]],X[f[40][2]]-X[f[40][0]]); f=f if c@N[f[40][0]]>0 else [q[::-1] for q in f]
        P.add(X,f,UV,0,None)
    P.ends=E; return P
def scales(g,platev):
    """individually modelled shingle scales on staggered rings, snapped to the surface"""
    from scipy.spatial import cKDTree
    pt=cKDTree(platev); ch=[]
    sp=lambda pts,n=8:catmull([np.array(p[:3]) for p in pts],n)
    fl=[FL[k] for k in('shoulder','elbow','wrist')]; h,kn,hk=[np.array(HL[k]) for k in('hip','knee','hock')]
    body=[(0,-.42,.92),(0,-.22,.80),(0,.05,.66),(0,.30,.64),(0,.52,.60)]
    ch.append(('fore',sp([np.array(fl[0])+[0,0,.13],fl[0],fl[1],fl[2],np.array(fl[2])-[0,.02,.035]]),13,None,(1,0,0),112,.0))
    ch.append(('hind',sp([h+[.0,.10,.20],h+[.03,0,0],kn,(kn+hk)/2]),17,None,(1,0,0),108,.0))
    ch.append(('hock',sp([(kn+hk)/2,hk,hk+[0,-.06,-.05]]),11,None,(1,0,0),108,.0))
    ch.append(('tail',sp(TAIL),16,None,(0,0,1),128,.0)); ch.append(('body',sp(body),26,None,(0,0,1),94,.0)); ch.append(('neck',sp(NECK[::-1]),17,None,(0,1,0),106,.0))
    ch.append(('skull',sp([H+[0,.02,-.02],H+[0,.24,-.08],H+[0,.34,-.17],H+[0,.33,-.24]],10),40,None,(0,0,1),122,.0))
    P=Part(); acc=[]; accs=[]; accv=[]
    def put(X,t,size): acc.append(np.array(X,float)); accs.append(float(size)); accv.append(np.array(t,float))
    joints=np.array([FL['shoulder'],HL['hip'],HL['knee'],HL['hock'],FL['elbow'],[0.,-.30,.95],[0,-.46,1.22]])
    def make(X,t,size):
        ln=np.interp((np.linalg.norm(joints-np.abs(X)*[1,0,0]-X*[0,1,1],axis=1)).min(),[.16,.34],[.98,1.14])      # shorter where the skin bends
        n_=g.grad(X[None])[0]; v_=nz(t-n_*(t@n_)); u_=np.cross(n_,v_)
        # shield: rows along v
        vv=np.array([-.55,-.15,.25,.55,.74,.76]); hw=np.array([.46,.56,.55,.40,.17,.165]); ht=np.array([.0,.050,.088,.105,.100,-.06]); V=[];UV=[]
        for a in range(6):
            for c in np.linspace(-1,1,5): V.append((c*hw[a]*size,(vv[a]-.10*c*c*(a>2))*size*ln,ht[a]*size*(1-.30*c*c-.85*c**4))); UV.append((c*.5+.5,a/5))
        V=np.array(V); Q=X+np.outer(V[:,0],u_)+np.outer(V[:,1],v_); Q=g.project(Q,3); NN=g.grad(Q); Q=Q+NN*(V[:,2:]+.0008)
        f=[(a*5+c,a*5+c+1,(a+1)*5+c+1,(a+1)*5+c) for a in range(5) for c in range(4)]; cn=np.cross(Q[f[5][1]]-Q[f[5][0]],Q[f[5][2]]-Q[f[5][0]]); f=f if cn@n_>0 else [q[::-1] for q in f]
        P.add(Q,f,UV,0,None)
    foot=lambda y: np.interp(y,[.315,.56],[.255,.165])      # top edge of the bare hind foot: slopes down from the front of the ankle to the heel
    order=['fore','hind','hock','tail','neck','skull','body']
    for nm in order:
        _,A,cnt,_,ref,lim,_=[c for c in ch if c[0]==nm][0]
        L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(A,axis=0),axis=1))]; T=nz(np.gradient(A,axis=0)); s=.0; row=0
        while s<L[-1]:
            o=np.array([np.interp(s,L,A[:,k]) for k in range(3)]); t=nz(np.array([np.interp(s,L,T[:,k]) for k in range(3)])); r0=nz(np.array(ref,float)-t*(np.array(ref,float)@t)); r1=np.cross(t,r0)
            th=(np.arange(cnt)+.5*(row%2))/cnt*2*np.pi; th=(th+np.pi)%(2*np.pi)-np.pi; D=np.outer(np.cos(th),r0)+np.outer(np.sin(th),r1); O=np.repeat(o[None],cnt,0)
            if nm=='skull':
                al=np.radians(38+8.0*row); be=np.radians(8.6)*(np.arange(-7,8)+.5*(row%2)); be=np.where(abs(be)>np.radians(63),np.nan,be); cnt=15; f0=np.array([0,np.sin(al),np.cos(al)]); t=np.array([0,np.cos(al),-np.sin(al)])
                D=np.nan_to_num(np.outer(np.cos(be),f0)+np.outer(np.sin(be),[1,0,0])); O=np.repeat((H+[0,.03,.02])[None],cnt,0); th=np.zeros(cnt)
                if row>13: break
            k=g.ray(O,D,.6,120); med=np.nanmedian(k) if np.isfinite(k).any() else .1; size0=np.clip(2*np.pi*med/cnt,.016,.085) if nm!='skull' else .056
            for j in range(cnt):
                size=size0
                if not np.isfinite(k[j]) or abs(th[j])>np.radians(lim) or k[j]>med*1.75: continue
                X=O[j]+D[j]*k[j]
                w_=np.abs(X)*[1,0,0]+X*[0,1,1]-S; ax_=E_-S; u=np.clip(w_@ax_/(ax_@ax_),0,1)
                if np.linalg.norm(w_-u*ax_)<.075: continue      # the bump the wing bone grows out of stays smooth: scales there stand off and show their underside
                if (nm=='fore' and X[2]<.245 and X[1]>-.26) or (nm in('hind','hock') and X[1]>.15 and X[2]<foot(X[1])): continue      # ankles crease here: scales would vanish and reappear in plain view, so the bare foot starts a little higher
                if X[0]<-1e-3 or (nm in('fore','hind','hock') and X[0]<.07): continue      # left half; mirrored below
                if np.linalg.norm(X-S)<.085 or (nm=='body' and np.linalg.norm(X-(S+E_)/2)<.12): continue   # wing root
                if nm=='hind' and X[1]>.66: continue
                if X[2]<.085 or pt.query(X)[0]<size*.42: continue
                if nm=='neck' and X[2]>1.44 and X[1]<H[1]+.10: continue       # keep the jaw line clean
                if nm=='skull' and (not np.isfinite(be[j]) or X[1]<H[1]+.09): continue
                fade=1.
                if lim<180: fade=min(fade,np.interp(np.radians(lim)-abs(th[j]),[0,.45],[.62,1.]))
                if nm=='skull': fade=min(fade,np.interp(X[1]-H[1],[.09,.26],[.6,1.])*np.interp(np.degrees(abs(be[j])),[35,63],[1.,.72]))
                if nm=='fore': fade=min(fade,np.interp(s,[0,.12],[.7,1.]))
                size=size0*fade
                if acc and cKDTree(np.array(acc[-900:])).query(X)[0]<size*.60 and any(np.linalg.norm(np.array(acc)-X,axis=1)<np.array(accs)*.62): continue
                put(X,t,size)
            s+=(.001 if nm=='skull' else size0*.86); row+=1
    # close holes: surface points ringed by scales but not covered
    q=g.mesh()[0]; q=q[(q[:,0]>-1e-3)&(q[:,2]>.10)]; q=q[::2]
    q=q[~(((q[:,1]<0)&(q[:,1]>-.26)&(q[:,2]<.245)&(q[:,0]>.15))|((q[:,1]>.15)&(q[:,1]<.62)&(q[:,2]<foot(q[:,1]))&(q[:,0]>.15)))]      # no fillers in the bare ankle zone either
    for lim_ in(1.0,.86,.74,.68):
        for _ in range(250):
            A_=np.array(acc); Z=np.array(accs); full=np.vstack([A_,A_*[-1,1,1]]); Z2=np.r_[Z,Z]; T2=np.vstack([np.array(accv),np.array(accv)*[-1,1,1]]); K=cKDTree(full); D_,I_=K.query(q,k=9); loc=Z2[I_].mean(1)
            c_=np.where((D_[:,0]>lim_*loc)&(D_[:,4]<loc*2.2)&(np.linalg.norm(full[I_[:,:6]].mean(1)-q,axis=1)<loc*.72)&(pt.query(q)[0]>.03)&(np.linalg.norm(q-S,axis=1)>.085)&(np.linalg.norm(q-(S+E_)/2,axis=1)>.12))[0]
            if not len(c_): break
            # place several well separated fillers per pass
            done=[]
            for i in c_[np.argsort(-D_[c_,0]/loc[c_])]:
                if all(np.linalg.norm(q[i]-q[j])>loc[i]*1.6 for j in done): done.append(i); put(q[i],nz(T2[I_[i,:6]].mean(0)),loc[i]*.95)
    # drop strays, then taper size towards every free border so coverage melts into bare skin
    for _ in range(2):
        A_=np.array(acc); Z=np.array(accs); D_=cKDTree(np.vstack([A_,A_*[-1,1,1]])).query(A_,k=10)[0]; near=((D_[:,1:]>1e-4)&(D_[:,1:]<1.75*Z[:,None])).sum(1); keep=near>=np.where((A_[:,1]>.15)&(A_[:,1]<.62)&(A_[:,0]>.15)&(A_[:,2]<.30),4,3)      # tidier edge at the hind ankle
        acc,accs,accv=[[x for x,k_ in zip(L_,keep) if k_] for L_ in(acc,accs,accv)]
    A_=np.array(acc); Z=np.array(accs); full=np.vstack([A_,A_*[-1,1,1]]); K=cKDTree(full); D_,I_=K.query(A_,k=14); nb=(D_<2.3*Z[:,None])&(D_>1e-4); m_=len(A_)
    off=np.array([np.linalg.norm(full[I_[i][nb[i]]].mean(0)-A_[i])/Z[i] if nb[i].any() else 1. for i in range(m_)])
    edge=np.interp(off,[.30,.85],[0.,1.]); E2=np.r_[edge,edge]; edge=np.maximum(edge,[np.where(nb[i],E2[I_[i]],0).max()*.45 for i in range(m_)])
    for X,t,z_,e_ in zip(acc,accv,accs,edge): make(X,t,z_*(1-.42*e_))
    V,F,U,M_,W_,I_=P.get(); n=30; m=len(V)//n; Q=Part(); f0=[tuple(i for i in q) for q in F[:20]]
    for i in range(m):
        v=V[i*n:(i+1)*n]; f=[tuple(a-i*n for a in q) for q in F[i*20:(i+1)*20]]; u=U[i*n:(i+1)*n]; Q.add(v,f,u,0,None)
        if v[:,0].mean()>.004: Q.add(v*[-1,1,1],[q[::-1] for q in f],u,0,None)
    print('scales',Q.k); return Q
# ------------------------------------------------------------------ eyes
GAZE=nz(np.array([.13,-1.,.0]))
def frame(d):
    d=nz(np.array(d,float)); x=nz(np.cross(d,[0,0,1.])); return x*(1 if x[0]>0 else -1),nz(np.cross(x,d))*np.sign(np.cross(x,d)[2]),d
def eyes():
    P=Part(); x,u,d=frame(GAZE); v=[EYE+d*ER];uv=[(.5,.5)]; R=22;SG=40
    for i in range(1,R):
        a=np.pi*i/R
        for j in range(SG): b=2*np.pi*j/SG; v.append(EYE+ER*(d*np.cos(a)+(x*np.cos(b)+u*np.sin(b))*np.sin(a))); uv.append((.5+.5*i/R*np.cos(b),.5+.5*i/R*np.sin(b)))
    v.append(EYE-d*ER);uv.append((1,.5)); f=[(0,1+j,1+(j+1)%SG) for j in range(SG)]
    for i in range(R-2): f+=[(1+i*SG+j,1+(i+1)*SG+j,1+(i+1)*SG+(j+1)%SG,1+i*SG+(j+1)%SG) for j in range(SG)]
    k=len(v)-1; b=1+(R-2)*SG; f+=[(b+j,k,b+(j+1)%SG) for j in range(SG)]
    P.add(v,f,uv,0,{'eye.L':1.}); n=P.n; P.mirror(); P.uv[-1]=P.uv[-1].copy(); P.uv[-1][:,0]=1-P.uv[-1][:,0]; return P   # keeps catch-lights on the same screen side
UPE,LOE=44,-54
def lids():
    P=Part(); x,u,d=frame(EYED)
    def pt(psi,chi,r): return EYE+r*(x*np.sin(chi)+(d*np.cos(psi)+u*np.sin(psi))*np.cos(chi))
    for nm,e0,e1,w in(('up',UPE,128,'lid_up.L'),('lo',LOE,-125,'lid_lo.L')):
        ps=np.radians(np.linspace(e0,e1,12)); cs=np.radians(np.linspace(-84,84,25)); V=[];UV=[]
        rows=[(ps[0],ER+.0022)]+[(p,ER+.0078) for p in ps]
        for a,(p,r) in enumerate(rows):
            for c in cs: V.append(pt(p,c,r)); UV.append((.5+c/3.2,a/12))
        n=25; f=[(a*n+j,a*n+j+1,(a+1)*n+j+1,(a+1)*n+j) for a in range(12) for j in range(n-1)]; f=f if nm=='up' else [q[::-1] for q in f]      # face away from the eyeball
        P.add(V,f,UV,0,{w:1.})
        if nm=='up':
            c=np.radians(np.linspace(-47,47,33)); t=np.linspace(0,1,33); Lr=np.array([pt(ps[0]+np.radians(.5),k,ER+.0125) for k in c]); r=.0105*np.sin(np.pi*np.clip(t*.93+.05,0,1))**.7+.001
            v,f,uv=sweep(Lr,r,r*.62,ref=tuple(d),seg=8,cap0=True); P.add(v,f,uv,1,{w:1.})
    return P.mirror()
def brows(g):
    P=Part(); t=np.linspace(0,1,15); x=.090+.215*t; z=.246+.054*np.sin(np.pi*(t*.66+.26))-.028*t; O=H+np.stack([x*.75,0*x-.05,z],1); D=np.stack([x*.25,0*x-.25,0*x],1); D=nz(D)
    k=g.ray(O,D,.6); X=O+D*k[:,None]; X=X+g.grad(X)*.003; r=.0150*np.sin(np.pi*np.clip(.10+t*.90,0,1))**.75+.0012
    v,f,uv=sweep(X,r,r*.55,ref=tuple(g.grad(X[7:8])[0]),seg=10,cap0=True); P.add(v,f,uv,0,{'brow.L':1.})
    for i,L in((5,.046),(8,.056),(11,.052)):
        n=g.grad(X[i:i+1])[0]; d=nz(X[i+2]-X[i]); up=np.cross(n,d); up=up*np.sign(up[2]); v,f,uv=blade(X[i]+up*.004,d+up*.75+n*.12,L,.014,.007,curl=-up*.10+d*.1,side=n,n=8,seg=6,base=.7); P.add(v,f,uv,0,{'brow.L':1.})
    return P.mirror()
def tongue():
    P=Part(); s=np.linspace(0,1,16); y=-.12-.42*s; pr=np.sin(np.pi*np.clip(.18+.755*s,0,1))**.5
    base=np.array([float(mouth_z(np.array([[0.15,q,0]]))[0]) for q in y])-.024; lo=base-.014*pr
    # the crown reaches just above the parted lips, so nobody can look sideways through the closed mouth
    top=np.interp(-y,[.24,.31,.35,.39,.43,.47,.51,.54],[0,-.1445,-.159,-.171,-.179,-.182,-.1845,-.1855]); top=np.where(y>-.31,np.interp(-y,[.12,.31],[0,1])*(np.interp(.31,-y,base)*0-.1445-np.interp(.31,-y,base+.014*pr))+base+.014*pr,top)
    v,f,uv=sweep(H+np.stack([0*y,y,(top+lo)/2],1),.102*pr,(top-lo)/2,seg=14,cap0=True); P.add(v,f,uv,0,{'tongue':1.}); return P
