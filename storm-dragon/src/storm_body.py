"""Storm dragon from the neck down: chevron plates, pointed scales, crystal shards, claws, tail burst, wing crystals, lightning."""
import numpy as np
from scipy.spatial import cKDTree
from parts import Part,nz,bez,S,E_,W,FING,ROOTB,FT,HT,TAIL,NECK,FL,HL,CREASE,catmull
from sculpt import ss
from crystal import shard
Z=np.array([0,0,1.]); X_=np.array([1.,0,0]); A=lambda *v:np.array(v,float)
def lift(g,sk,p,h,its=4):
    """put points h above the real skin (the sculpt grid gives the smooth normal)"""
    q=g.project(p,4); n=g.grad(q); q=q+n*h[:,None]
    for _ in range(its): q=q+n*np.clip(h-sk.gap(q),-.006,.006)[:,None]
    for i in np.where(np.abs(sk.gap(q)-h)>.004)[0]: a,b,_,_=sk.t.find_nearest(q[i].tolist()); q[i]=np.array(a)+np.array(b)*h[i]      # in deep folds the grid and the skin differ: go to the nearest skin
    return q
def wing_dist(p):
    """distance to the arm bone of the wing on the same side"""
    q=np.atleast_2d(p)*1.; q[:,0]=abs(q[:,0]); q=q-S; d=E_-S; return np.linalg.norm(q-np.clip(q@d/(d@d),0,1)[:,None]*d,axis=1)
def poly(P,s):
    """points at the fractions s of the length of a polyline"""
    P=np.array(P,float); l=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; return np.stack([np.interp(np.asarray(s)*l[-1],l,P[:,k]) for k in range(P.shape[1])],-1)
# ------------------------------------------------------------------ plates and scales: pearl layout, new shape
QC=np.array([-1,-.93,-.80,-.66,-.50,-.34,-.18,-.035,0,.035,.18,.34,.50,.66,.80,.93,1])      # columns crowd at the middle, so the ridge stays sharp under smooth shading
def plates(g,sk,pearl,cnt=10):
    """the pearl plates as one continuous sheet, cut anew into fewer and larger plates"""
    v,_,_,_,_,isl=pearl['plates']; K=isl.max()+1; G=v.reshape(K,8,17,3)[:,1:5].reshape(-1,17,3); sg=(np.arange(K)[:,None]+[.10,.35,.62,.85]).ravel()      # row height in units of pearl plates
    G=np.concatenate([G[:1]*3-G[1:2]*2,G,G[-1:]*3-G[-2:-1]*2]); sg=np.r_[sg[0]*3-sg[1]*2,sg,sg[-1]*3-sg[-2]*2]      # a little further at both ends
    H=np.array([-.005,0,.002,.003,.0045,.006,.0075,.009,.0095,.0095,.0085,-.004]); rows=np.array([-.16,-.05,.10,.22,.35,.50,.65,.80,.92,.98,1.02,1.0]); M=len(rows); q0=np.linspace(-1,1,17); a=np.abs(QC); st=K/cnt; P=Part()
    f=[(i*17+j,(i+1)*17+j,(i+1)*17+j+1,i*17+j+1) for i in range(M-1) for j in range(16)]
    h=np.where(H[:,None]>0,H[:,None]*(1.25-.65*a)-.006*a**8,H[:,None]).ravel(); uv=np.stack([np.tile(QC*.5+.5,M),np.repeat(np.clip(rows,0,1),17)],1)
    for k in range(cnt):
        R=np.array([[[np.interp(x,sg,G[:,j,c]) for c in range(3)] for j in range(17)] for x in (k+rows)*st]); N=np.stack([np.stack([np.interp(QC,q0,y[:,c]) for c in range(3)],-1) for y in R]); t=nz(N[-2,8]-N[0,8]); N[...,0]*=np.interp(k,[2.5,4.5,6,7.5],[1,.86,.86,1])
        N=N+t*(np.interp(k,[0,4,6,9],[1.35,1.3,1.1,.9])*(.055-np.sqrt(N[...,0]**2+1e-6)))[...,None]                       # the same shift for every plate, so the V shapes stay nested
        x=lift(g,sk,N.reshape(-1,3),h); q=f[56]; o=np.cross(x[q[1]]-x[q[0]],x[q[2]]-x[q[0]])@g.grad(x[q[0]:q[0]+1])[0]; P.add(x,f if o>0 else [y[::-1] for y in f],uv,0,None)
    return P.get()
