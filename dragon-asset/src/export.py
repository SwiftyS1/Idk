"""python export.py in.blend [outdir] [--tex N]
Game-ready export. Every action is sampled on the full rig (IK, constraints, drivers), then written to a clean
deform-only skeleton, so the GLB and FBX need nothing Blender-specific. The input .blend is never modified."""
import bpy,sys,os,json,tempfile,numpy as np
from mathutils import Matrix
FPS=24
def clear_pose(rig):
    for pb in rig.pose.bones:
        pb.matrix_basis.identity()
        for k in list(pb.keys()):
            if isinstance(pb[k],(int,float)) and not isinstance(pb[k],bool):
                try: pb[k]=type(pb[k])(pb.id_properties_ui(k).as_dict().get('default',0))
                except TypeError: pb[k]=type(pb[k])(0)
def set_action(rig,act):
    ad=rig.animation_data or rig.animation_data_create(); ad.use_nla=False; clear_pose(rig); ad.action=act
    if act and ad.action_slot is None:
        s=[x for x in ad.action_suitable_slots]
        if s: ad.action_slot=s[0]
def rig_actions(rig):
    """actions that animate this rig, minus ACTION-constraint sources (pose libraries for drivers)"""
    src={c.action for pb in rig.pose.bones for c in pb.constraints if c.type=='ACTION' and c.action}
    named={'Idle','Walk','Run','Jump','Fly','Sit','Curious','WingFold'}; out=[]
    for a in bpy.data.actions:
        fc=[f.data_path for f in a.fcurves]
        if any(p.startswith('pose.bones') for p in fc) and (a.name in named or a not in src): out.append(a)
    return out
def frames(a): s,e=(a.frame_start,a.frame_end) if a.use_frame_range else a.frame_range; return range(int(round(s)),int(round(e))+1)
def deform_objs(rig): return [o for o in bpy.data.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers)]

def sample(rig,meshes):
    S=bpy.context.scene; dn=[b.name for b in rig.data.bones if b.use_deform]; keys=[(o,k.name) for o in meshes if o.data.shape_keys for k in o.data.shape_keys.key_blocks[1:]]; out={}
    for a in rig_actions(rig):
        set_action(rig,a); M=[];K=[]
        for f in frames(a):
            S.frame_set(f); dg=bpy.context.evaluated_depsgraph_get(); r=rig.evaluated_get(dg); M.append([np.array(r.pose.bones[n].matrix) for n in dn])
            K.append([o.evaluated_get(dg).data.shape_keys.key_blocks[k].value for o,k in keys])
        out[a.name]=(np.array(M),np.array(K).reshape(len(M),-1))
    set_action(rig,None); return dn,keys,out

def split_scale(dn,data):
    """Joints that scale (breathing) would shear their children, which GLB/FBX cannot store. Keep the joint rigid
    and give its scale to a leaf '<name>_scale', which also takes over the skin weights."""
    hit=[]
    for i,n in enumerate(dn):
        sc=np.concatenate([np.linalg.norm(M[:,i,:3,:3],axis=1) for M,_ in data.values()])
        if np.abs(sc-1).max()>1e-4: hit.append(n)
    for n in hit:
        i=dn.index(n)
        for a,(M,K) in data.items():
            R=M[:,i].copy(); u,_,vt=np.linalg.svd(R[:,:3,:3]); R[:,:3,:3]=u@vt; X=np.concatenate([M,M[:,i:i+1]],1); X[:,i]=R; data[a]=(X,K)
        dn.append(n+'_scale')
    return hit
