"""Eye maps for the polar UV of parts.eyes(): uv radius = .5*(theta/pi)^.6, theta = angle from gaze (materials.remap); u -> +X (screen right from the front), v -> up, for BOTH eyes.
make(outdir, size=2048) -> dict(base=, rough=, emit=) of PNG paths. basecolor/emission are sRGB; roughness is Non-Color with the value in G (R=1 AO, B=0 metal)."""
import numpy as np, os
from PIL import Image
from scipy.ndimage import gaussian_filter
hx=lambda h:np.array([int(h[i:i+2],16) for i in(1,3,5)])/255.
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)
st=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
IRIS,PUPIL=45.,27.          # angular radii in degrees; the lids expose about 47-54
OBS,ICE=lin(hx('#10121D')),lin(hx('#BDE8FF'))
def make(outdir,size=2048):
    os.makedirs(outdir,exist_ok=True); g=(np.arange(size)+.5)/size-.5; X,Y=np.meshgrid(g,-g); r=180*np.minimum(2*np.hypot(X,Y),1.)**(1/.6); a=np.arctan2(Y,X)
    x,y=r*np.cos(a),r*np.sin(a)                                   # degrees; image row 0 = v 1
    mix=lambda A,B,m:A*(1-m[...,None])+B*m[...,None]
    c=np.broadcast_to(lin(hx('#F4F3F8')),(size,size,3)).copy()
    c=mix(c,lin(hx('#B9BDD2')),st(46,74,r)*.75); c=mix(c,lin(hx('#8F87A7')),st(20,52,y)*(r>IRIS-3)*.35)   # shade under the upper lid
    rr=(r-PUPIL)/(IRIS-PUPIL); rng=np.random.default_rng(4); fib=np.zeros_like(r)                       # iris: 0 at the pupil, 1 at the rim
    for k in(41,59,83,113,149,191): fib+=np.sin(a*k+rng.uniform(0,6.28)+rng.uniform(.5,1.6)*np.sin(a*rng.integers(3,8)+rr*rng.uniform(1.,2.4)))/(k/41)**.35      # whole numbers: closed ring, no seam
    fib=st(-1.9,1.9,fib); fine=.5+.5*np.sin(a*170+2.*np.sin(a*11)+rr*2.)
    low=st(-.12,1.,-np.sin(a)); glow=low**1.6                                                          # light gathers in the lower half, the lid shades the upper half
    iris=mix(np.broadcast_to(lin(hx('#0A0E22')),c.shape),lin(hx('#223E80')),(.05+.85*glow)*st(-.05,.55,rr)); iris=mix(iris,lin(hx('#5F96DC')),glow*np.exp(-((rr-.56)/.27)**2)*(.42+.58*fib)*.78)
    iris=mix(iris,lin(hx('#0A0F28')),st(.35,.95,1-fib)*.34*st(.02,.3,rr)); iris=mix(iris,lin(hx('#8FC0F2')),fine*fib*glow*np.exp(-((rr-.42)/.22)**2)*.28)
    coll=np.exp(-((rr-.20-.05*fib)/.055)**2); iris=mix(iris,lin(hx('#4F6FC4')),coll*(.03+.42*glow))                                                     # thin ruff around the pupil: gives the iris its step in depth
    cres=np.exp(-((rr-.58)/.20)**2)*st(.45,1.,-np.sin(a))*(.45+.55*fib)
    iris=mix(iris,ICE,cres*.30); iris=mix(iris,OBS*.5,st(.66,.97,rr)); iris=mix(iris,OBS*.40,1-st(-.09,.13,rr+.05*(fib-.5)))
    c=mix(c,iris,1-st(IRIS-.9,IRIS+.9,r))
    def spot(cx,cy,rx,ry,rot,soft): 
        q=np.radians(rot); u=(x-cx)*np.cos(q)+(y-cy)*np.sin(q); v=-(x-cx)*np.sin(q)+(y-cy)*np.cos(q); return 1-st(1-soft,1+soft,np.hypot(u/rx,v/ry))
    hl=np.maximum(spot(-14,16,9.5,11.5,20,.10),spot(14,-17,4.4,4.0,0,.16)*.85); hl=np.maximum(hl,spot(-24.5,2.5,2.4,2.4,0,.2)*.6)
    c=mix(c,np.ones(3),hl); e=hl[...,None]*np.array([1,1,1.])+cres[...,None]*lin(hx('#7FB4F0'))*.13*(1-st(IRIS-3,IRIS,r))[...,None]
    ro=.10+.14*st(IRIS,IRIS+12,r)
    h=gaussian_filter(fib*(1-st(IRIS-3,IRIS,r))*st(PUPIL,PUPIL+3,r),3*size/2048); gy,gx=np.gradient(h); k=1.2*size/2048*6; nrm=np.stack([-gx*k,gy*k,np.ones_like(h)],-1); nrm=nrm/np.linalg.norm(nrm,axis=-1,keepdims=True)*.5+.5
    o={}
    for n,im in(('basecolor',srgb(np.clip(c,0,1))),('emission',srgb(np.clip(e,0,1))),('roughness',np.stack([np.ones_like(ro),ro,0*ro],-1)),('normal',nrm)):
        o[n]=os.path.join(outdir,f'eye_{n}.png'); Image.fromarray((im*255+.5).astype(np.uint8)).save(o[n],optimize=False,compress_level=4)
    return o
# suggested Principled values
PARAMS=dict(Eye=dict(coat=1.0,coat_rough=.03,ior=1.45,emission_strength=.9),
 Lash=dict(base='#2B2838',rough=.45,coat=.25),Skin_Lid=dict(base='#DEDCE8',rough=.42,coat=.12,subsurface=.12))
if __name__=='__main__':
    import sys; print(make(sys.argv[1] if len(sys.argv)>1 else '.'))
