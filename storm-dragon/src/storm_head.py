"""Head of the storm dragon: crystal mane, ears, horns, brows, cheek and jaw blades, almond lids, longer muzzle.
All coordinates are relative to the head centre H, for the left side (+x), and mirrored."""
import numpy as np
from sculpt import H,EYE,ER,EYED,ss
from parts import Part,nz,bez,mixw,frame,BROW_HEAD
from crystal import shard
HD={'head':1.}; O=H+np.array([0,0,.05])
A=lambda *v:np.array(v,float)

def tie(P,k,fn):
    """bone weights for the last k islands, from the place along each blade (v of its UV)"""
    for i in range(-k,0):
        n=len(P.v[i]); end=P.n-sum(len(x) for x in P.v[len(P.v)+i+1:]); P.w[end-n:end]=[fn(float(s)) for s in P.uv[i][:,1]]
def skin_at(g,o,d,deep):
    """root point: along d from inside the head to the outermost skin (not the wall of an eye socket), `deep` under the skin, and the normal there"""
    p=o+nz(d)*g.ray(o,nz(d),.55,first=False)[0]; n=g.grad(p[None])[0]; return p-n*deep,n

# ---------------------------------------------------------------- mane
# rows from the bridge of the nose over the crown to the nape: angle over the skull, sideways angles (0 = middle), length
ROWS=[(10,(0,),.18),(23,(11,),.24),(36,(0,20),.28),(50,(11,31),.38),(66,(0,24,46),.43),(84,(13,38),.52),(103,(0,27,52),.56),(122,(14,41),.54),(143,(0,29),.47),(165,(15,40),.37),(190,(0,25),.27)]
def mane(g,mid,P,rng):
    """broad flat blades, laid over each other like shingles: flat side along the skull, swept back and up"""
    for phi,lams,L0 in ROWS:
        f=np.radians(phi); t=A(0,np.sin(f),np.cos(f)); up=np.interp(phi,[30,75,120,190],[0,.45,.9,.75]); lift=np.interp(phi,[12,40,70,110,190],[.12,.22,.42,.45,.35])
        for lam in lams:
            if (lam==0)!=mid: continue
            l=np.radians(lam+(rng.uniform(-2,2) if lam else 0)); d=A(np.sin(l),-np.cos(l)*np.cos(f),np.cos(l)*np.sin(f)); p,n=skin_at(g,O,d,.022 if phi>45 else .010)
            L=min(L0*rng.choice([.78,.95,1.05,1.18])*(1-.003*lam),.60); dr=nz(t*(1-up)+A(.55*np.sin(l),.66,.75)*up+n*(lift+rng.uniform(-.05,.05)))
            shard(P,p,dr,L+.022,.225*L+.012,.045*L+.004,curl=A(0,.05,.10)*min(1,phi/80),side=n,belly=.36,root=.66,w8=None if phi<67 and lam else HD,rng=rng)

# ---------------------------------------------------------------- cheek, jaw and chin: (y,z) seen from the side, length
CHEEK=[(-.115,.205,.20),(-.10,.105,.25),(-.09,.005,.29),(-.075,-.085,.25),(.045,.16,.34),(.055,.035,.35),(.045,-.115,.29)]      # the front ones first, the longer ones come out from under them; flat sides turned half to the front, or they look like needles from there
JAW=[(.02,-.215,.20),(-.065,-.215,.16),(-.145,-.235,.13),(-.225,-.255,.11),(-.295,-.265,.09)]
CHIN=[(.055,-.46,.05),(.13,-.38,.055),(.05,-.33,.055),(.15,-.25,.065)]
def cheek(g,P,rng):
    e=(EYE-H)[1:]
    for i,(y,z,L) in enumerate(CHEEK+JAW):
        p,n=skin_at(g,H+A(0,y,z),A(1,0,0),.018); r=nz(A(y,z-.02)-e); L*=rng.uniform(.94,1.07); jaw=i>=len(CHEEK)
        d=nz(n*(.45 if jaw else .62 if i<4 else .85)+(A(0,1,-.42) if jaw else A(0,r[0]+.35,r[1]*.85))); shard(P,p,d,L+.018,.20*L+.008,.045*L+.004,curl=A(.03,.06,0),side=n+A(0,-.9,0),belly=.36,root=.62,w8=None,rng=rng)
    for x,y,L in CHIN:
        p,n=skin_at(g,H+A(x,y,-.24),A(0,0,-1),.010); shard(P,p,nz(n*.5+A(.15,1,0)),L+.010,.22*L+.004,.07*L+.003,side=n,w8=None,rng=rng)