def big_scales(g,sk,axis,cnt,ref,ok,relief,plate):
    """large scales in staggered rings around a limb: list of (centre, vertices, faces, uv, size)"""
    a=catmull(axis,8); l=np.r_[0,np.cumsum(np.linalg.norm(np.diff(a,axis=0),axis=1))]; T=nz(np.gradient(a,axis=0)); s=0.; row=0; X=[];F=[];Z_=[]; R=lambda x,M:np.array([np.interp(x,l,M[:,k]) for k in range(3)]); pt=cKDTree(plate)
    while s<l[-1]:
        o,t=R(s,a),nz(R(s,T)); r0=nz(np.array(ref,float)-t*(np.array(ref,float)@t)); r1=np.cross(t,r0); th=(np.arange(cnt)+.5*(row%2))/cnt*2*np.pi; D=np.outer(np.cos(th),r0)+np.outer(np.sin(th),r1); k=g.ray(np.repeat(o[None],cnt,0),D,.6,120)
        size=np.clip(2*np.pi*np.nanmedian(k)/cnt,.05,.125)
        for d,x in zip(D,k):
            if np.isfinite(x) and x<1.6*np.nanmedian(k) and ok(o+d*x) and wing_dist(o+d*x)[0]>.10 and pt.query(o+d*x)[0]>.045: X.append(o+d*x); F.append(t); Z_.append(size)
        s+=size*.80; row+=1
    X,F,Z_=map(np.array,(X,F,Z_))
    for _ in range(25):      # push crowded ones apart
        d=X[:,None]-X[None]; r=np.linalg.norm(d,axis=-1)+1e-9; m=(Z_[:,None]+Z_[None])/2*.86; X=g.project(X+.25*(d/r[...,None]*np.clip(m-r,0,None)[...,None]).sum(1),2)
    keep=[]
    for i in range(len(X)):
        if all(np.linalg.norm(X[i]-X[j])>.55*Z_[i] for j in keep): keep.append(i)
    X,F,Z_=X[keep],F[keep],Z_[keep]; B=np.array([q for q in sk.v[sk.v[:,0]>.1] if ok(q)]); B=B[(wing_dist(B)>.10)&(pt.query(B)[0]>.045)]
    for _ in range(60):      # fill the holes the rays could not reach, such as the front of the knee
        d,i=cKDTree(X).query(B); q=d/Z_[i]; q[d>1.5*Z_[i]]=0; j=q.argmax()
        if q[j]<.74: break
        X,F,Z_=np.vstack([X,B[j]]),np.vstack([F,F[i[j]]]),np.r_[Z_,Z_[i[j]]]
    keep=range(len(X))
    c=np.array([-1,-.84,-.45,-.07,0,.07,.45,.84,1]); y=np.array([-.60,-.32,-.08,.14,.34,.50,.62,.70,.735]); w=np.interp(y,[-.60,.05,.36,.58,.70,.735],[.54,.63,.57,.40,.16,.06]); h=np.interp(y,[-.60,-.32,.05,.36,.58,.72,.735],[-.04,.035,.075,.095,.108,.110,-.05])*relief; tip=np.interp(y,[.05,.36,.58,.70,.735],[0,.02,.06,.10,.12]); V=np.interp(y,[-.60,.735],[0,1]); m=len(c); nr=len(y); cr=cKDTree(CREASE); out=[]; f=[(i*m+j,(i+1)*m+j,(i+1)*m+j+1,i*m+j+1) for i in range(nr-1) for j in range(m-1)]      # fine enough to stay above the skin when a joint bends it
    for i in keep:
        n=g.grad(X[i:i+1])[0]; t=nz(F[i]-n*(F[i]@n)); u=np.cross(n,t); z=Z_[i]; p=X[i]+np.concatenate([np.outer(c*w[k]*z,u)+np.outer((y[k]+tip[k]*(1-abs(c))-.13*c**2*(k>0))*z,t) for k in range(nr)])
        hh=np.concatenate([np.where(h[k]>0,h[k]*z*(1.15-.70*abs(c)),h[k]*z) for k in range(nr)]); hh[0::m]=hh[m-1::m]=-.002; p=g.project(p,3); hh=np.minimum(hh,np.minimum(.0125,.0019+.012*ss((cr.query(p*[np.sign(X[i,0]),1,1])[0]-.022)/.05)+(.008 if relief>1 else .002)))
        x=lift(g,sk,p,hh); q=f[len(f)//2]; o=np.cross(x[q[1]]-x[q[0]],x[q[2]]-x[q[0]])@n; out.append((X[i],x,f if o>0 else [k[::-1] for k in f],np.stack([np.tile(c*.5+.5,nr),np.repeat(V,m)],1),z))
    return out
SHO,ELB,WRI=[np.array(FL[k]) for k in('shoulder','elbow','wrist')]; HIP,KNE,HOK=[np.array(HL[k]) for k in('hip','knee','hock')]
def haunch(p): return p[0]>.13 and .20<p[2]<.84 and p[1]<.66
def add_big(g,sk,sc,plate):
    """clears the small scales on haunch and front leg and puts large ones there"""
    new=big_scales(g,sk,[HIP+[0,.10,.20],HIP+[.03,0,0],KNE,(KNE+HOK)/2],10,(1,0,0),haunch,1.45,plate)+big_scales(g,sk,[SHO+[0,0,.15],SHO,ELB,WRI],7,(1,0,0),lambda p:p[0]>.11 and p[1]<.02 and p[2]<.97 and p[2]>(.25 if p[1]>-.26 else .17),.48,plate)
    v,f,uv,m,w,isl=sc; K=isl.max()+1; c=np.stack([np.bincount(isl,v[:,k])/np.bincount(isl) for k in range(3)],1); c[:,0]=abs(c[:,0]); d,i=cKDTree(np.array([x[0] for x in new])).query(c); keep=d>np.array([x[4] for x in new])[i]*.66; kv=keep[isl]; r=np.cumsum(kv)-1; P=Part()
    P.add(v[kv],[tuple(r[j] for j in q) for q in f if kv[q[0]]],uv[kv],0,None); P.isl=list(np.unique(isl[kv],return_inverse=True)[1]); P.k=P.isl[-1]+1
    for _,x,q,a,_ in new: P.add(x,q,a,0,None); P.add(x*[-1,1,1],[k[::-1] for k in q],a,0,None)
    print('large scales',len(new)*2); return P.get()
def scales(g,sk,pearl):
    v,f,uv,m,w,isl=pearl['scales']; v=v.copy(); uv=uv.copy(); gap=sk.gap(v); H=np.empty(len(v))
    st=np.r_[0,np.where(np.diff(isl))[0]+1,len(v)]
    for a,b in zip(st[:-1],st[1:]):
        U=uv[a:b]; c=7 if abs(U[1,0]-.07)<.01 else 5; r=(b-a)//c; G=v[a:b].reshape(r,c,3); h=gap[a:b].reshape(r,c); y=U[::c,1]
        nc=np.array([-1,-.80,-.10,0,.10,.80,1]) if c==7 else np.array([-1,-.16,0,.16,1])
        mid=G[:,c//2]; size=np.linalg.norm(mid[-1]-mid[0]); t=nz(mid[-1]-mid[0]); u=(G[:,-1]-G[:,0])/2; back=((G[:,0]+G[:,-1])/2-mid)
        wd=np.interp(y,[0,.48,.71,.88,.97,1],[1.,1.06,.93,.66,.27,.11]); out=np.interp(y,[0,.48,.71,.88,.97,1],[0,0,.02,.07,.12,.14])*size      # kite outline: widest in the middle, straight sides to a point
        N=mid[:,None]+(u*wd[:,None])[:,None]*nc[None,:,None]+back[:,None]*(nc[None,:,None]**2)*wd[:,None,None]+t*out[:,None,None]*(1-np.abs(nc))[None,:,None]
        top=h[:,c//2]; hn=np.where(top[:,None]>0,top[:,None]*(1.45-.95*np.abs(nc)),top[:,None]); hn[:,[0,-1]]=np.minimum(h[:,[0,-1]],-.0015)
        v[a:b]=N.reshape(-1,3); H[a:b]=hn.ravel(); uv[a:b,0]=np.tile(nc*.5+.5,r)
    v=lift(g,sk,v,np.minimum(H,.0125)); c=np.abs(v[:,0])<2e-4; v[c,0]=0; return v,f,uv,m,w,isl
# ------------------------------------------------------------------ crystal shards
# roots (left side, mm) measured on the finished rig in all eight moves: SHORT ones reached another part of the body and are half as long, DROP ones still did and are left out. Measure again after changing any shard
SHORT=np.array([24,1940,241,101,806,655,107,912,579,130,56,850,131,56,850,133,688,706,163,-5,887,165,-5,885,182,402,822,221,635,476]).reshape(-1,3)/1000
DROP=np.array([101,806,655,107,912,579,130,56,850,131,56,850]).reshape(-1,3)/1000
class Grow:
    """grows pairs of shards out of the skin"""
    def __init__(s,g,sk,plate): s.g,s.sk,s.P,s.r,s.t=g,sk,Part(),np.random.default_rng(7),cKDTree(plate); s.root=cKDTree(bez(ROOTB,30))
    def one(s,p,d,L,w=None,t=None,curl=(0,0,0),face=None,flat=True,mid=False,sides=4,n=6):
        """p near the skin, d wished direction, flat: broad side outwards, mid: single shard on the centre line"""
        p=s.g.project(np.array(p,float)[None],6)[0]; nn=s.g.grad(p[None])[0]; d=nz(np.array(d,float)); r=s.r
        if not mid: d=nz(d+r.normal(0,.05,3))
        c=d@nn
        if not mid:                                   # lie close to the body like shingles
            q=nz(d-nn*c); c=np.clip(c,.34,.74 if L>.2 else .55); d=q*np.sqrt(1-c*c)+nn*c
        if wing_dist(p)[0]<.088 or p[2]<.10 or (not mid and (s.t.query(p)[0]<.035 or s.root.query(p*[np.sign(p[0]) or 1,1,1])[0]<.095)): return
        L=L*(1 if mid else r.uniform(.88,1.12)); w=w or L*.215; t=t or w*.42; o=p-d*min((.62*max(w,t)*np.sqrt(1-c*c)+.007)/c,.07); L=L+np.linalg.norm(o-p); side=X_ if mid else (nn if flat else np.cross(d,nn)); cu=np.array(curl,float)
        if face is not None: side=nn*.35+np.array(face,float)
        seed=int(r.integers(1<<30)); hit=lambda M:not mid and np.linalg.norm(M-o,axis=1).min()<.004
        if hit(DROP): return
        if hit(SHORT): L=L*.5; d=nz(d+nn*.8)
        for k in((1,) if mid else (1,-1)): shard(s.P,o*[k,1,1],d*[k,1,1],L,w,t,curl=cu*[k,1,1],side=np.array(side)*[k,1,1],sides=sides,n=n,rng=np.random.default_rng(seed),belly=.26)
    def row(s,pts,L,d,cnt,young=.55,**k):
        """a row of shards along a line of points, big ones with a small one at the foot"""
        f=(np.arange(cnt)+.5)/cnt; Q=poly(pts,f); D=poly(d,f) if np.ndim(d)>1 else np.tile(d,(cnt,1)); Ls=np.interp(f,np.linspace(0,1,len(L)),L); T=nz(np.gradient(Q,axis=0))
        for i in range(cnt):
            s.one(Q[i],D[i],Ls[i]*(1.08 if i%2 else .92),**k)
            if young: e=.6*np.linalg.norm(np.diff(poly(pts,[0,1/cnt]),axis=0)); s.one(Q[i]+T[i]*e+s.r.normal(0,.008,3),D[i]+T[i]*.35,Ls[i]*young,**k)
def spikes(g,sk,plate):
    G=Grow(g,sk,plate); a=lambda *q:[np.array(x,float) for x in q]
    # shoulder top: overlapping big plates from the neck base to the outside, a second row behind them. The muscle below stays free
    G.row(a((.13,-.24,1.02),(.21,-.20,.95),(.29,-.17,.87),(.335,-.16,.76)),[.26,.33,.32,.25],a((.9,.10,1.1),(1,.15,.9),(1,.35,.6)),5,young=.6,face=(.1,-1,.2))
    G.row(a((.24,-.08,.88),(.30,-.07,.78),(.335,-.09,.66)),[.24,.27,.22],a((1,.45,.8),(1,.55,.6),(1,.7,.45)),3,young=0,face=(.1,-1,.2))
    # back edge of the front leg, elbow, forearm
    G.row(a((.36,-.15,.60),(.385,-.17,.47)),[.16,.17],(1,.2,.7),2,young=0); G.row(a((.39,-.19,.40),(.40,-.24,.31),(.39,-.28,.21)),[.125,.105,.08],a((1,.0,.7),(1,.0,.7),(1,.0,.7)),3,young=0)
    # one row behind the haunch
    G.row(a((.13,.60,.78),(.20,.66,.68),(.25,.68,.55),(.25,.66,.45)),[.19,.20,.17,.13],a((.8,.8,.7),(.8,1,.5),(.6,1,.4)),4,young=0)
    # neck sides, chest side and the line along the spine down to the tail tip
    ax=catmull([A(*x[:3]) for x in NECK[::-1]]+[A(0,.05,.66)]+[A(*x[:3]) for x in TAIL],14); l=np.r_[0,np.cumsum(np.linalg.norm(np.diff(ax,axis=0),axis=1))]; T=nz(np.gradient(ax,axis=0)); end=l[-1]; R=lambda s,M:np.array([np.interp(s,l,M[:,k]) for k in range(3)])
    def ring(s,ph):
        o,t=R(s,ax),nz(R(s,T)); u=np.cross(X_,t); u=nz(u*(1 if u[1]*.5+u[2]>0 else -1)); ph=np.radians(ph); d=u*np.cos(ph)+X_*np.sin(ph); return o+d*g.ray(o,d,.6)[0],d,t
    s=.13; i=0
    while s<end-.05:
        L=np.interp(s,[.13,.35,.62,.85,1.15,1.7,2.4,end],[.14,.22,.27,.23,.20,.185,.14,.10])*(1.08 if i%2 else .92); p,d,t=ring(s,0)
        if np.isfinite(p).all(): G.one(p,d*.8+t*.95,L,w=L*.27,t=L*.11,curl=-t*.10+d*.12,mid=True)
        s+=L*.50; i+=1
    for j,s in enumerate((.17,.255,.345,.44,.54)):      # neck: one row of broad plates per side
        p,d,t=ring(s,84-3*j)
        if np.isfinite(p).all(): G.one(p,A(.75,.55,.35)+t*.6,(.16,.19,.215,.24,.26)[j],w=(.16,.19,.215,.24,.26)[j]*.23,face=(.2,-.8,.3))
    for j,s in enumerate(np.arange(1.0,end-.14,.125)):      # tail: one row per side
        p,d,t=ring(s,38+4*(-1)**j)
        if np.isfinite(p).all(): G.one(p,d*.5+t,np.interp(s,[1.,end],[.17,.085]))
    return G.P
# ------------------------------------------------------------------ claws and tail
def claws():
    P=Part(); rng=np.random.default_rng(3)
    for T,b,k in((FT,'foretoe',1.),(HT,'hindtoe',1.06)):
        for i,(o,kn,t) in enumerate(T):
            d=nz((t-kn)*[1,1,0]); e=t*[1,1,0]; q=[e-d*.040*k+Z*.050,e+d*.002*k+Z*.072*k,e+d*.066*k+Z*.092*k,e+d*.094*k+Z*.004]      # rises out of the toe, arches forward, bites down
            shard(P,None,d,0,.050*k,.046*k,path=bez(q,10),side=np.cross(d,Z),sides=6,belly=.36,root=.74,w8={f'{b}{i+1}.L':1.},rng=rng); P.v[-1][:,2]=np.maximum(P.v[-1][:,2],.002)
    return P.mirror()
def tailtip():
    P=Part(); rng=np.random.default_rng(5); p=A(*TAIL[-1][:3]); d=nz(A(0,.92,.30)); n=A(0,-d[2],d[1]); w={'tail7':1.}
    for x,z,L,c in((0,.25,.27,.25),(0,-.55,.13,.45),(.70,.42,.37,.30),(.68,-.10,.31,.12)):
        for k in((1,-1) if x else (1,)):
            e=nz(d+X_*x*k+n*z); shard(P,p-d*.05,e,L,.18*L,.075*L,curl=n*c-X_*k*x*.30+d*.12*bool(x),side=np.cross(e,n+X_*.4*k*bool(x)) if x else X_,n=9,sides=4,root=.55,belly=.30,w8=w,rng=rng)
    return P
# ------------------------------------------------------------------ wings
def wings(pearl):
    v,f,uv,m,w,isl=pearl['wings_bones']; P=Part(); rng=np.random.default_rng(11); cnt=np.bincount(isl); keep=(cnt[isl]!=74)&(v[:,0]>0)      # the pearl thumb claw goes, a crystal hook takes its place
    r=np.cumsum(keep)-1; F=[tuple(int(r[j]) for j in q) for q in f if keep[q[0]]]; P.add(v[keep],F,uv[keep],0,[x for x,k in zip(w,keep) if k]); bv,bw=v[keep],[x for x,k in zip(w,keep) if k]; tr=cKDTree(bv)
    arm1=bez([S-[.05,.02,.05],(S+E_)/2+[-.03,.0,.05],E_],41); arm2=bez([E_,(E_+W)/2+[-.03,.02,.04],W],41); nrm=nz(np.cross(np.array(FING[1][3])-S,W-S)); nrm=nrm*-np.sign(nrm[1])      # nrm looks forward
    def grow(p,d,L,wd=None,curl=(0,0,0),side=None,n=6,sides=4,**k):
        d=nz(np.array(d,float)); wd=wd or L*.22; c=tr.query(p,8)[1]; w8=bw[c[0]]; shard(P,p,d,L,wd,wd*.62,curl=curl,side=nrm if side is None else side,w8=w8,rng=rng,m=1,n=n,sides=sides,**k)
    def edge(C,s0,s1,n,L0,L1,lean,out,rad):
        """shards along the leading edge, leaning towards the wing tip, with flat ones lying on the front of the bone"""
        T=nz(np.gradient(C,axis=0))
        for j,s in enumerate(np.linspace(s0,s1,n)):
            i=int(round(s*(len(C)-1))); t=T[i]; o=np.cross(t,nrm); o=nz(o*np.sign(o@out)); L=np.interp(s,[s0,s1],[L0,L1])*(1.2 if j%2 else .85)*rng.uniform(.9,1.1)
            grow(C[i]+o*rad*.35,o+t*lean+nrm*rng.normal(0,.12),L+rad*.65,curl=t*.12)
            grow(C[i]+nrm*rad*.4+t*.01,nrm*.42+t+o*.25*(-1)**j,L*.95,wd=L*.23,side=nrm); grow(C[i]-nrm*rad*.4+t*.02,-nrm*.42+t+o*.2*(-1)**j,L*.9,wd=L*.23,side=nrm)
    up=A(-.5,0,1); edge(arm1,.42,.94,4,.17,.20,1.8,up,.040); edge(arm2,.12,.90,5,.20,.18,2.0,up,.030); F1=[bez(c,61) for c in FING]; edge(F1[0],.05,.88,9,.19,.11,2.4,A(.5,0,1),.018)
    for c,s1 in((F1[1],.80),(F1[2],.75),(F1[3],.75)):      # a few flat ones on the front of the other fingers
        T=nz(np.gradient(c,axis=0))
        for s in np.linspace(.10,s1,4): i=int(s*60); grow(c[i]+nrm*.006,nrm*.30+T[i],.062,wd=.0125); grow(c[i]-nrm*.006,-nrm*.30+T[i],.058,wd=.012)
    for o,D in((E_,((-.5,.25,1,.21),(.15,.5,1,.15),(-.9,.1,.5,.13),(0,-.6,.8,.12))),(W,((.15,-.1,1,.20),(-.5,.05,.9,.15),(.75,.0,.9,.17),(-.1,-.75,.7,.11),(0,.8,.6,.10)))):
        for x,y,z,L in D: grow(o,(x,y,z),L,wd=L*.22,curl=(-.05,.05,0))
    grow(W+[0,0,.01],(-.25,-.10,1),.50,wd=.055,curl=(.62,.02,-.25),n=11,root=.8)      # the big hook of the picture at the bend of the wing
    for i,(c,L) in enumerate(zip(F1,(.30,.24,.21,.20))):      # long hooked tips
        t=nz(c[-1]-c[-5]); grow(c[-1]-t*.035,t,L,wd=.026 if i else .031,curl=A(-.42,.02,-.02)*(1 if i<2 else .6),n=9,root=.75,belly=.2)
        grow(c[-1]-t*.05,t+A(.55,0,.1),.07,wd=.013)
    # lightning on the wing arm: the bolt mesh is bound to the body skin and would not follow the wing, so it is a glowing crystal vein here (u at the bright edge of the texture)
    C=np.vstack([arm1[12:],arm2[1:]]); J=np.linspace(0,len(C)-1,13).astype(int); Q=[]
    for j,i in enumerate(J): t=nz(C[min(i+1,len(C)-1)]-C[max(i-1,0)]); o=nz(np.cross(t,nrm)); a=rng.uniform(.1,.9)*(-1)**j; Q.append(C[i]+(nrm*np.cos(a)+o*np.sin(a))*(.060-.017*j/12))
    for sg in(1,-1):
        q=np.array(Q); q=q if sg>0 else q-2*nrm*((q-C[J])@nrm)[:,None]
        a,b,c=tube(q,np.tile(nrm*sg,(len(q),1)),.0048*(1-.6*np.linspace(0,1,len(q)))); c[:,0]=.001+c[:,0]*.008; c[:,1]=.05+.8*c[:,1]; P.add(a,b,c,1,[bw[k] for k in tr.query(a)[1]])
    return P.mirror()
# ------------------------------------------------------------------ lightning on the body
def tube(C,N,r):
    """3-sided tube with sharp bends; C centres, N up direction per point, r radius per point. The seam is doubled, so u runs 0..1 across"""
    n=len(C); T=nz(np.gradient(C,axis=0)); B=nz(np.cross(T,N)); N=np.cross(B,T); th=np.radians([-90,30,150,270]); v=np.concatenate([(C[i]+r[i]*(np.outer(np.cos(th),B[i])+np.outer(np.sin(th),N[i]))) for i in range(n)]+[C[-1:]+T[-1:]*r[-1]*2])
    uv=[(j/3,.97*i/(n-1)) for i in range(n) for j in range(4)]+[(.5,1.)]; f=[(4*i+j,4*i+j+1,4*i+j+5,4*i+j+4) for i in range(n-1) for j in range(3)]+[(4*n-4+j,4*n-3+j,4*n) for j in range(3)]
    q=f[0]; o=np.cross(v[q[1]]-v[q[0]],v[q[3]]-v[q[0]])@(v[list(q)].mean(0)-(C[0]+C[1])/2); return v,(f if o>0 else [x[::-1] for x in f]),np.array(uv)
LEG=((.10,-.20,1.06),(.24,-.30,.90),(.33,-.32,.74),(.36,-.33,.58),(.33,-.35,.44),(.31,-.41,.30),(.33,-.42,.18),(.30,-.44,.10)); TAILB=((.13,.66,.72),(.15,.84,.56),(.13,1.08,.42),(.11,1.36,.31),(.085,1.64,.24),(.06,1.90,.22))
MAIN=[(1,LEG,.0058),(-1,LEG,.0060),(1,((.30,-.36,.72),(.20,-.48,.80),(.16,-.52,.92),(.17,-.50,1.06)),.0048),(-1,((.28,-.05,.72),(.27,.10,.68),(.24,.24,.66),(.27,.36,.70)),.0050),
 (1,TAILB,.0044),(-1,TAILB,.0046),(-1,((.17,-.38,1.02),(.17,-.44,1.14),(.16,-.45,1.27),(.15,-.42,1.38)),.0048)]      # side, points near the skin, radius
def bolts(g,sk,cover):
    from mathutils.bvhtree import BVHTree
    P=Part(); rng=np.random.default_rng(23); n0=len(cover[0][0]); top=BVHTree.FromPolygons(np.vstack([x[0] for x in cover]).tolist(),list(cover[0][1])+[tuple(i+n0 for i in q) for q in cover[1][1]])
    def run(Q,r0,r1,start=None):
        """corners Q -> tube over skin and scales"""
        L=np.linalg.norm(np.diff(Q,axis=0),axis=1); C=[]
        for a,b,l in zip(Q[:-1],Q[1:],L): k=max(2,int(np.ceil(l/.016))); C+=[a+(b-a)*j/k for j in range(k)]
        C=g.project(np.array(C+[Q[-1]]),4); r=np.linspace(r0,r1,len(C)); n=g.grad(C); h=np.array([.04-(top.ray_cast((c+k*.04).tolist(),(-k).tolist(),.045)[3] or .04) for c,k in zip(C,n)]); h=np.maximum(h,np.maximum(np.r_[h[1:],0],np.r_[0,h[:-1]])*.9)+.0055+r*.4
        if start is not None: h[0]=start
        C=lift(g,sk,C,h); v,f,uv=tube(C,g.grad(C),r); P.add(v,f,uv,0,None); return C,h
    def jag(a,b,k,amp):
        """zigzag corners between two points"""
        s=np.sort(np.r_[0,(np.arange(1,k)+rng.uniform(-.28,.28,k-1))/k,1]); q=a+(b-a)*s[:,None]; n=g.grad(q); o=nz(np.cross(n,b-a)); o_=rng.uniform(.45,1,k+1)*(-1.)**np.arange(k+1)*amp; o_[[0,-1]]=0; return q+o*o_[:,None]
    for sd,pts,r in MAIN:
        c=np.array(pts,float)*[sd,1,1]; tot=np.linalg.norm(np.diff(c,axis=0),axis=1).sum(); Q=poly(c,np.linspace(0,1,max(6,int(tot/.052))+1)); n=g.grad(g.project(Q,4)); o=nz(np.cross(n,nz(np.gradient(Q,axis=0)))); a=rng.uniform(.4,1,len(Q))*(-1.)**np.arange(len(Q))*.024; a[0]=0; K=g.project(Q+o*a[:,None],4); C,h=run(K,r,r*.38)
        for j in range(2,len(Q)-1,2 if pts is not TAILB else 4):      # branches leave at the corners
            i=int(np.linalg.norm(C-K[j],axis=1).argmin()); t=nz(C[min(i+3,len(C)-1)]-C[max(i-3,0)]); nn=g.grad(C[i:i+1])[0]; sg=np.sign(a[j]); d=nz(t*.75+np.cross(nn,t)*sg*rng.uniform(.7,1.1)); l=rng.uniform(.09,.19); e=C[i]+d*l
            if e[0]*sd<.09 or e[2]<.07: continue
            q=g.project(jag(C[i],g.project(e[None],6)[0],4,.013),4); rb=min(.003,r*.5); B,hb=run(q,rb,.0011,start=h[i])
            if l>.12: d2=nz(d*.8-np.cross(nn,d)*sg*.8); k=len(B)//2; run(g.project(jag(B[k],g.project((B[k]+d2*.065)[None],6)[0],3,.008),4),.0019,.0009,start=hb[k])
    return P
def parts(g,sk,pearl):
    pl=plates(g,sk,pearl); sc=add_big(g,sk,scales(g,sk,pearl),pl[0])
    R=dict(plates=pl,scales=sc,spikes_body=spikes(g,sk,pl[0]).get(),claws=claws().get(),tailtip=tailtip().get(),wings_bones=wings(pearl).get(),bolts=bolts(g,sk,(sc,pl)).get())
    print('storm_body',{k:(sum(len(q)-2 for q in x[1]),int(x[5].max())+1) for k,x in R.items()},'lowest claw z',round(R['claws'][0][:,2].min(),4)); return R
