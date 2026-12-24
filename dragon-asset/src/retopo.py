"""Quad retopology: QuadriFlow on the sculpt, symmetrised, re-projected onto the implicit surface."""
import bpy,bmesh,sys,numpy as np,time
sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); import sculpt
d=np.load('body.npz'); g=sculpt.Grid.__new__(sculpt.Grid); g.V,g.lo,g.h=d['V'],d['lo'],float(d['h'])
bpy.ops.wm.read_factory_settings(use_empty=True)
from skimage.measure import marching_cubes
V=g.V.copy(); e=.05*g.h; V=np.where(np.abs(V)<e,np.where(V<0,-e,e),V)   # avoid zero-length edges
v,f,_,_=marching_cubes(V,0,spacing=(g.h,)*3); v=v+g.lo; f=f[:,::-1]; m=bpy.data.meshes.new('b'); m.from_pydata(v.tolist(),[],f.tolist())
bm=bmesh.new(); bm.from_mesh(m); 
# drop tiny floating shells
seen=set(); isl=[]
for a in bm.verts:
    if a in seen: continue
    st=[a]; c=[]; seen.add(a)
    while st:
        x=st.pop(); c.append(x)
        for e in x.link_edges:
            y=e.other_vert(x)
            if y not in seen: seen.add(y); st.append(y)
    isl.append(c)
isl.sort(key=len); print('islands',[len(i) for i in isl]); bmesh.ops.delete(bm,geom=[x for c in isl[:-1] for x in c],context='VERTS')

bmesh.ops.recalc_face_normals(bm,faces=bm.faces); print('nonman in',sum((not e.is_manifold) or (not e.is_contiguous) for e in bm.edges),len(bm.verts))
bm.to_mesh(m); bm.free(); o=bpy.data.objects.new('b',m); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active=o; o.select_set(True)
t=time.time(); n=int(sys.argv[1]); print(bpy.ops.object.quadriflow_remesh(mode='FACES',target_faces=n,use_mesh_symmetry=True,use_preserve_boundary=False,use_preserve_sharp=False),time.time()-t)
assert len(o.data.polygons)<n*2,'quadriflow failed'
bm=bmesh.new(); bm.from_mesh(o.data); np.savez('qf_raw.npz',v=np.array([x.co for x in bm.verts]))
ax=np.array([abs(x.co.x) for x in bm.verts]); print('centre dist hist',np.histogram(ax,[0,1e-6,1e-4,1e-3,2e-3,3e-3,4e-3,5e-3,6e-3,8e-3,.01,.015])[0])
for x in bm.verts:
    if abs(x.co.x)<.0045: x.co.x=0
bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],dist=1e-4,plane_co=(0,0,0),plane_no=(-1,0,0),clear_outer=True)
bd=[x for x in bm.verts if x.is_boundary]; print('bd',len(bd),max(abs(x.co.x) for x in bd))
for x in bd: x.co.x=0
P=np.array([x.co for x in bm.verts]); B=np.array([x.is_boundary for x in bm.verts])
for i in range(3):
    P=g.project(P,3); P[B,0]=0
    if i<2:
        for x in bm.verts: x.co=P[x.index]
        bmesh.ops.smooth_vert(bm,verts=[x for x in bm.verts if not x.is_boundary],factor=.25,use_axis_x=True,use_axis_y=True,use_axis_z=True); P=np.array([x.co for x in bm.verts])
for x in bm.verts: x.co=P[x.index]
geo=bm.verts[:]+bm.edges[:]+bm.faces[:]
bmesh.ops.mirror(bm,geom=geo,merge_dist=1e-5,axis='X'); bmesh.ops.remove_doubles(bm,verts=[x for x in bm.verts if abs(x.co.x)<1e-4],dist=1e-4)
bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4]); bmesh.ops.join_triangles(bm,faces=[f for f in bm.faces if len(f.verts)==3],angle_face_threshold=3.,angle_shape_threshold=3.)
bm.verts.index_update()
from collections import Counter
print('verts',len(bm.verts),'faces',len(bm.faces),Counter(len(f.verts) for f in bm.faces),'nonmanifold',sum(not e.is_manifold for e in bm.edges),'valence',Counter(len(x.link_edges) for x in bm.verts), 'euler',len(bm.verts)-len(bm.edges)+len(bm.faces))
np.savez('quad.npz',v=np.array([x.co for x in bm.verts]),f=np.array([[y.index for y in f.verts]+[-1]*(4-len(f.verts)) for f in bm.faces]))