# ---------------------------------------------------------------- horns
def horns():
    P=Part(); C=bez([H+A(*q) for q in((.24,.18,.00),(.62,.40,-.06),(1.14,.46,-.02),(1.00,.38,.66))],16)
    shard(P,None,(1,0,0),1,.165,.085,side=(0,1,0),sides=6,belly=.34,root=.72,w8=HD,path=C,rng=np.random.default_rng(3)); return P.mirror()

# ---------------------------------------------------------------- ears: one big leaf, a fan of six blades, webs between the six
FAN=[(.085,30,.44,.085),(.045,9,.52,.088),(-.005,-10,.46,.080),(-.055,-28,.40,.068),(-.105,-46,.33,.058),(-.150,-64,.25,.046)]      # root height, elevation, length, half width
wear=lambda s:mixw({'ear1.L':1.},{'ear2.L':1.},float(ss((s-.25)/.45)))
def ears(g):
    B,M=Part(),Part(); rng=np.random.default_rng(11)
    p,n=skin_at(g,H+A(0,.085,.17),A(1,0,.25),.035); L=.80
    C=bez([p,p+L*A(.30,.18,.31),p+L*A(.64,.42,.76)],10); shard(B,None,C[-1]-C[0],1,.225,.045,side=(.30,-1,.30),sides=6,belly=.40,root=.36,path=C,rng=rng)
    P3=[]
    for z,el,L,w in FAN:
        e=np.radians(el); p,n=skin_at(g,H+A(0,.13,z),A(1,0,0),.03); d=nz(A(.86*np.cos(e),.52,np.sin(e))); c=bez([p,p+L*(d*.5+A(0,.03,.05)),p+L*d],8); P3.append(bez([p,p+L*(d*.5+A(0,.03,.05)),p+L*d],8)); shard(B,None,d,1,w,.016,side=(.35,-1,.1),belly=.33,root=.7,path=c,rng=rng)
    tie(B,len(B.v),wear); k,m=9,7
    for a in range(5):      # thin double-sided web, cut in deep at its free edge
        V,U,S=[],[],[]
        for i in range(k):
            t=i/(k-1); end=.80-.34*np.sin(np.pi*t)
            for j in range(m):
                s=end*j/(m-1); q=[A(*[np.interp(s*7,range(8),P3[b][:,c]) for c in range(3)]) for b in(a,a+1)]; V.append(q[0]*(1-t)+q[1]*t+A(.1,1,0)*.018*np.sin(np.pi*t)*s); U.append(((a+t)/5*.994+.003,j/(m-1))); S.append(s)
        V=np.array(V); F=[(i*m+j,i*m+j+1,(i+1)*m+j+1,(i+1)*m+j) for i in range(k-1) for j in range(m-1)]; q=len(V); N=nz(np.cross(V[(k//2+1)*m]-V[(k//2)*m],V[(k//2)*m+m-1]-V[(k//2)*m])); N=N*(1 if N@np.cross(V[F[20][1]]-V[F[20][0]],V[F[20][2]]-V[F[20][0]])>0 else -1)
        rim=[i*m for i in range(k)]+[(k-1)*m+j for j in range(1,m)]+[i*m+m-1 for i in range(k-2,-1,-1)]+list(range(m-2,0,-1)); e={(f[x],f[(x+1)%4]) for f in F for x in range(4)}
        side=[(b,c) if (b,c) in e else (c,b) for b,c in zip(rim,rim[1:]+rim[:1])]
        M.add(np.vstack([V+N*.003,V-N*.003]),F+[tuple(x+q for x in f[::-1]) for f in F]+[(c,b,b+q,c+q) for b,c in side],U*2,0,[wear(s) for s in S]*2)
    return B.mirror(),M.mirror()

# ---------------------------------------------------------------- brows: plates laid over each other along a line round the upper eye
def brows(g):
    P=Part(); x,u,d=frame(EYED); bw=lambda t:{'brow.L':1-BROW_HEAD*float(ss((t-.55)/.45)),'head':BROW_HEAD*float(ss((t-.55)/.45))}
    def at(t,da=0,h=0):
        """point over the upper rim of the eye opening; where the skull is higher the brow lies on the skull"""
        K=[0,.3,.65,1,1.35]; be=np.radians(np.interp(t,K,[146,114,74,30,4])); al=np.radians(np.interp(t,K,[51,50,52,64,80])+da); q=EYE+(ER+.048)*(d*np.cos(al)+np.sin(al)*(x*np.cos(be)+u*np.sin(be))); n=g.grad(q[None])[0]
        return q+n*(max(.012-float(g.f(q[None])[0]),0)+h),n
    for t,dt,w,lift in((-.04,.46,.046,1),(.20,.46,.052,2),(.46,.46,.048,4),(.74,.46,.036,6)):
        path=[at(t+dt*s,lift*s,h)[0] for s,h in((-.05,-.030),(.12,0),(.32,.003),(.52,.006),(.76,.010),(1,.013))]; n=at(t+.1)[1]
        shard(P,None,path[-1]-path[0],1,w,.018,side=n,belly=.50,root=.62,path=path); tie(P,1,lambda s,t=t:bw(max(t,0)))
    return P.mirror()

# ---------------------------------------------------------------- lids with a slanted rest edge; blink turns them by the pearl angles
def lids():
    P=Part(); x,u,d=frame(EYED); pt=lambda psi,chi,r:EYE+r*(x*np.sin(chi)+(d*np.cos(psi)+u*np.sin(psi))*np.cos(chi))
    # both edges are drawn in the plane of the eye opening: h = sideways (-.64 inner corner, .64 outer), height in eyeball radii
    lin=lambda h:.467+.20*h+.10*(1-(h/.64)**2); cup=lambda h:-.61+1.20*np.clip((h-.05)/.59,0,None)**2.7+.90*np.clip((-h-.05)/.57,0,None)**2.7
    edge=lambda F,lim:lambda c:np.degrees(np.arcsin(np.clip(F(np.clip(np.sin(c),-.72,.72))/np.cos(np.clip(c,-.804,.804)),-.95,lim)))
    up,lo=edge(lin,.78),edge(cup,.69)      # the upper edge stays under 51 degrees, else a blink leaves a slit
    n=45; cs=np.radians(np.linspace(-84,84,n))
    for nm,ed,e1,w,r0 in(('up',up,128,'lid_up.L',ER+.0084),('lo',lo,-125,'lid_lo.L',ER+.0052)):
        V=[];U=[]
        for a in range(13):
            for c in cs: e0=ed(c); V.append(pt(np.radians(e0+(e1-e0)*max(a-1,0)/11),c,ER+.0018 if a==0 else r0)); U.append((.5+c/3.2,a/12))
        f=[(a*n+j,a*n+j+1,(a+1)*n+j+1,(a+1)*n+j) for a in range(12) for j in range(n-1)]; P.add(V,f if nm=='up' else [q[::-1] for q in f],U,0,{w:1.})
        # broad lash line, thickest at the outer corner; the upper one runs out into a point over the skin. The lower one lies flat enough to slip under the closing upper lid
        t=np.linspace(0,1,37); U_=nm=='up'; c=np.radians(-42+(100 if U_ else 82)*t); w_=np.interp(t,[0,.15,.6,.85,1],[.0015,.0045,.0052,.0085,.001] if U_ else [.001,.0040,.0045,.0065,.0025])
        C=np.array([pt(np.radians(ed(k)+(1.5+5*max(0,q-.82)/.18 if U_ else -1.5)),k,ER+(.0115+.028*float(ss((q-.76)/.2)) if U_ else .0045)) for k,q in zip(c,t)])
        b=np.minimum(w_*.6,1) if U_ else np.minimum(w_,.003); T=nz(np.gradient(C,axis=0)); N=nz(C-EYE); S_=np.cross(T,N); V=[];F=[];a8=np.arange(8)*np.pi/4
        for q,(o,s_,m_) in enumerate(zip(C,S_,N)): V+=[o+s_*np.cos(a)*w_[q]+m_*np.sin(a)*b[q] for a in a8]
        for q in range(36): F+=[(q*8+k,q*8+(k+1)%8,q*8+8+(k+1)%8,q*8+8+k) for k in range(8)]
        F+=[tuple(range(7,-1,-1)),tuple(36*8+k for k in range(8))]; V=np.array(V); z_=V[list(F[80])]; out=np.cross(z_[1]-z_[0],z_[3]-z_[0])@(z_.mean(0)-C[10:12].mean(0))
        P.add(V,F if out>0 else [x_[::-1] for x_ in F],[(k/8 if k<5 else 1-k/8,.02+.96*q/36) for q in range(37) for k in range(8)],1,{w:1.})
    return P.mirror()

def parts(g,sk,pearl):
    c=Part(); mane(g,True,c,np.random.default_rng(7)); s=Part(); rng=np.random.default_rng(21); mane(g,False,s,rng); nm=len(s.v)*2+len(c.v); cheek(g,s,rng); s.mirror()
    a,b=s.get(),c.get(); n=len(a[0])
    sp=(np.vstack([a[0],b[0]]),a[1]+[tuple(i+n for i in f) for f in b[1]],np.vstack([a[2],b[2]]),a[3]+b[3],a[4]+b[4],np.r_[a[5],b[5]+a[5].max()+1])
    B,M=ears(g); R=dict(spikes=sp,horns=horns().get(),ears_bones=B.get(),ears_membrane=M.get(),brows=brows(g).get(),lids=lids().get())
    tri=lambda f:sum(len(q)-2 for q in f); print('storm_head: mane blades',nm,'triangles',{k:tri(v[1]) for k,v in R.items()},'sum',sum(tri(v[1]) for v in R.values()))
    for k in('spikes','horns','ears_bones','brows'):      # nothing may reach into an eye
        v=R[k][0].copy(); v[:,0]=abs(v[:,0]); q=np.linalg.norm(v-EYE,axis=1); j=q.argmin(); print('  nearest to the eye centre',k,round(q[j],3),'eyeball',ER,'at',(v[j]-H).round(2),'uv v',round(R[k][2][j][1],2)); assert q[j]>ER
    return R

# ---------------------------------------------------------------- head shape
def warp(p):
    """low muzzle narrowing to a soft point, dip between the eyes, thin jaw, slim cheeks, half smile, flat eye rims. Nothing changes at the eyeballs, behind the cheeks or below the head."""
    p=np.asarray(p,float); q=p-H; s=np.where(q[:,0]<0,-1.,1.); x=np.abs(q[:,0]); y,z=q[:,1].copy(),q[:,2].copy(); e=EYE-H
    re=np.sqrt((x-e[0])**2+(y-e[1])**2+(z-e[2])**2)-ER-.022; body=ss((z+.46)/.09)*ss((.55-z)/.1); free=ss(re/.09)*body      # free of the eye, not the body
    far=ss(re/.17)      # wider fade for the cheeks, else the skin beside the eye is squeezed
    mz=-.212+.185*np.clip((y+.62)/.48,0,1)**2.8      # the mouth line, as in sculpt.mouth_z
    k=np.stack([x-.112,y+.68,z+.012],1); b=np.exp(-(k**2).sum(1)/.043**2); x=np.maximum(x-k[:,0]*.25*b*np.minimum(x/.06,1),0); z=z-k[:,2]*.25*b+.012*b      # nostrils smaller and higher
    m=ss((-y-.26)/.36)*free
    rise=.070*ss((-y-.17)/.20)*(1-ss((z+.04)/.30))*free      # the whole muzzle sits closer to the eyes
    dip=.045*np.exp(-((y+.42)/.09)**2)*ss((z+.02)/.08)*(1-ss((z-.12)/.2))*ss((.21-x)/.15)*free      # soft hollow in place of a step between forehead and nose
    low=.33*np.clip(z-mz,0,None)*ss((-y-.29)/.17)*(1-ss((z-.03)/.20))*free      # takes the top of the muzzle down towards the mouth line
    beak=.012*np.exp(-(x/.05)**2-((z-mz)/.08)**2)*ss((-y-.45)/.1)      # evens out the dip of the upper lip in the middle
    fwd=.030*np.exp(-((z-.09)/.085)**2-((y+.40)/.075)**2)*ss((.16-x)/.16)*free
    tip=.010*ss((-y-.53)/.12)*ss((z+.15)/.13)*ss((.16-x)/.14)
    chin=ss((mz-.01-z)/.10)*ss((-y-.16)/.20)*free      # 0 at the lips, so the mouth stays closed
    ch=np.exp(-((y+.14)/.13)**2)*ss((-.02-y)/.10)*ss((.16-z)/.16)*ss((x-.18)/.18)*free*far
    smirk=(.045*ss((y+.30)/.16)*ss((.01-y)/.13)-.012*np.exp(-((y+.33)/.08)**2))*np.exp(-((z-mz)/np.where(z>mz,.10,.13))**2)*ss((x-.14)/.16)*ss(re/.06)*body
    X=x*(1-.13*m-.12*chin-.13*ch); Y=y-m*(.036-.062*ss(x/.19))-fwd; Z=z-low+beak+tip+smirk+rise+dip+.06*(mz-z)*chin*ss((y+.66)/.22)
    r=re+ER+.022; k=-.014*ss((r-.168)/.036)*(1-ss((r-.22)/.12))/r*(y<0)*ss(x/.07); X,Y,Z=X+(x-e[0])*k,Y+(y-e[1])*k,Z+(z-e[2])*k      # presses the raised rim round the eye into the skin
    return H+np.stack([s*X,Y,Z],1)
