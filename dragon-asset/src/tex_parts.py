"""Refined accessory textures for materials.py: Horn, Spike, WingBone, Scale (4x2 atlas), Plate, Membrane.
Drop-in: tex_parts() needs only save/orm-style output (<tex>_basecolor/_roughness/_normal.png, row 0 = v 1, roughness in G, normal OpenGL +Y).
UV facts: sweeps fold u to 0..0.5, v root->tip; membrane bones sit at u=k/5, v wrist->free edge. EARS have 3 panels: scale their u by EAR_U."""
import numpy as np, os
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
EAR_U=3/5; OUT='tex'
hc=lambda h:np.array([int(h[i:i+2],16) for i in(0,2,4)])/255.
PEARL,SILVER,IVORY,CHAMP,LAV,VIO,HORN,ICE=map(hc,('F2F0F5','C7D2E5','FFF0D6','F1DDB4','C8BDD9','8F87A7','E8DDC8','BDE8FF'))
def st(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def mx(a,b,t): return a+(b-a)*np.clip(t,0,1)[...,None]
def uvg(w,h): return np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h)      # row 0 = v 0 while working
def flat(c,u): return np.broadcast_to(c,u.shape+(3,)).copy()
def nrm(h,Su,Sv):
    """tangent normal from height h in scene units; Su,Sv = physical size of the 0..1 UV range"""
    H,W=h.shape; gy,gx=np.gradient(h); n=np.stack([-gx*W/Su,-gy*H/Sv,np.ones_like(h)],-1); return n/np.linalg.norm(n,axis=-1,keepdims=True)*.5+.5
def t_horn(n=1024):
    u,v=uvg(n,n); wob=.004*np.sin(4*np.pi*u)+.0025*np.sin(12*np.pi*u+1.3); a=np.clip((.80-v)/.45,0,1)*st(.0,.06,v)      # same fade as the modelled ridges
    ring=np.sin((v+wob)*2*np.pi*13); fine=np.sin((v+wob*1.6)*2*np.pi*39); lg=np.sin(28*np.pi*u+2*np.sin(v*7))      # 13 rings = the modelled ones
    c=mx(flat(hc('CDBB9C'),u),HORN,st(.0,.35,v)); c=mx(c,hc('F6EEDF'),st(.55,1,v)*.75)
    c=mx(c,hc('A8967F'),st(-.2,1,-ring)*a*.13); c=mx(c,hc('FBF5E8'),st(.0,1,ring)*a*.12); c=mx(c,hc('BFAF97'),st(.2,1,-fine)*a*.05); c=mx(c,hc('D8CAB0'),st(.4,1,lg)*.10)
    return c,.30+.04*st(0,1,-ring)*a-.08*st(.6,1,v),nrm(.00012*fine*a+.0006*lg*(1-v),.45,.95)
def t_spike(n=1024):
    u,v=uvg(n,n); e=np.exp(-((u-.25)/.045)**2); keel=np.exp(-(np.minimum(u,np.abs(.5-u))/.035)**2); fl=np.sin(2*np.pi*(16*u+.6*v))
    c=mx(flat(PEARL,u),SILVER,st(.10,.60,v)*.8); c=mx(c,LAV,st(.5,1,v)*.85); c=mx(c,VIO,st(.78,1,v)*.35)
    c=mx(c,PEARL,e*.55*(1-.5*v)); c=mx(c,ICE,keel*.35*st(.2,.7,v)); c=mx(c,VIO,st(.5,1,-fl)*.10)
    return c,.40-.08*keel+.03*st(.5,1,-fl),nrm(.0009*keel+.0004*fl*(1-e),.22,.25)
def t_wingbone(n=1024):
    u,v=uvg(n,n); end=1-st(0,.16,v)*st(0,.16,1-v); und=.5-.5*np.cos(4*np.pi*u)
    wr=np.sin(2*np.pi*(46*v+.35*np.sin(4*np.pi*u))); sc=np.sin(24*np.pi*u+np.pi*np.floor(v*30))*np.sin(np.pi*((v*30)%1))
    c=mx(flat(PEARL,u),SILVER,.30+.25*und); c=mx(c,LAV,end*.45); c=mx(c,VIO,st(.3,1,-wr)*end*.22); c=mx(c,SILVER*.93,st(0,1,-sc)*.16*(1-end)); c=mx(c,hc('FBFAFD'),st(.3,1,sc)*.30*(1-end))
    return c,.42+.05*end,nrm(.0005*wr*end+.0005*sc*(1-end),.20,.70)
def t_scale(n=512):
    A=[]
    for t in np.random.default_rng(5).permutation(np.linspace(0,1,8)):           # tile order k = col + 4*row, row 0 = low v
        a=(np.arange(n)+.5)/n; u,v=np.meshgrid((a-.03)/.94,(a-.02)/.96); u=np.clip(u,0,1); v=np.clip(v,0,1)      # undo the atlas gutter of remap()
        x=(u-.5)*2; ang=np.arctan2(x,v+.35); rad=np.hypot(x*.8,v+.12); ray=np.sin(ang*26); gr=np.sin(13*np.pi*rad); keel=np.exp(-(x/.16)**2)*st(.05,.35,v)*(1-st(.75,1,v)); rim=st(.62,.80,np.maximum(v,np.abs(x)*.82))
        base=mx(flat(PEARL,u),mx(SILVER[None],PEARL,np.array([.30]))[0],np.full_like(u,.24*t))      # pearl body, slight tonal variety
        c=mx(base,SILVER,(1-st(.05,.50,v))*.62); c=mx(c,VIO,(1-st(.0,.22,v))*.30); c=mx(c,hc('FAF8FC'),keel*.45)
        c=mx(c,SILVER,st(.35,1,-gr)*.12*(1-rim)); c=mx(c,ICE,rim*.10*st(.3,.7,v)); c=mx(c,mx(SILVER[None],VIO,np.array([.45]))[0],st(.90,1,np.maximum(v,np.abs(x)*.96))*.55)
        A.append((c,.31+.06*st(0,1,-gr)-.06*keel+.05*t,nrm(.0009*keel+.00010*gr*(1-rim),.055,.075)))
    return tuple(np.concatenate([np.concatenate([A[r*4+k][j] for k in range(4)],1) for r in range(2)],0) for j in range(3))
