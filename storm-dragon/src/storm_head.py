"""Head of the storm dragon: crystal mane, ears, horns, brows, cheek and jaw blades, almond lids, longer muzzle.
All coordinates are relative to the head centre H, for the left side (+x), and mirrored."""
import numpy as np
from sculpt import H,EYE,ER,EYED,ss
from parts import Part,nz,bez,sweep,mixw,frame,BROW_HEAD,UPE,LOE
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
# rows from the bridge of the nose over the crown to the nape: angle over the skull, sideways angles (0 = middle)
ROWS=[(10,(0,)),(20,(5,)),(30,(0,12)),(39,(7,)),(48,(0,16)),(57,(9,26,42)),(68,(0,19,37,54)),(80,(10,30,47)),(93,(0,20,39,56)),(107,(11,31,49)),(122,(0,21,41)),(138,(12,33)),(155,(0,23,44)),(173,(13,38)),(191,(0,25)),(207,(12,))]
PHI=[10,30,48,68,93,122,150,190,207]; LEN=[.110,.150,.21,.35,.45,.46,.40,.26,.18]; BACK=[1.5,1.45,1.3,.95,.62,.35,.10,.35,.6]
def mane(g,mid,P,rng):
    for phi,lams in ROWS:
        f=np.radians(phi); t=A(0,np.sin(f),np.cos(f))
        for lam in lams:
            if (lam==0)!=mid: continue
            l=np.radians(lam+(rng.uniform(-2,2) if lam else 0)); d=A(np.sin(l),-np.cos(l)*np.cos(f),np.cos(l)*np.sin(f)); p,n=skin_at(g,O,d,.022 if phi>45 else .006)
            L=min(np.interp(phi,PHI,LEN)*rng.choice([.62,.85,1.,1.15,1.25])*rng.uniform(.94,1.06)*(1-.004*lam),.47); w=np.interp(phi,PHI,[.40,.38,.33,.27,.235,.22,.22,.23,.23])*L+.010; b=np.interp(phi,PHI,BACK)+rng.uniform(-.12,.12)
            dr=nz(n+t*b+A(.25*np.sin(l),0,.12)); shard(P,p,dr,L+.022,w,w*(.55 if mid else .36),curl=A(0,.16,.05) if phi<130 else A(0,.05,.18),side=nz(t+A(-.45*np.sin(l),0,0)),belly=.30,root=.75,w8=None if phi<60 and lam else HD,rng=rng)

# ---------------------------------------------------------------- cheek, jaw and chin: (y,z) seen from the side, length
CHEEK=[(-.185,.20,.085),(-.20,.11,.085),(-.20,.02,.085),(-.20,-.06,.09),(-.125,.215,.11),(-.135,.13,.11),(-.135,.045,.11),(-.14,-.035,.115),(-.075,.20,.12),(-.065,.12,.14),(-.055,.035,.15),(-.075,-.05,.15),(-.115,-.115,.12),(-.03,-.115,.17),(.055,.22,.17),(.06,.13,.21),(.065,.04,.23),(.06,-.05,.23),(.04,-.13,.20),(-.035,-.165,.13),(.03,-.215,.16),(.13,-.10,.24),(.12,-.19,.21),(-.10,-.215,.085),(-.17,-.24,.07),(-.05,-.245,.10)]
CHIN=[(.055,-.46,.045),(.13,-.38,.05),(.05,-.33,.05),(.18,-.27,.06),(.10,-.22,.065)]
def cheek(g,P,rng):
    e=(EYE-H)[1:]
    for y,z,L in CHEEK:
        p,n=skin_at(g,H+A(0,y,z),A(1,0,0),.02 if y>-.1 else .012); r=nz(A(y,z-.02)-e); L*=rng.uniform(.88,1.14)
        d=nz(n*.62+A(0,r[0]+.35,r[1]*.85)); shard(P,p,d,L+.02,.29*L+.012,.12*L+.006,curl=A(.02,.10,-.02),side=n,belly=.3,root=.8,w8=None,rng=rng)
    for x,y,L in CHIN:
        p,n=skin_at(g,H+A(x,y,-.24),A(0,0,-1),.012); shard(P,p,nz(n*.7+A(.15,1,0)),L+.012,.2*L+.004,.1*L+.003,side=n,w8=None,rng=rng)

