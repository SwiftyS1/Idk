"""Final body touch-ups after retopology: deepen the nostrils, then relax any folded faces.
Positions only; faces and vertex order are unchanged.
usage: touchup.py <quad.npz> <body.npz> <out.npz>"""
import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np,bpy,sculpt
from collections import defaultdict
from sculpt import H

def nostrils(v,f):
    c=H+np.array([.112,-.668,-.012])
    m=bpy.data.meshes.new('touchup'); m.from_pydata(v.tolist(),[],[[i for i in x if i>=0] for x in f.tolist()]); N=np.array([x.normal for x in m.vertices]); bpy.data.meshes.remove(m)
    d=np.zeros(len(v))
    for s in(1,-1):
        o=v[np.argmin(np.linalg.norm(v-c*[s,1,1],axis=1))]; e=v-o; e[:,2]*=1.35; R=np.linalg.norm(e,axis=1)
        d+=-.046*np.exp(-(R/.0235)**4)+.0085*np.exp(-((R-.041)/.013)**2)            # pit plus soft rim
    n0=[N[np.argmin(np.linalg.norm(v-c*[s,1,1],axis=1))] for s in(1,-1)]
    return v+np.where(d[:,None]<0,np.where(v[:,:1]>0,n0[0],n0[1]),N)*d[:,None]

def unfold(v,f,g):
    F=np.where(f<0,f[:,:1],f); nb=defaultdict(set)
    for x in f:
        x=[i for i in x if i>=0]
        for i in range(len(x)): nb[x[i]].add(x[i-1]); nb[x[i-1]].add(x[i])
    def folded(v):
        n=np.cross(v[F[:,2]]-v[F[:,0]],v[F[:,3]]-v[F[:,1]]); n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12); return np.where((n*g.grad(v[F].mean(1))).sum(1)<0)[0]
    b0=folded(v); core=set(F[b0].ravel()); I=np.array(sorted(core|{j for i in core for j in nb[i]}),int); it=0
    while len(I) and len(folded(v)) and it<40:
        u=v.copy()
        for i in I: u[i]=v[i]*.5+.5*v[list(nb[i])].mean(0)
        u[I]=g.project(u[I],3); v=u; it+=1
    print('folded faces',len(b0),'->',len(folded(v)),'iterations',it); return v

if __name__=='__main__':
    qf,bf,out=sys.argv[1:4]; q=np.load(qf); d=np.load(bf); g=sculpt.Grid.__new__(sculpt.Grid); g.V,g.lo,g.h=d['V'],d['lo'],float(d['h'])
    v=unfold(nostrils(q['v'].copy(),q['f']),q['f'],g); np.savez(out,v=v,f=q['f']); print('touch-up: max move mm %.1f'%(np.linalg.norm(v-q['v'],axis=1).max()*1000),'->',out)
