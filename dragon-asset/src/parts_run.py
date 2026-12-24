import sys,time,pickle; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); import numpy as np,sculpt,parts,multiprocessing as mp
d=np.load('body.npz'); g=sculpt.Grid.__new__(sculpt.Grid); g.V,g.lo,g.h=d['V'],d['lo'],float(d['h'])
def run(n):
    f=getattr(parts,n); t=time.time(); r=f(g) if n in('spikes','brows','wings','ears') else f(parts.Skin()) if n=='claws' else f(); return n,([x.get() for x in r] if isinstance(r,tuple) else r.get())
def pl(_): p=parts.plates(g); s=parts.scales(g,np.vstack(parts.plates(g,False).v),parts.Skin()); return p.get(),s.get()
if __name__=='__main__':
    with mp.get_context('fork').Pool(4) as P:
        a=P.apply_async(pl,(0,)); R=dict(P.map(run,['wings','ears','horns','spikes','tailtip','claws','eyes','lids','brows','tongue']))
        R['plates'],R['scales']=a.get()
    for k in('wings','ears'): R[k+'_bones'],R[k+'_membrane']=R.pop(k)
    pickle.dump(R,open('parts.pkl','wb')); print({k:(len(v[0]),len(v[1])) for k,v in R.items()}); print({k:bool(np.isnan(v[0]).any()) for k,v in R.items() if np.isnan(v[0]).any()})