def clean_rig(rig,dn,hit):
    """new armature holding only deform bones, same rest pose, nearest deform ancestor as parent"""
    A=bpy.data.armatures.new('Dragon_Skeleton'); r=bpy.data.objects.new('Dragon_Rig',A); bpy.context.scene.collection.objects.link(r); r.matrix_world=rig.matrix_world
    src=[(b.name,b.matrix_local.copy(),b.length,next((p.name for p in b.parent_recursive if p.use_deform),None)) for b in rig.data.bones if b.use_deform]
    for o in bpy.context.selected_objects: o.select_set(False)
    bpy.context.view_layer.objects.active=r; bpy.ops.object.mode_set(mode='EDIT')
    A.edit_bones.new('root_joint').tail=(0,.2,0)
    for n,m,L,_ in src: e=A.edit_bones.new(n); e.tail=(0,L,0); e.matrix=m; e.length=L
    for n,_,_,p in src: A.edit_bones[n].parent=A.edit_bones[p or 'root_joint']
    for n,m,L,_ in src:
        if n in hit: e=A.edit_bones.new(n+'_scale'); e.tail=(0,L,0); e.matrix=m; e.length=L; e.parent=A.edit_bones[n]
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in r.pose.bones: pb.rotation_mode='QUATERNION'
    return r

def curves(act,path,data,group=None):
    data=np.asarray(data,float).reshape(len(data),-1); n=len(data)
    for i in range(data.shape[1]):
        c=act.fcurves.new(path,index=i,action_group=group) if group else act.fcurves.new(path); c.keyframe_points.add(n)
        c.keyframe_points.foreach_set('co',np.column_stack([np.arange(n),data[:,i]]).ravel()); c.keyframe_points.foreach_set('interpolation',[1]*n); c.update()
def write_actions(r,dn,keys,data):
    rest={b.name:np.array(b.matrix_local) for b in r.data.bones}; par={b.name:b.parent.name if b.parent else None for b in r.data.bones}; ix={n:i for i,n in enumerate(dn)}; tracks={}
    for name,(M,K) in data.items():
        a=bpy.data.actions.new('EXP_'+name); a.use_fake_user=True; n=len(M)
        realised={'root_joint':np.repeat(rest['root_joint'][None],n,0)}
        for bn in [b.name for b in r.data.bones]:                       # parents first
            if bn=='root_joint': continue
            p=par[bn]; L=np.linalg.inv(rest[p])@rest[bn]; B=np.linalg.inv(realised[p]@L)@M[:,ix[bn]]
            q=[];t=[];s=[]
            for m in B:
                l,ro,sc=Matrix(m).decompose()
                if q and ro.dot(q[-1])<0: ro.negate()
                q.append(ro);t.append(l);s.append(sc)
            realised[bn]=realised[p]@L@np.array([Matrix.LocRotScale(*x) for x in zip(t,q,s)])
            bp=f'pose.bones["{bn}"].'; curves(a,bp+'location',[tuple(x) for x in t],bn); curves(a,bp+'rotation_quaternion',[tuple(x) for x in q],bn); curves(a,bp+'scale',[tuple(x) for x in s],bn)
        err=max(np.abs(realised[b][:,:3,3]-M[:,ix[b],:3,3]).max() for b in dn); ert=max(np.abs(realised[b]-M[:,ix[b]]).max() for b in dn); print(f'  {name}: {n} frames, joint error {err:.2e}, matrix (shear) error {ert:.2e}')
        tr=[(r,a)]
        for o in {o for o,_ in keys}:
            ka=bpy.data.actions.new(f'EXPK_{name}_{o.name}'); ka.use_fake_user=True
            for j,(oo,k) in enumerate(keys):
                if oo==o: curves(ka,f'key_blocks["{k}"].value',K[:,j])
            tr.append((o.data.shape_keys,ka))
        tracks[name]=tr
    return tracks