# ---------------------------------------------------------------- horns
def horns():
    P=Part(); C=bez([H+A(*q) for q in((.25,.17,.02),(.60,.42,.00),(1.08,.52,.04),(1.00,.38,.62))],16)
    shard(P,None,(1,0,0),1,.112,.098,side=(0,1,0),sides=6,belly=.30,root=.92,w8=HD,path=C,rng=np.random.default_rng(3)); return P.mirror()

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
    P=Part(); x,u,d=frame(EYED); rng=np.random.default_rng(5); bw=lambda t:{'brow.L':1-BROW_HEAD*float(ss((t-.55)/.45)),'head':BROW_HEAD*float(ss((t-.55)/.45))}
    def at(t):
        be=np.radians(np.interp(t,[0,.3,.65,1],[140,112,74,28])); al=np.radians(np.interp(t,[0,.3,.65,1],[56,52,54,72])); return g.project((EYE+.20*(d*np.cos(al)+np.sin(al)*(x*np.cos(be)+u*np.sin(be))))[None],12)[0]
    for t,L,w,lift in((-.06,.17,.052,.10),(.16,.20,.060,.12),(.38,.20,.056,.16),(.60,.19,.048,.22),(.80,.15,.038,.30)):
        a,b=at(t),at(t+.12); n=g.grad(a[None])[0]; f=nz(b-a); up=np.cross(n,f); up*=np.sign(up[2])
        path=[a-f*.035-n*.022]
        for s in(.25,.5,.75,1): q=a+(f+up*lift)*L*s; path.append(g.project(q[None],12)[0]+n*(.012+.018*s))      # follows the forehead, tips stand off a little
        shard(P,None,f,1,w,.024,side=n,belly=.34,root=.40,path=path,rng=rng); tie(P,1,lambda s,t=t:bw(max(t,0)))
    return P.mirror()

# ---------------------------------------------------------------- lids with a slanted rest edge; blink turns them by the pearl angles
def lids():
    P=Part(); x,u,d=frame(EYED); pt=lambda psi,chi,r:EYE+r*(x*np.sin(chi)+(d*np.cos(psi)+u*np.sin(psi))*np.cos(chi))
    up=lambda c:np.interp(np.degrees(c),[-84,-45,0,40,84],[8,15,32,42,43]); lo=lambda c:LOE+4+22*np.sin(np.minimum(abs(c),1.4))**2      # never above UPE / below LOE, else a blink leaves a slit
    n=33; cs=np.radians(np.linspace(-84,84,n))
    for nm,ed,e1,w,r0 in(('up',up,128,'lid_up.L',ER+.0084),('lo',lo,-125,'lid_lo.L',ER+.0052)):
        V=[];U=[]
        for a in range(13):
            for c in cs: e0=ed(c); V.append(pt(np.radians(e0+(e1-e0)*max(a-1,0)/11),c,ER+.0018 if a==0 else r0)); U.append((.5+c/3.2,a/12))
        f=[(a*n+j,a*n+j+1,(a+1)*n+j+1,(a+1)*n+j) for a in range(12) for j in range(n-1)]; P.add(V,f if nm=='up' else [q[::-1] for q in f],U,0,{w:1.})
        if nm=='up':      # lash line, thicker outwards
            c=np.radians(np.linspace(-46,56,33)); t=np.linspace(0,1,33); C=np.array([pt(np.radians(up(k)+.5+7*max(0,q-.85)/.15),k,ER+.0125+.012*max(0,q-.8)/.2) for k,q in zip(c,t)]); r=.0125*np.clip(t*2,.25,1)*np.clip((1-t)/.25,.1,1)
            v,f,uv=sweep(C,r,r*.62,ref=tuple(d),seg=8,cap0=True); P.add(v,f,uv,1,{w:1.})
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
    """longer, broader, flatter muzzle, sloping bridge, larger nostrils, slim cheeks. Nothing changes at the eyeballs, behind the cheeks or below the head."""
    p=np.asarray(p,float); q=p-H; s=np.where(q[:,0]<0,-1.,1.); x=np.abs(q[:,0]); y,z=q[:,1].copy(),q[:,2].copy(); e=EYE-H
    free=ss((np.sqrt((x-e[0])**2+(y-e[1])**2+(z-e[2])**2)-ER-.022)/.09)*ss((z+.46)/.09)*ss((.55-z)/.1)      # free of the eye, not the body
    far=ss((np.sqrt((x-e[0])**2+(y-e[1])**2+(z-e[2])**2)-ER-.022)/.17)      # wider fade for the cheeks, else the skin beside the eye is squeezed
    k=np.stack([x-.112,y+.68,z+.012],1); b=.42*np.exp(-(k**2).sum(1)/.043**2); x=np.maximum(x+k[:,0]*b*np.minimum(x/.06,1),0); z=z+k[:,2]*b      # nostrils
    m=ss((-y-.33)/.33)*free; mid=-.10
    bridge=.080*np.exp(-((y+.45)/.10)**2)*ss((z+.06)/.09)*ss((.21-x)/.15)*free      # fills the step between forehead and nose
    fwd=.060*np.exp(-((z-.09)/.085)**2-((y+.40)/.075)**2)*ss((.16-x)/.16)*free
    ch=np.exp(-((y+.14)/.13)**2)*ss((-.02-y)/.10)*ss((.16-z)/.16)*ss((x-.18)/.18)*free*far
    X=x*(1+.13*m-.13*ch); Y=y-.085*m-fwd; Z=z+(mid-z)*.10*m+bridge
    return H+np.stack([s*X,Y,Z],1)
