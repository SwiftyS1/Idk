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
def grain(w,h,cx,cy,seed,s=1.):
    """soft noise that tiles in u after the sweep fold: cx,cy = cells across"""
    from scipy.ndimage import zoom
    r=np.random.default_rng(seed).random((cy+4,cx+4)); a=zoom(r,(h/cy,w/cx),order=3)[:h,:w]; return ((a-a.mean())/a.std()*s).clip(-2.5,2.5)
def t_horn(n=1024):
    u,v=uvg(n,n); wob=.004*np.sin(4*np.pi*u)+.0025*np.sin(12*np.pi*u+1.3); a=np.clip((.80-v)/.45,0,1)*st(.0,.06,v)      # same fade as the modelled ridges
    ring=np.sin((v+wob)*2*np.pi*13); fine=np.sin((v+wob*1.6)*2*np.pi*52+.9*np.sin(v*31)); lg=np.sin(28*np.pi*u+2*np.sin(v*7)); fib=grain(n,n,230,9,3); cl=grain(n,n,5,9,8); tip=st(.62,.97,v); cut=np.exp(-((1+ring)/.035)**2)*a*st(-1.6,.6,grain(n,n,9,26,4))      # 13 rings = the modelled ones; cut = the crisp line in each groove
    c=mx(flat(hc('CDB899'),u),HORN,st(.0,.32,v)); c=mx(c,hc('F8F1E4'),st(.50,1,v)*.80); c=mx(c,hc('D9C6B4'),st(.2,1.6,cl)*.18*(1-tip)); c=mx(c,hc('F3E9DA'),st(.2,1.6,-cl)*.25)
    c=mx(c,hc('B3A08A'),st(.2,1,-ring)**2*a*.30); c=mx(c,hc('FDF8EE'),st(.1,1,ring)*a*.30); c=mx(c,hc('B9A78F'),st(.55,1,-fine)*a*.22); c=mx(c,hc('8E7B68'),cut*.55)
    c=mx(c,hc('BCA98E'),st(.5,2.2,fib)*.20*(1-tip)); c=mx(c,hc('FBF4E7'),st(.5,2.2,-fib)*.20*(1-tip)); c=mx(c,hc('D8CAB0'),st(.4,1,lg)*.07*(1-tip)); c=mx(c,VIO,(1-st(0,.05,v))*.22)
    return c,.37+.06*st(0,1,-ring)*a+.025*fib*(1-tip)-.21*tip,nrm(.00022*fine*a+.00010*fib*(1-tip)*st(0,.08,v)+.0004*lg*(1-v)-.0011*cut,.45,.95)
def t_spike(n=1024):
    u,v=uvg(n,n); e=np.exp(-((u-.25)/.045)**2); keel=np.exp(-(np.minimum(u,np.abs(.5-u))/.035)**2); fl=np.sin(2*np.pi*(16*u+.6*v)); fl2=np.sin(2*np.pi*(37*u-.5*v)+1.7*np.sin(9*v)); cl=grain(n,n,6,4,12)
    c=mx(flat(PEARL,u),SILVER,st(.08,.55,v)*.72); c=mx(c,LAV,st(.32,.80,v)*.78); c=mx(c,hc('A9BFE2'),st(.55,.85,v)*.66); c=mx(c,ICE,st(.68,.97,v)*.85)      # pearl root, lavender body, icy tip
    c=mx(c,hc('F6E9F0'),st(.2,1.8,cl)*.18*(1-st(.5,.8,v))); c=mx(c,hc('FAF8FC'),e*.50*(1-.4*v)); c=mx(c,ICE,keel*.45*st(.15,.6,v)); c=mx(c,VIO,st(.35,1,-fl)*.16*(1-st(.75,1,v))+st(.5,1,-fl2)*.06); c=mx(c,VIO,(1-st(.0,.20,v))*.16)
    return c,.41-.09*keel+.03*st(.5,1,-fl)-.08*st(.75,1,v),nrm(.0009*keel+.0004*fl*(1-e)+.00010*fl2*(1-e),.22,.25)
def t_wingbone(n=1024):
    u,v=uvg(n,n); end=1-st(0,.16,v)*st(0,.16,1-v); und=.5-.5*np.cos(4*np.pi*u); cl=grain(n,n,5,8,21)
    wr=np.sin(2*np.pi*(46*v+.35*np.sin(4*np.pi*u))); sc=np.sin(24*np.pi*u+np.pi*np.floor(v*30))*np.sin(np.pi*((v*30)%1))
    c=mx(flat(PEARL,u),SILVER,.20+.28*und); c=mx(c,hc('F6EBF1'),st(.0,1.8,cl)*.35); c=mx(c,hc('DDE6F6'),st(.0,1.8,-cl)*.35); c=mx(c,LAV,end*.50+.15*und); c=mx(c,VIO,st(.3,1,-wr)*end*.24); c=mx(c,SILVER*.93,st(0,1,-sc)*.18*(1-end)); c=mx(c,hc('FBFAFD'),st(.3,1,sc)*.32*(1-end))
    return c,.41+.05*end-.03*(1-und),nrm(.0005*wr*end+.0005*sc*(1-end),.20,.70)