def t_plate(n=1024):
    u,v=uvg(n,n); x=np.abs(u-.5)*2; bow=v+.05*x**2; ln=np.sin(2*np.pi*(9*bow+.12*np.sin(3*np.pi*(u-.5)+np.pi/2))); a=st(.12,.3,v)*(1-st(.72,.86,v))
    c=mx(flat(hc('E2D0B0'),u),IVORY,st(0,.42,v)); c=mx(c,hc('FFF8EA'),np.exp(-((bow-.58)/.16)**2)*(1-x**2)*.65); c=mx(c,CHAMP,np.exp(-((bow-.86)/.075)**2)*.80)
    c=mx(c,hc('E6CFA4'),st(.35,1,-ln)*a*.12); c=mx(c,mx(IVORY[None],PEARL,np.array([.7]))[0],st(.72,1,x)*.75); c=mx(c,hc('C6AE88'),st(.94,1,v)*.6)
    return c,.36-.08*np.exp(-((bow-.86)/.09)**2)+.04*st(.2,1,-ln)*a,nrm(.00018*ln*a*(1-x**4),.34,.11)
def veins(W,H,seed=7):
    """tapered, branching veins that leave the bones and never cross into the next panel"""
    q=2; im=Image.new('L',(W*q,H*q),0); d=ImageDraw.Draw(im); rng=np.random.default_rng(seed); pw=1/5
    def grow(u,v,ang,L,wd,p,dep):
        n=26; s_=L/n; bend=rng.uniform(-.45,.45); kids=sorted(rng.uniform(.25,.85,3 if dep==0 else 2)*n) if dep<2 else []; side=rng.choice([-1,1])
        for i in range(n):
            k=1-i/n; ang+=bend/n+.030*np.sin(i*.55+u*40); u2=u+np.sin(ang)*s_*.62; v2=v+np.cos(ang)*s_
            if (i>1 and not p*pw+.004<u2<(p+1)*pw-.004) or v2>.985: break
            w=max(1.,wd*(.25+.75*k)*q); g=int(255*(.35+.65*k)*(1-.22*dep)); d.line([u*W*q,v*H*q,u2*W*q,v2*H*q],fill=g,width=int(round(w))); d.ellipse([u2*W*q-w/2,v2*H*q-w/2,u2*W*q+w/2,v2*H*q+w/2],fill=g); u,v=u2,v2
            while kids and i>=kids[0]: kids.pop(0); grow(u,v,ang+side*rng.uniform(.45,.75),L*k*.55+.03,wd*.6,p,dep+1); side=-side
    for p in range(5):
        for v0 in(.10,.27,.45,.63,.80):
            for s in(0,1): grow((p+s)*pw+(.003-.006*s),v0+rng.uniform(-.05,.05),(1-2*s)*rng.uniform(.50,.72),rng.uniform(.30,.42),4.2*W/2048,p,0)
    return gaussian_filter(np.asarray(im.resize((W,H),Image.LANCZOS),float)/255,.8*W/2048)
def t_membrane(W=2048,H=1024):
    u,v=uvg(W,H); t=(u*5)%1; k=np.round(u*5); dist=np.abs(u*5-k); sg=np.array([1,1,1,1,.45,.35])[k.astype(int)]      # the last two edges carry no strut
    near=np.exp(-(dist/.13)**1.5)*sg; tight=np.exp(-(dist/.045)**2)*sg; root=1-st(0,.30,v); vn=veins(W,H); soft=gaussian_filter(vn,7*W/2048)
    m=np.sin(np.pi*t); fold=np.sin(6*np.pi*t+.8*np.sin(3*v))*m*st(.25,.9,v); edge=st(.955,.995,v)                      # m=0 on the bones: no seam there
    c=mx(flat(LAV,u),hc('DCD3E8'),m**1.5*st(.1,.75,v)*.70); c=mx(c,VIO,near*.50+root*.35); c=mx(c,hc('766D92'),tight*.40); c=mx(c,hc('B3A7C9'),st(.2,1,-fold)*.35)
    c=mx(c,hc('A493BE'),soft*.55); c=mx(c,VIO,vn*.62); c=mx(c,hc('E9E3F1'),st(.80,.95,v)*.25); c=mx(c,VIO,edge*.45)
    return c,.46-.05*vn+.05*root,nrm(.0010*vn+.0022*fold,1.9,.85)
def tex_parts(out=None):
    out=out or OUT; os.makedirs(out,exist_ok=True)
    wr=lambda n,a:Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)[::-1]).save(f'{out}/{n}.png',compress_level=7)
    for n in('horn','spike','wingbone','scale','plate','membrane'):
        c,r,nm=globals()['t_'+n](); wr(n+'_basecolor',c); wr(n+'_roughness',np.stack([np.ones_like(r),r,np.zeros_like(r)],-1)); wr(n+'_normal',nm)
if __name__=='__main__':
    import sys; tex_parts(sys.argv[1] if len(sys.argv)>1 else None)
