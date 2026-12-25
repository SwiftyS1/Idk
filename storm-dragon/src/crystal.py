"""Faceted crystal shards for the storm dragon.
Every side is its own strip without shared corner vertices, so corners stay sharp under smooth shading and each side has its own UVs:
u 0..1 across the side (the glowing edges are at u=0 and u=1), v 0..1 from root to tip, packed into one of the 4 columns of the Crystal texture."""
import numpy as np
from parts import nz

def shard(P,p,d,L,w,t,curl=(0,0,0),side=(1,0,0),sides=4,n=6,belly=.28,root=.62,w8=None,rng=None,m=0,path=None):
    """Add one shard to the Part P.
    p root centre (a little under the skin), d direction, L length, w half width, t half thickness (measured along `side`), curl bend in units of L,
    belly where it is widest (0..1), root width at the root relative to w, sides 4 = blade with a ridge, 5 or 6 = quartz.
    w8 bone weights like {'head':1.}; None binds the whole shard rigidly to the skin under its root. path (n,3) replaces p, d, L and curl."""
    d=nz(np.array(d,float)); s=np.linspace(0,1,n)
    C=np.array(path,float) if path is not None else np.array(p,float)+np.outer(s,d)*L+np.outer(s**2,curl)*L
    n=len(C); s=np.linspace(0,1,n); T=nz(np.gradient(C,axis=0)); a=nz(np.cross(T[0],nz(np.array(side,float))))
    r=np.where(s<belly,root+(1-root)*s/max(belly,1e-6),(1-s)/(1-belly)); th=2*np.pi*np.arange(sides)/sides
    k=np.ones(sides) if rng is None else rng.uniform(.82,1.12,sides); ring=[]
    for i in range(n):
        a=nz(a-T[i]*(a@T[i])); b=np.cross(T[i],a); ring.append(C[i]+r[i]*(np.outer(np.cos(th)*k*w,a)+np.outer(np.sin(th)*k*t,b)))
    order=[]; h=sides//2                                    # opposite sides first: rig.py finds the root from the first 8 vertices
    for i in range(sides):
        for q in(i,(i+h)%sides):
            if q not in order: order.append(q)
    v,uv,first=[],[],[]                                     # ring by ring, so the root ring comes first
    col=(np.zeros(sides,int) if rng is None else rng.integers(0,4,sides))
    for i in range(n-1):
        for q in order: v+=[ring[i][q],ring[i][(q+1)%sides]]; uv+=[((col[q]+.02)/4,s[i]),((col[q]+.98)/4,s[i])]
    base=len(v)
    for q in order: v.append(C[-1]); uv.append(((col[q]+.5)/4,1.))
    f=[]
    for j in range(sides):
        for i in range(n-2): x,y=2*(i*sides+j),2*((i+1)*sides+j); f.append((x,x+1,y+1,y))
        x=2*((n-2)*sides+j); f.append((x,x+1,base+j))
    v=np.array(v); q=f[0]; out=np.cross(v[q[1]]-v[q[0]],v[q[3]]-v[q[0]])@(v[list(q)].mean(0)-(C[0]+C[1])/2)
    P.add(v,f if out>0 else [x[::-1] for x in f],uv,m,w8); return P