def t_scale(n=512):
    A=[]
    for k_,t in enumerate(np.random.default_rng(5).permutation(np.linspace(0,1,8))):           # tile order k = col + 4*row, row 0 = low v
        a=(np.arange(n)+.5)/n; u,v=np.meshgrid((a-.03)/.94,(a-.02)/.96); u=np.clip(u,0,1); v=np.clip(v,0,1)      # undo the atlas gutter of remap()
        x=(u-.5)*2; ang=np.arctan2(x,v+.35); rad=np.hypot(x*.8,v+.12); gr=np.sin(13*np.pi*rad); keel=np.exp(-(x/.16)**2)*st(.05,.35,v)*(1-st(.75,1,v)); m=np.maximum(v,np.abs(x)*.94); rim=np.exp(-((m-.80)/.075)**2)*st(.25,.6,v)
        ray=np.sin(ang*34+1.3*np.sin(rad*9+k_))*st(.18,.5,v)*(1-st(.7,.85,m))
        base=mx(flat(PEARL,u),mx(hc('F5EDF1')[None],hc('E4ECF8'),np.array([t]))[0],np.full_like(u,.55)); base=mx(base,SILVER,np.full_like(u,.48))      # silver-blue, each scale leaning to rose or blue
        c=mx(base,SILVER,(1-st(.05,.55,v))*.66); c=mx(c,VIO,(1-st(.0,.24,v))*.34); c=mx(c,hc('F6F8FC'),keel*.45+.18*st(.35,.7,v)*(1-np.abs(x)))
        c=mx(c,SILVER,st(.35,1,-gr)*.10*(1-rim)+st(.3,1,-ray)*.12); c=mx(c,ICE,st(.52,.80,v)*(1-.55*np.abs(x))*.42); c=mx(c,hc('FDFDFF'),rim*.62)      # icy tip, thin satin rim
        c=mx(c,mx(SILVER[None],VIO,np.array([.50]))[0],st(.90,1,m)*.60)
        A.append((c,.37+.05*st(0,1,-gr)-.05*keel+.05*t-.14*rim,nrm(.0009*keel+.00010*gr*(1-rim)+.00007*ray+.0005*rim,.055,.075)))
    return tuple(np.concatenate([np.concatenate([A[r*4+k][j] for k in range(4)],1) for r in range(2)],0) for j in range(3))
def t_plate(n=1024):
    u,v=uvg(n,n); x=np.abs(u-.5)*2; bow=v+.05*x**2; ln=np.sin(2*np.pi*(9*bow+.12*np.sin(3*np.pi*(u-.5)+np.pi/2))); a=st(.12,.3,v)*(1-st(.72,.86,v))
    c=mx(flat(hc('E2D0B0'),u),IVORY,st(0,.42,v)); c=mx(c,hc('FFF8EA'),np.exp(-((bow-.58)/.16)**2)*(1-x**2)*.65); c=mx(c,CHAMP,np.exp(-((bow-.86)/.075)**2)*.80)
    c=mx(c,hc('E6CFA4'),st(.35,1,-ln)*a*.12); c=mx(c,hc('F7E6D8'),(1-st(.15,.55,v))*.25*(1-x**2)); c=mx(c,mx(IVORY[None],PEARL,np.array([.40]))[0],st(.45,.98,x)*.94); c=mx(c,hc('C6AE88'),st(.94,1,v)*.6*(1-.75*st(.6,1,x)))      # sides fade into the cream of the skin (materials.CREAM)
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
    near=np.exp(-(dist/.17)**1.4)*sg; tight=np.exp(-(dist/.050)**2)*sg; root=1-st(0,.34,v); s_=W/2048; vn=veins(W,H); v2=veins(W,H,23); soft=gaussian_filter(vn,9*s_); mid=gaussian_filter(vn,2.2*s_); deep=gaussian_filter(v2,5*s_)      # crisp vein, its halo, and a second blurred layer below
    m=np.sin(np.pi*t); fold=np.sin(6*np.pi*t+.8*np.sin(3*v))*m*st(.25,.9,v); edge=st(.955,.995,v); cl=grain(W,H,16,7,31)*m                      # m=0 on the bones: no seam there
    c=mx(flat(LAV,u),hc('E2D9EC'),m**1.4*st(.1,.75,v)*.80); c=mx(c,hc('E9D5E4'),st(.0,1.8,cl)*.30); c=mx(c,hc('CBD3EC'),st(.0,1.8,-cl)*.30)
    c=mx(c,VIO,near*.60+root*.42*(1-.4*near)); c=mx(c,hc('6F6690'),tight*.55); c=mx(c,hc('B3A7C9'),st(.2,1,-fold)*.35)
    c=mx(c,hc('A596C4'),deep*.55); c=mx(c,hc('A08FBE'),soft*.75); c=mx(c,hc('8A7EAA'),mid*.38); c=mx(c,hc('7C709B'),vn*.40); c=mx(c,hc('EDE8F5'),st(.80,.95,v)*.30); c=mx(c,VIO,edge*.45)
    return c,.45-.05*mid+.05*root,nrm(.0009*mid+.0004*deep+.0022*fold,1.9,.85)
def tex_parts(out=None):
    out=out or OUT; os.makedirs(out,exist_ok=True)
    wr=lambda n,a:Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)[::-1]).save(f'{out}/{n}.png',compress_level=7)
    for n in('horn','spike','wingbone','scale','plate','membrane'):
        c,r,nm=globals()['t_'+n](); wr(n+'_basecolor',c); wr(n+'_roughness',np.stack([np.ones_like(r),r,np.zeros_like(r)],-1)); wr(n+'_normal',nm)
if __name__=='__main__':
    import sys; tex_parts(sys.argv[1] if len(sys.argv)>1 else None)