def fix_materials(texmax,tmp):
    """rewire every Principled input to a plain image or constant and shrink the textures"""
    notes=[]
    def up(sock,seen=()):
        for l in sock.links:
            if l.from_node.type=='TEX_IMAGE': return l.from_node
            for i in l.from_node.inputs:
                r=up(i)
                if r: return r
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        nt=m.node_tree; p=next((n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not p: notes.append(f'{m.name}: no Principled BSDF'); continue
        for nm in('Base Color','Roughness','Metallic','Emission Color','Alpha'):
            i=p.inputs[nm]
            if not i.links: continue
            l=i.links[0]; ok=l.from_node.type in('TEX_IMAGE','SEPARATE_COLOR')
            if not ok:
                t=up(i); notes.append(f'{m.name}.{nm}: procedural chain replaced by '+('its image' if t else 'its default value'))
                if t: nt.links.new(t.outputs[0],i)
                else: nt.links.remove(l)
        n=p.inputs['Normal']
        if n.links and n.links[0].from_node.type!='NORMAL_MAP':
            q=[n.links[0].from_node]; nm=None
            while q and not nm:
                x=q.pop(); nm=x if x.type=='NORMAL_MAP' else None; q+=[l.from_node for i in x.inputs for l in i.links]
            notes.append(f'{m.name}.Normal: '+('bump chain reduced to its normal map' if nm else 'procedural bump dropped'))
            nt.links.remove(n.links[0]) if not nm else nt.links.new(nm.outputs[0],n)
    for im in list(bpy.data.images):
        if not im.size[0] or im.source not in('FILE','GENERATED'): continue
        w,h=im.size; lim=texmax
        if max(w,h)>lim: k=lim/max(w,h); im.scale(int(w*k),int(h*k)); notes.append(f'{im.name}: {w}->{im.size[0]} px')
        # opaque maps -> JPEG (universal support); anything with real alpha stays PNG
        px=np.empty(im.size[0]*im.size[1]*im.channels,np.float32); im.pixels.foreach_get(px); alpha=im.channels==4 and px[3::4].min()<.996
        ext,ff=('.png','PNG') if alpha else ('.jpg','JPEG'); im.filepath_raw=os.path.join(tmp,bpy.path.clean_name(im.name)+ext); im.file_format=ff; im.save(quality=96 if im.colorspace_settings.name=='Non-Color' else 93)
        if im.packed_file: im.unpack(method='REMOVE')
        im.source='FILE'; im.reload()
    return notes

def main():
    a=[x for x in sys.argv[1:] if not x.startswith('--')]; src=os.path.abspath(a[0]); out=os.path.abspath(a[1]) if len(a)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','out')
    tex=int(sys.argv[sys.argv.index('--tex')+1]) if '--tex' in sys.argv else 2048
    os.makedirs(out,exist_ok=True); tmp=os.path.join(out,'textures'); os.makedirs(tmp,exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=src); S=bpy.context.scene; S.render.fps=FPS; S.render.fps_base=1; rig=bpy.data.objects['RIG_dragon']
    if bpy.context.object and bpy.context.object.mode!='OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
    meshes=deform_objs(rig); skipped=[o.name for o in bpy.data.objects if o.type=='MESH' and o.name.startswith('DRG_') and o not in meshes]
    if skipped: print('WARNING not skinned, not exported:',skipped)
    for o in meshes:
        for m in o.modifiers: m.show_viewport=m.type=='ARMATURE'
    print('sampling'); dn,keys,data=sample(rig,meshes); assert data,'no actions found'
    hit=split_scale(dn,data); print('  joints with scale moved to a leaf:',hit); r=clean_rig(rig,dn,hit)
    for o in meshes:
        mw=o.matrix_world.copy()
        for m in list(o.modifiers):
            if m.type=='ARMATURE': m.object=r
            else: print(f'  {o.name}: modifier {m.type} left out of the export'); o.modifiers.remove(m)
        o.parent=r; o.parent_type='OBJECT'; o.matrix_world=mw
        names={g.index:g.name for g in o.vertex_groups}; bad={i for i,n in names.items() if n not in dn}
        for g in o.vertex_groups:
            if g.name in hit: g.name+='_scale'
        for g in [g for g in o.vertex_groups if g.index in bad]: o.vertex_groups.remove(g)
        if o.data.shape_keys:
            sk=o.data.shape_keys
            if sk.animation_data: 
                for d in list(sk.animation_data.drivers): sk.driver_remove(d.data_path)
            for k in sk.key_blocks: k.value=0; k.slider_min=min(k.slider_min,0)
    tracks=write_actions(r,dn,keys,data)
    keep=set(meshes)|{r}
    for o in list(bpy.data.objects):
        if o not in keep: bpy.data.objects.remove(o,do_unlink=True)
    vl=bpy.context.view_layer
    for c in vl.layer_collection.children: c.exclude=False
    for o in keep: o.hide_set(False); o.hide_viewport=False; o.select_set(True)
    vl.objects.active=r
    for n in fix_materials(tex,tmp): print('  material:',n)
    def nla(on):
        ids={i for t in tracks.values() for i,_ in t}
        for i in ids:
            ad=i.animation_data or i.animation_data_create(); ad.action=None
            for t in list(ad.nla_tracks): ad.nla_tracks.remove(t)
        if on:
            for name,t in tracks.items():
                for i,act in t: tr=i.animation_data.nla_tracks.new(); tr.name=name; st=tr.strips.new(name,0,act); st.name=name
    nla(True); S.frame_set(0)
    glb=os.path.join(out,'dragon.glb')
    bpy.ops.export_scene.gltf(filepath=glb,export_format='GLB',use_selection=True,export_animation_mode='NLA_TRACKS',export_animations=True,export_skins=True,export_influence_nb=4,export_all_influences=False,
        export_def_bones=False,export_morph=True,export_morph_normal=True,export_morph_animation=True,export_force_sampling=True,export_optimize_animation_size=True,export_reset_pose_bones=True,
        export_yup=True,export_tangents=False,export_apply=False,export_image_format='AUTO',export_cameras=False,export_lights=False,export_extras=False,export_try_sparse_sk=True)
    mb=os.path.getsize(glb)/1e6; print('GLB %.2f MB'%mb,'' if mb<25 else 'OVER the 25 MB budget: rerun with --tex 1024')
    for m in bpy.data.materials:    # the FBX writer only sees textures plugged straight into the shader
        p=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None) if m.use_nodes else None
        if p and p.inputs['Roughness'].links and p.inputs['Roughness'].links[0].from_node.type=='SEPARATE_COLOR':
            t=next((l.from_node for l in p.inputs['Roughness'].links[0].from_node.inputs[0].links if l.from_node.type=='TEX_IMAGE'),None)
            if t: m.node_tree.links.new(t.outputs[0],p.inputs['Roughness'])
    # FBX: one take per action (shape-key tracks share the strip name)
    r.animation_data.use_nla=True; ends=max(len(m) for m,_ in data.values()); S.frame_start=0; S.frame_end=ends-1
    fbx=os.path.join(out,'dragon.fbx')
    # Blender's FBX exporter isolates object strips per take but not shape-key strips, so takes would share facial
    # animation. This handler plays only the shape-key strip that belongs to the take being written.
    mine=[t for t in r.animation_data.nla_tracks]; others=[t for o in meshes if o.data.shape_keys for t in o.data.shape_keys.animation_data.nla_tracks]
    def solo(*_):
        on=[t.name for t in mine if not t.strips[0].mute]
        for t in others: t.strips[0].mute=not(len(on)==1 and t.name==on[0])
    bpy.app.handlers.frame_change_pre.append(solo)
    from io_scene_fbx import export_fbx_bin as fx,fbx_utils as fu; vid,put=fx._gen_vid_path,fu.elem_props_set      # the exporter stores the build machine's full path of every texture and of the .blend
    fx._gen_vid_path=lambda i,s: ('textures/'+os.path.basename(vid(i,s)[0]),)*2; fu.elem_props_set=lambda e,t,n,v=None,**k: put(e,t,n,'dragon.blend' if n==b'Original|ApplicationNativeFile' else v,**k)
    bpy.ops.export_scene.fbx(filepath=fbx,use_selection=True,object_types={'ARMATURE','MESH'},add_leaf_bones=False,use_armature_deform_only=False,bake_anim=True,bake_anim_use_all_bones=True,bake_anim_use_nla_strips=True,
        bake_anim_use_all_actions=False,bake_anim_force_startend_keying=True,bake_anim_simplify_factor=0.,path_mode='COPY',embed_textures=True,mesh_smooth_type='OFF',use_mesh_modifiers=False,axis_forward='-Z',axis_up='Y')
    bpy.app.handlers.frame_change_pre.remove(solo); fx._gen_vid_path,fu.elem_props_set=vid,put
    print('FBX %.2f MB'%(os.path.getsize(fbx)/1e6)); json.dump({n:len(m) for n,(m,_) in data.items()},open(os.path.join(out,'clips.json'),'w'))
if __name__=='__main__': main()
