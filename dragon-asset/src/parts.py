"""Hard-surface / accessory geometry generated against the sculpted surface. Pure numpy."""
import hashlib,os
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

class Skin:
    """the finished body mesh (what build.py loads), for parts that must meet the real skin and not just the sculpt grid"""
    def __init__(s,path=None):
        import os,bpy; from mathutils.bvhtree import BVHTree; import scipy.sparse as sp
        q=np.load(path or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data','body_quads.npz')); v=q['v'].copy(); s.key=hashlib.md5(q['v'].tobytes()).hexdigest(); lo,top=v[:,2].min(),.06; k=v[:,2]<top
        if lo<0: v[k,2]=(v[k,2]-lo)/(top-lo)*top      # same flat soles as base.py
        F=[[int(i) for i in f if i>=0] for f in q['f']]; s.v=v; s.t=BVHTree.FromPolygons(v.tolist(),[(f[0],f[i],f[i+1]) for f in F for i in range(1,len(f)-1)])
        e=np.array([(f[i],f[i-1]) for f in F for i in range(len(f))]); A=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(len(v),)*2).tocsr(); A.data[:]=1; s.A=sp.diags(1/np.asarray(A.sum(1)).ravel())@A
    def gap(s,p):
        """signed distance to the skin, positive outside"""
        o=np.empty(len(p))
        for i,x in enumerate(np.asarray(p).tolist()): h,n,_,d=s.t.find_nearest(x); o[i]=d if sum((x[k]-h[k])*n[k] for k in range(3))>=0 else -d
        return o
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
        v,f,uv=sweep(P,a,ref=ref,seg=16,**k); n=len(P); ws=[wf(min(i//16,n-1)/(n-1)) for i in range(len(v))]
        if k.get('cap0'): ws[-1]=wf(0.)      # start-cap centre is appended last
        B.add(v,f,uv,0,ws)
    j=lambda s,a,b:mixw(a,b,float(ss((s-.0)/1.)))
    U,F={'wing_upper.L':1.},{'wing_fore.L':1.}
    s=np.linspace(0,1,17); tube(bez([S-[.05,.02,.05],(S+E_)/2+[-.03,.0,.05],E_],17),.047-.012*s+.008*np.exp(-((s-1)/.1)**2),lambda t:mixw(U,F,float(ss((t-.88)/.24))),cap0=True)
    tube(bez([E_,(E_+W)/2+[-.03,.02,.04],W],17),.036-.008*s+.012*np.exp(-((s-1)/.12)**2),lambda t:mixw(U,F,float(ss((t+.12)/.24))),cap0=True)
    curves=[]
    for i,c in enumerate(FING):
        P=bez(c,49); s=np.linspace(0,1,49); r=(.021-.0145*s+.0055*(np.exp(-((s-.36)/.045)**2)+np.exp(-((s-.68)/.04)**2)))*(1.1 if i==0 else 1)
        tube(P,r,lambda t,i=i:chainw(fingn(i),t),cap0=True)
    # little hooked claws: wing thumb + finger tips
    v,f,uv=blade(W+[0,-.01,.02],(.05,-.55,1),.12,.022,.019,curl=(0,-.5,-.25),base=.95); B.add(v,f,uv,1,F)
    sides=[(bez(c,60),fingn(i)) for i,c in enumerate(FING)]+[(bez(TERT,60),['wing_tert_1.L','wing_tert_2.L']),(bez(ROOTB,60),['spine'])]
    nt=16; V=[];Fc=[];UV=[];Ws=[]; idx={}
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
        Q=[b,(b+b+np.array(t))/2+np.array(k),b+np.array(t)]; C.append(bez(Q,14)); P=bez(Q,27); s=np.linspace(0,1,27)
        P2=np.vstack([[b-np.array([.05,0,0])],P]); v,f,uv=sweep(P2,np.r_[.024,.022-.0165*s],ref=(0,1,0),seg=14); B.add(v,f,uv,0,[wf(max(0,min(i//14,27)-1)/26) for i in range(len(v))])
    nt=14;ns=10;V=[];UV=[];Ws=[];idx={};Fc=[]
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
    P_=Part(); s=np.r_[np.linspace(0,.88,53),.88+.12*np.sin(np.radians(np.linspace(0,86,12)[1:]))]; s=np.round(s*4e3)/4e3      # rings of the round tip lie at equal angles, or the tip gets a corner
    P=bez([H+np.array(q) for q in[(.185,.09,.28),(.225,.17,.53),(.40,.38,.52),(.53,.37,.74)]],4001)[np.round(s*4e3).astype(int)]
    r=(.122*(1-s)+.046*s)*(1+.021*np.sin(s*np.pi*2*13)*np.clip((.80-s)/.45,0,1)*ss(s/.06)); r=r*np.sqrt(1-(np.maximum(s-.88,0)/.1202)**2)
    v,f,uv=sweep(P,r,seg=20,cap0=True); uv[:1280,1]=.02+.96*np.repeat(s,20); v[1280]=P[-1]; P_.add(v,f,uv,0,{'head':1.}); return P_.mirror()
def spine_blade(P,p,d,L,w,t,curl,side=(1,0,0),n=9,seg=12,w8=None):
    v,f,uv=blade(p,d,L,w,t,curl=curl,side=side,n=n,seg=seg)
    o=[0,6,1,5,7,11,3,9] if seg==12 else list(range(0,16,2)); o+=[i for i in range(len(v)) if i not in o]      # rig.py places a spike by its first 8 vertices: keep them centred on the root
    r=np.argsort(o); P.add(v[o],[tuple(r[i] for i in q) for q in f],uv[o],0,w8)
def spikes(g):
    P=Part(); h=lambda y,z=.0:g.ray(H+[0,y,.0],[0,0,1.],.8)[0]; hd={'head':1.}
    # crest: locks fan out from upright to swept back, so each tip stands clear of the lock behind it
    for y,L,w,dy,cy,cz in[(-.165,.190,.046,.42,.42,.05),(-.085,.295,.060,.62,.46,.05),(.015,.345,.068,.92,.44,.10),(.125,.300,.064,1.35,.36,.10),(.225,.225,.052,2.1,.25,.02)]:
        spine_blade(P,H+[0,y,h(y)-.030],(0,dy,1),L,w,.030,(0,cy,cz),n=16,seg=16,w8=hd)
    for x,y,L,o_ in[(.078,-.055,.20,.45),(.098,.065,.24,.42)]:
        for sg in(1,-1):
            o=H+[sg*x,y,0]; p=o+[0,0,g.ray(o,[0,0,1.],.8)[0]-.040]; spine_blade(P,p,(sg*o_,.85 if y<0 else 1.35,1),L,.046,.024,(sg*.12,.38,.10),n=14,seg=16,w8=hd)
    # cheek ruff
    for a,L in[(8,.15),(-18,.21),(-44,.20)]:      # any lower and the spike lands on the neck instead of the jaw
        for sg in(1,-1):
            r=np.radians(a); o=H+[0,.165-.02*(a<-40),-.10]; d=np.array([sg*np.cos(r),0,np.sin(r)]); p=o+d*(g.ray(o,d,.7)[0]-.055)
            spine_blade(P,p,(sg*1.05*np.cos(r),1,.5*np.sin(r)-.05),L+.035,.044,.018,(sg*.3,0,-.1),side=d,n=12,w8=hd)
    # dorsal line: neck, back, tail
    ax=[np.array(x[:3]) for x in NECK[::-1]]+[np.array([0,.05,.66])]+[np.array(x[:3]) for x in TAIL]; ax=catmull(ax,14); 
    L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(ax,axis=0),axis=1))]; T=nz(np.gradient(ax,axis=0)); s=.13
    while s<L[-1]-.10:
        o=np.array([np.interp(s,L,ax[:,k]) for k in range(3)]); t=nz(np.array([np.interp(s,L,T[:,k]) for k in range(3)])); d=np.cross([1,0,0],t); d=nz(d*(1 if d[1]*.5+d[2]>0 else -1))
        u=s/L[-1]; sz=.075+.030*np.sin(np.pi*min(1,u*1.25))-.030*max(0,(u-.6)/.4); k=g.ray(o,d,.6)[0]
        spine_blade(P,o+d*(k-.014),d+t*.85,sz*1.25,sz*.42,sz*.19,t*.35); s+=sz*1.18
    return P
def tailtip():
    """small bat-like fin: a cupped fan of ribs with skin between them, one closed solid"""
    P=Part(); p=np.array(TAIL[-1][:3]); d=nz(np.array([0,.92,.30])); n=np.array([0,-d[2],d[1]]); c0=p-d*.045
    ang=np.radians([-100,-66,-33,0,33,66,100]); Lr=np.array([.17,.265,.345,.405,.345,.265,.17]); sub=[0,.07,.18,.32,.5,.68,.82,.93]; J=np.array([.03,.10,.17,.25,.34,.44,.54,.64,.74,.83,.905,.96,.988,1.])
    col=[(-1,0.)]+[(k,t) for k in range(6) for t in sub]+[(5,1.),(6,0.)]; top=[];bot=[];UV=[]
    for k,t in col:
        rib=k<0 or k>5; a=(ang[0]-.055 if k<0 else ang[6]+.055) if rib else ang[k]*(1-t)+ang[k+1]*t
        L=Lr[0]*.90 if rib else (Lr[k]*(1-t)+Lr[k+1]*t)*(1-.25*np.sin(np.pi*t)**.75)
        for j in J:
            r=j*L; l=r*np.sin(a); q=c0+d*r*np.cos(a)+np.array([1.,0,0])*l*.86+n*(.72*(np.sqrt(l*l+.035**2)-.035)+.62*r*r)
            dist=r*(9 if rib else min(t*(ang[k+1]-ang[k]),(1-t)*(ang[k+1]-ang[k]))); b=np.exp(-(dist/.0085)**2)
            h=(.0032+.0075*b*(1-.62*j)+.017*np.exp(-(r/.055)**2))*np.sqrt(max(0,1-max(0,(j-.86)/.14)**2)); h*=0 if rib or j<.05 or j==1 else 1
            e=nz(np.array([-.72*np.sign(l)*min(1,abs(l)/.035),0,0])+n-d*1.1*r); top.append(q+e*h); bot.append(q-e*h); UV.append((.25 if rib else .25-.15*np.sin(np.pi*t)**.6,min(.93,.04+.90*j*(1-.10*b))))
    R=len(J); C=len(col); idx=np.arange(C*R).reshape(C,R); V=list(top); U=list(UV); ib=idx.copy()
    for c in range(1,C-1):
        for j in range(1,R-1): ib[c,j]=len(V); V.append(bot[idx[c,j]]); U.append(UV[idx[c,j]])      # border vertices are shared by both sides
    f=[(I[c,j],I[c+1,j],I[c+1,j+1],I[c,j+1])[::s_] for I,s_ in((idx,1),(ib,-1)) for c in range(C-1) for j in range(R-1)]
    P.add(V,f,U,0,{'tail7':1.}); return P
def claws(sk):
    """claws with a rounded cuticle roll that follows the line where the horn leaves the skin of the toe"""
    P=Part(); seg=28; th=np.arange(seg)/seg*2*np.pi; c_,s_=np.cos(th),np.sin(th)
    for T,b,k in((FT,'foretoe',1),(HT,'hindtoe',1.08)):
        for i,(o,kn,t) in enumerate(T):
            d=nz((t-kn)*[1,1,0]); p=t-d*.012*k+[0,0,.004]; dd=nz(d+[0,0,-.12]); L=.108*k; U=nz(np.cross(dd,[0,0,1.])); W=np.cross(U,dd)
            def at(s,off=0.):      # s, off: one value per column
                pr=np.where(s<.3,.92+.08*np.sin(np.clip(s,-.3,.3)/.3*np.pi/2),np.cos((np.maximum(s,.3)-.3)/.7*np.pi/2)**.80); pr=np.maximum(pr,.045)
                q=p+np.outer(s*L,dd)+np.outer(np.maximum(s,0)**2*L*-.32,[0,0,1.])+np.outer((.0235*k*pr+off)*c_,U)+np.outer((.0265*k*pr+off)*s_,W); q[:,2]=np.maximum(q[:,2],.002); return q
            S_=np.linspace(-.25,.62,60); G=np.stack([sk.gap(at(np.full(seg,x))) for x in S_]); se=np.array([S_[np.where(G[:,j]<0)[0].max()] if (G[:,j]<0).any() else -.05 for j in range(seg)])
            H_=np.stack([1+0*th,c_,s_],1); se=np.clip(se,-.12,.40); fit=H_@np.linalg.lstsq(H_,se,rcond=None)[0]; se=fit+max(0,np.sort(se-fit)[-3])+.008      # one smooth ring, just clear of the skin all around
            se=np.clip(se,-.1,.5); mm=.001/L; rows=[(-24,-.0045),(-6,-.0004),(-3,.0007),(0,.0013),(3,.0014),(6,.0010),(9,.0004),(12,0.)]
            R=[at(se+a*mm,o_) for a,o_ in rows]; s0=se+12*mm; vs=[s0*0+.60+.006*q for q in range(8)]      # upper part of the horn map: rings only at the root, polished tip
            for q in np.linspace(0,1,9)[1:]: s=s0+(1-s0)*q**.9; R.append(at(s)); vs.append(.65+.33*q+0*s0)
            n=len(R); v=np.vstack(R+[at(np.ones(seg)).mean(0)[None]+nz(dd+[0,0,-.64])*.0014*k,R[0].mean(0)[None]]); uv=[(j/seg if j<=seg/2 else 1-j/seg,vs[r][j]) for r in range(n) for j in range(seg)]+[(.25,.995),(.25,.005)]
            f=[(r*seg+j,r*seg+(j+1)%seg,(r+1)*seg+(j+1)%seg,(r+1)*seg+j) for r in range(n-1) for j in range(seg)]+[((n-1)*seg+j,(n-1)*seg+(j+1)%seg,n*seg) for j in range(seg)]+[((j+1)%seg,j,n*seg+1) for j in range(seg)]
            f=f if np.einsum('ij,ij->',v[[q[0] for q in f]]-v.mean(0),np.cross(v[[q[1] for q in f]]-v[[q[0] for q in f]],v[[q[2] for q in f]]-v[[q[0] for q in f]]))>0 else [q[::-1] for q in f]
            v[:,2]=np.maximum(v[:,2],.002); P.add(v,f,uv,0,{f'{b}{i+1}.L':1.})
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
# where the skin folds hard while walking, running, jumping or sitting (cm, left side): scales lie almost flat there instead of being swallowed
CREASE=np.array([20,27,29,20,46,32,21,23,29,21,51,33,22,25,26,22,29,26,23,8,46,23,18,28,23,21,27,24,-2,49,24,15,31,24,23,24,24,45,29,24,56,36,25,2,49,25,19,25,25,49,30,26,0,52,26,8,50,26,12,46,26,13,34,26,15,27,26,26,22,27,-5,52,27,4,53,27,22,22,27,53,32,27,60,39,28,-3,56,28,3,67,28,9,54,28,12,30,28,12,70,28,13,50,29,-33,40,29,-13,34,29,-4,64,29,18,23,29,24,20,30,-33,44,30,-8,46,30,11,34,30,13,27,30,13,65,31,-8,42,31,-8,51,31,11,38,31,17,69,31,20,21,31,50,31,31,52,25,31,57,36,32,11,30,32,15,24,33,-34,33,33,-33,48,33,-10,37,33,-10,55,33,13,42,33,17,23,34,-8,46,34,11,34,34,12,27,34,25,19,34,52,34,34,59,40,35,-33,36,35,-33,53,35,-32,44,35,20,21,36,-10,50,36,-9,41,36,11,31,36,15,25,36,22,20,36,48,32,36,53,38,37,-18,27,37,27,19,37,51,25,38,-13,54,38,13,28,38,18,23,38,25,20,38,47,27,38,48,35,39,-10,45,39,44,31,40,12,34,40,22,22,41,-15,38,41,-13,49,41,27,22,41,44,26,42,15,30,43,24,24,44,19,27,44,23,26,9999,9999,9999]).reshape(-1,3)/100
# ... and none at all where a scale would bridge the two sides of a fold and lift off
DROP=np.array([24,23,24,25,49,30,27,1,72,27,53,32,27,60,39,33,-10,55,34,59,40,36,48,32,9999,9999,9999]).reshape(-1,3)/100
# measured on the finished rig in every action, in mm. shortcut: these spots fit this scale layout only, measure again after changing it
DROP=np.vstack([DROP,np.array([310,-337,366,292,-343,333,313,-354,302,305,564,357,217,402,290,369,-117,374,203,457,321,314,503,312,263,474,242,330,-331,400,289,-60,594,297,-78,464,258,-70,477,238,272,236,238,564,360,292,-77,551,67,64,932,402,160,256,417,200,242,309,269,186,180,549,367]).reshape(-1,3)/1000])
# lone scales left standing on bare skin once their neighbours are gone
DROP=np.vstack([DROP,np.array([264,503,216,352,269,155,280,296,154,179,380,321,247,452,209,315,516,248,273,290,197,14,600,341]).reshape(-1,3)/1000])
PLAIN=np.array([[.275,-.344,.311],[.042,-.048,1.057]])      # two spots where a move folds the skin over a scale's root: a steep root sinks too far there
LAYOUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data','scale_layout.npz')
def scales(g,platev,sk):
    """individually modelled shingle scales on staggered rings, snapped to the surface"""
    from scipy.spatial import cKDTree
    pt=cKDTree(platev); ch=[]
    sp=lambda pts,n=8:catmull([np.array(p[:3]) for p in pts],n)
    fl=[FL[k] for k in('shoulder','elbow','wrist')]; h,kn,hk=[np.array(HL[k]) for k in('hip','knee','hock')]
    body=[(0,-.42,.92),(0,-.22,.80),(0,.05,.66),(0,.30,.64),(0,.52,.60)]
    ch.append(('fore',sp([np.array(fl[0])+[0,0,.13],fl[0],fl[1],fl[2],np.array(fl[2])-[0,.02,.035]]),13,None,(1,0,0),112,.0))
    ch.append(('hind',sp([h+[.0,.10,.20],h+[.03,0,0],kn,(kn+hk)/2]),17,None,(1,0,0),158,.0))
    ch.append(('hock',sp([(kn+hk)/2,hk,hk+[0,-.06,-.05]]),11,None,(1,0,0),150,.0))
    ch.append(('tail',sp(TAIL),16,None,(0,0,1),128,.0)); ch.append(('body',sp(body),26,None,(0,0,1),94,.0)); ch.append(('neck',sp(NECK[::-1]),17,None,(0,1,0),106,.0))
    ch.append(('skull',sp([H+[0,.02,-.02],H+[0,.24,-.08],H+[0,.34,-.17],H+[0,.33,-.24]],10),40,None,(0,0,1),122,.0))
    P=Part(); acc=[]; accs=[]; accv=[]
    def put(X,t,size): acc.append(np.array(X,float)); accs.append(float(size)); accv.append(np.array(t,float))
    joints=np.array([FL['shoulder'],HL['hip'],HL['knee'],HL['hock'],FL['elbow'],[0.,-.30,.95],[0,-.46,1.22]])
    foot=lambda y: np.interp(y,[.315,.56],[.255,.165])      # top edge of the bare hind foot: slopes down from the front of the ankle to the heel
    def bare_hind(X):      # ... but the outer and front shin is scaled down to just above the ankle crease, so the leg does not look cut off at the thigh
        v=(X-kn)[:,1:]; w=(hk-kn)[1:]; return (X[:,1]>.15)&(X[:,1]<.62)&(X[:,0]>.15)&(X[:,2]<foot(X[:,1]))&(v@w/(w@w)>.60)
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
                if (nm=='fore' and X[2]<.245 and X[1]>-.26) or (nm in('hind','hock') and bare_hind(X[None])[0]): continue      # ankles crease here: scales would vanish and reappear in plain view, so the bare foot starts a little higher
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
    q=q[~(((q[:,1]<0)&(q[:,1]>-.26)&(q[:,2]<.245)&(q[:,0]>.15))|bare_hind(q))]      # no fillers in the bare ankle zone either
    for lim_ in(1.0,.86,.74,.68):
        for _ in range(250):
            A_=np.array(acc); Z=np.array(accs); full=np.vstack([A_,A_*[-1,1,1]]); Z2=np.r_[Z,Z]; T2=np.vstack([np.array(accv),np.array(accv)*[-1,1,1]]); K=cKDTree(full); D_,I_=K.query(q,k=9); loc=Z2[I_].mean(1)
            c_=np.where((D_[:,0]>lim_*loc)&(D_[:,4]<loc*2.2)&(np.linalg.norm(full[I_[:,:6]].mean(1)-q,axis=1)<loc*.72)&(pt.query(q)[0]>.03)&(np.linalg.norm(q-S,axis=1)>.085)&(np.linalg.norm(q-(S+E_)/2,axis=1)>.12))[0]
            if not len(c_): break
            # place several well separated fillers per pass
            done=[]
            for i in c_[np.argsort(-D_[c_,0]/loc[c_])]:
                if all(np.linalg.norm(q[i]-q[j])>loc[i]*1.6 for j in done): done.append(i); put(q[i],nz(T2[I_[i,:6]].mean(0)),loc[i]*.95)
    # ---- turn the seeds into even staggered rows over the whole body
    # fields on the skin: flow direction, scale size, and how far inside the scaled area a point lies
    B=sk.v; A_=np.array(acc); Z=np.array(accs); full=np.vstack([A_,A_*[-1,1,1]]); Tf=np.vstack([np.array(accv),np.array(accv)*[-1,1,1]]); Zf=np.r_[Z,Z]; K=cKDTree(full)
    N=g.grad(B); D_,I_=K.query(B,k=8); w=np.exp(-(D_/.05)**2)+1e-9; w/=w.sum(1,keepdims=True); tan=lambda t,n:nz(t-n*(t*n).sum(1,keepdims=True)); F=tan((Tf[I_]*w[...,None]).sum(1),N); Sz=(Zf[I_]*w).sum(1)
    cov=(D_[:,0]<.78*Zf[I_[:,0]]).astype(float)
    a_=np.abs(B)*[1,0,0]+B*[0,1,1]; w_=a_-S; ax_=E_-S; dw=np.linalg.norm(w_-np.clip(w_@ax_/(ax_@ax_),0,1)[:,None]*ax_,axis=1)      # keep the bare areas bare: wing root, ankles, belly armour
    cov[(dw<.085)|(np.linalg.norm(w_,axis=1)<.095)|((a_[:,1]<0)&(a_[:,1]>-.26)&(a_[:,2]<.245)&(a_[:,0]>.15))|bare_hind(a_)|(pt.query(B)[0]<.028)|(B[:,2]<.085)]=0
    for _ in range(45): F=tan(.4*F+.6*(sk.A@F),N); Sz=.4*Sz+.6*(sk.A@Sz)
    for _ in range(8): cov=.4*cov+.6*(sk.A@cov)
    bare=B[cov<.5]; dep=np.where(cov<.5,0,cKDTree(bare).query(B)[0]); 
    for _ in range(3): dep=.4*dep+.6*(sk.A@dep)
    KB=cKDTree(B)
    def field(X):
        D,I=KB.query(X,k=4); w=1/(D+.002); w/=w.sum(1,keepdims=True); n=g.grad(X); return tan((F[I]*w[...,None]).sum(1),n),n,DENS*(Sz[I]*w).sum(1),(dep[I]*w).sum(1)
    ROW=.84; DENS=.955; LAT=np.array([(1,0),(-1,0),(.5,1),(-.5,1),(.5,-1),(-.5,-1)],float)
    def near(X,k=10,fl=None):
        """neighbours of the left-half points among both halves, in units of the local lattice: (offsets, valid)"""
        m=len(X); Fu=np.vstack([X,X*[-1,1,1]]); t,n,z,_=fl or field(X); u=np.cross(n,t); D,I=cKDTree(Fu).query(X,k=k); J_=I%m; own=(I==np.arange(m)[:,None])|((I==np.arange(m)[:,None]+m)&(X[:,:1]<1e-4)); s_=(z[:,None]+z[J_])/2; d=Fu[I]-X[:,None]
        return np.stack([(d*u[:,None]).sum(-1)/s_,(d*t[:,None]).sum(-1)/(s_*ROW)],-1),~own&(D<1.9*s_),t,u,z,J_
    def settle(X,its,lat,rate=.5):
        """lat: 0 = only push crowded neighbours apart, 1 = also pull everyone onto the staggered row pattern"""
        for _ in range(its):
            q,ok,t,u,z,_=near(X); e=q[:,:,None]-LAT; k=(e**2).sum(-1).argmin(-1); e=np.take_along_axis(e,k[...,None,None],2)[:,:,0]; r=np.hypot(q[...,0],q[...,1]*ROW)
            w=ok*np.exp(-((e**2).sum(-1)/.09))*(r<1.5); mv=lat*(e*w[...,None]).sum(1)/np.maximum(w.sum(1,keepdims=True),3.); p=ok*np.clip(.98-r,0,1)/np.maximum(r,.05); mv=mv-(1-.6*lat)*(q*p[...,None]).sum(1)*.6
            X=g.project(X+rate*z[:,None]*(u*mv[:,:1]+t*mv[:,1:]*ROW),2); a=X[:,0]/z; X[:,0]=np.where(a<.25,0,np.where(a<.5,.5*z,X[:,0]))
        return X
    def layout():
        inside=np.where((cov>.5)&(B[:,0]>-1e-3))[0]; X=A_.copy(); X[:,0]=np.abs(X[:,0])
        for rnd in range(22):
            X=settle(X,16,np.interp(rnd,[0,8,14,22],[0,1,1,.7])); q,ok,t,u,z,J_=near(X); r=np.where(ok,np.hypot(q[...,0],q[...,1]*ROW),9)      # merge crowded points
            dead=np.zeros(len(X),bool)
            for i in np.argsort(r.min(1)):
                c=r[i].argmin()
                if r[i,c]<.64 and not dead[i] and not dead[J_[i,c]] and J_[i,c]!=i: dead[i]=True
            X=X[~dead&(field(X)[3]>.002)]
            if rnd<21:      # and fill the holes
                b=B[inside]; tb,nb_,zb,_=field(b); D,I=cKDTree(np.vstack([X,X*[-1,1,1]])).query(b,k=1); h=D/zb; c=np.where(h>(.76 if rnd<12 else .70))[0]; new=[]
                for i in c[np.argsort(-h[c])]:
                    if all(np.linalg.norm(b[i]-y)>1.1*zb[i] for y in new): new.append(b[i])
                if new: X=np.vstack([X,np.abs(np.array(new))*[1,0,0]+np.array(new)*[0,1,1]])
        for h_ in(.70,.66,.66,0):      # last small gaps
            X=settle(X,8,.6,.4); b=B[inside]; zb=field(b)[2]; h=cKDTree(np.vstack([X,X*[-1,1,1]])).query(b)[0]/zb; new=[]
            for i in np.argsort(-h):
                if h_ and h[i]>h_ and all(np.linalg.norm(b[i]-y)>1.1*zb[i] for y in new): new.append(b[i])
            if new: X=np.vstack([X,np.array(new)])
        return X
    # the search above reacts to rounding differences in the sculpt, so its result is stored for this body mesh; DROP and CREASE belong to it.
    # After changing anything the search uses, delete the file.
    c=np.load(LAYOUT) if os.path.exists(LAYOUT) else None
    # direction, size and border distance are stored too: they come from the same search, and a change at the paws would otherwise move scales at the neck
    if c is None: X=layout(); fl=field(X); np.savez_compressed(LAYOUT,X=X,t=fl[0],z=fl[2],dp=fl[3],key=sk.key); print('NEW scale layout: DROP, CREASE and PLAIN were measured on the old one, measure them again')
    else:
        assert str(c['key'])==sk.key,'the body mesh changed, so the stored scale layout no longer fits it: delete data/scale_layout.npz to search a new one'
        X=c['X']; fl=(c['t'],g.grad(X),c['z'],c['dp']); assert all(np.linalg.norm(X-p_,axis=1).min()<.004 for p_ in PLAIN),'a PLAIN spot has no scale'
    q,ok,t,u,z,J_=near(X,fl=fl); r=np.where(ok,np.hypot(q[...,0],q[...,1]*ROW),9); e=np.linalg.norm(q[:,:,None]-LAT,axis=-1).min(-1); e=np.where(ok&(np.hypot(q[...,0],q[...,1])<1.4),e,np.nan)[dep[KB.query(X)[1]]>.06]
    print('scale spacing p1 p5 p50 p95',np.round(np.percentile(r.min(1),[1,5,50,95]),2),'lattice error p50 p90',np.round(np.nanpercentile(np.nanmean(e,1),[50,90]),3),'points',len(X))
    Q=Part(); joints=np.array([FL['shoulder'],HL['hip'],HL['knee'],HL['hock'],FL['elbow'],[0.,-.30,.95],[0,-.46,1.22]])
    #            root ........................................ tip, lip
    vv=np.array([-.58,-.28,.05,.36,.58,.70,.735]); hw=np.array([.34,.56,.585,.525,.42,.325,.31]); bow=np.array([-.20,-.05,.04,.10,.19,.25,.265]); ht=np.array([-.035,.040,.075,.097,.102,.072,-.075])
    ROOT=np.array([[.12,-.08,0,0,0,0,0],[-.040,.014,0,0,0,0,0],[-.10,-.17,0,0,0,0,0]])      # how an exposed root differs: position, height, roundness
    cc=np.array([-1,-.86,-.5,0,.5,.86,1]); co_=np.array([-1.,-.60,0,.60,1.]); t,n,z,dp=fl; P=[]
    for i in range(len(X)):
        sz=z[i]/DENS; f_=float(ss(dp[i]/(1.45*sz))); 
        if f_<.12 or (r[i]<1.35).sum()<4: continue
        size=sz*(.52+.48*f_); ln=np.interp(np.linalg.norm(joints-X[i],axis=1).min(),[.16,.34],[.98,1.10]); c=cc if size>.052 else co_; R=6 if size>.030 else 5
        a=np.array([0,2,3,4,5,6]) if R==6 else np.array([0,2,3,4,6]); vg,cg=np.repeat(a,len(c)),np.tile(c,R); prof=1-.22*cg**2-.60*cg**6
        hc=np.linalg.norm(CREASE-X[i],axis=1).min(); hc=.0019+.012*float(ss((hc-.022)/.05)); pl=np.linalg.norm(PLAIN-X[i],axis=1).min()<.004; ex=0 if pl else 1-f_*min(1,hc/(.09*size)); hv,yv,bv=ht+ex*ROOT[1],vv+ex*ROOT[0],bow+ex*ROOT[2]      # a scale at the border or flattened beside a joint shows its root: it dives into the skin at a steep angle, a shallow one leaves a ragged line
        h=hv[vg]*np.where(hv[vg]>0,prof*(.40+.60*f_),1.)-pl*.014*(1-f_); y=(yv[vg]-bv[vg]*cg**2)*ln; edge=np.abs(cg)==1
        at_=g.project(X[i]+np.outer(cg*hw[vg]*size,u[i])+np.outer(y*size,t[i]),2).mean(0)
        if np.linalg.norm(DROP-at_,axis=1).min()<.016: continue
        V=np.stack([cg*hw[vg]*size,y*size,h*size],1); hc=np.linalg.norm(CREASE-at_,axis=1).min(); hc=.0019+.012*float(ss((hc-.022)/.05)); fd=ss((hc-.0019)/.004); V[:,2]=np.where(V[:,2]>0,fd*hc*V[:,2]/(V[:,2]**4+hc**4)**.25+(1-fd)*V[:,2]*min(1,hc/max(V[:,2].max(),1e-6)),V[:,2]); V[edge,2]=np.minimum(V[edge,2],-.0022); UV=np.stack([cg*.5+.5,np.interp(vv[vg],[-.58,.735],[0,1])],1)
        q=g.project(X[i]+np.outer(V[:,0],u[i])+np.outer(V[:,1],t[i]),3); nn=g.grad(q); q=q+nn*V[:,2:]
        for _ in range(2): q=q+nn*np.clip(V[:,2]-sk.gap(q),-.006,.006)[:,None]
        if X[i,0]<1e-4: q=(q+(q*[-1,1,1]).reshape(R,len(c),3)[:,::-1].reshape(-1,3))/2      # scales on the centre line are exactly symmetric
        m=len(c); f=[(r_*m+j,r_*m+j+1,(r_+1)*m+j+1,(r_+1)*m+j) for r_ in range(R-1) for j in range(m-1)]; k=f[len(f)//2]; f=f if np.cross(q[k[1]]-q[k[0]],q[k[2]]-q[k[0]])@n[i]>0 else [x[::-1] for x in f]
        Q.add(q,f,UV,0,None)
        if X[i,0]>1e-4: Q.add(q*[-1,1,1],[x[::-1] for x in f],UV,0,None)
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
    """from above the nose bridge over the eye and on around the side of the head, so they read as brows from the side too"""
    P=Part(); t=np.linspace(0,1,27); C=catmull(H+np.array([[.098,-.329,.283],[.138,-.321,.292],[.180,-.314,.290],[.223,-.313,.277],[.265,-.313,.262],[.303,-.300,.248],[.333,-.264,.239],[.347,-.214,.232],[.349,-.162,.224],[.350,-.120,.213]]),20)
    a=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]; X=g.project(np.stack([np.interp(t*a[-1],a,C[:,k]) for k in range(3)],1),12)
    e=np.clip(.18+t/.07,0,1)*(1-.9*t**9); X=X+g.grad(X)*(.003-.007*(1-e))[:,None]; r=(.0175*np.sin(np.pi*np.clip(.12+t**.75*.88,0,1))**.75+.0012)*e      # both ends run to a point and dip into the skin
    W=lambda t_: {'brow.L':1-BROW_HEAD*float(ss((t_-.55)/.45)),'head':BROW_HEAD*float(ss((t_-.55)/.45))}      # the skin at the outer end hardly moves with the brow, so that end mostly stays with the head
    v,f,uv=sweep(X,r,r*.55,ref=tuple(g.grad(X[11:12])[0]),seg=12,cap0=True); P.add(v,f,uv,0,[W(x) for x in t for _ in range(12)]+[W(1),W(0)])
    # tufts: short near the nose, longest past the middle, each leaning a little more outward
    for i,L,up_,w in((4,.040,.95,.011),(8,.054,.85,.013),(12,.066,.70,.014),(16,.064,.48,.014),(20,.052,.30,.0125)):
        n=g.grad(X[i:i+1])[0]; d=nz(X[i+2]-X[i]); up=np.cross(n,d); up=up*np.sign(up[2]); v,f,uv=blade(X[i]+up*.003,d+up*up_+n*.12,L,w,.0068,curl=up*.16+d*.22-n*.04,side=n,n=12,seg=10,base=.8 if i<15 else .35); v=v-g.grad(v)*np.clip(g.f(v)-.012,0,None)[:,None]*.85; P.add(v,f,uv,0,[W(t[i])]*len(v))      # the tips follow the round forehead, else they stand off its outline as loose flecks
    return P.mirror()
BROW_HEAD=.65
def tongue():
    P=Part(); s=np.linspace(0,1,16); y=-.12-.42*s; pr=np.sin(np.pi*np.clip(.18+.755*s,0,1))**.5
    base=np.array([float(mouth_z(np.array([[0.15,q,0]]))[0]) for q in y])-.024; lo=base-.014*pr
    # the crown reaches just above the parted lips, so nobody can look sideways through the closed mouth
    top=np.interp(-y,[.24,.31,.35,.39,.43,.47,.51,.54],[0,-.1445,-.159,-.171,-.179,-.182,-.1845,-.1855]); top=np.where(y>-.31,np.interp(-y,[.12,.31],[0,1])*(np.interp(.31,-y,base)*0-.1445-np.interp(.31,-y,base+.014*pr))+base+.014*pr,top)
    v,f,uv=sweep(H+np.stack([0*y,y,(top+lo)/2],1),.102*pr,(top-lo)/2,seg=14,cap0=True); P.add(v,f,uv,0,{'tongue':1.}); return P
