"""Stills:  render.py f.blend --shots hero,front --res 1600 --samples 40 --out DIR   (--shots all)
Turntable: render.py f.blend --turntable [--frames 48]
Reel:      render.py f.blend --demo [--actions Walk,Run] [--step 1] [--max-seconds 280]
Animation frames are resumable: rerun the same command until it prints DONE; the mp4 is encoded then."""
import bpy,sys,os,json,hashlib,math,time,argparse,numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector,Matrix
from studio import FULL,CLOSE,DOF,ORTHO_ASPECT,viewdir,setcam,aim_backdrop
ACTIONS=['Idle','Curious','Walk','Run','Jump','Fly','WingFold','Sit']
POSE=dict(hero='Sit',close_face='Sit',close_eyes='Sit',close_horns='Sit')            # everything else: rest pose
a=argparse.ArgumentParser(); a.add_argument('blend'); a.add_argument('outdir',nargs='?'); a.add_argument('--shots',default=''); a.add_argument('--res',type=int); a.add_argument('--samples',type=int); a.add_argument('--out',default='renders')
a.add_argument('--turntable',action='store_true'); a.add_argument('--demo',action='store_true'); a.add_argument('--actions',default=''); a.add_argument('--step',type=int,default=1); a.add_argument('--frames',type=int,default=48); a.add_argument('--max-seconds',type=float,default=1e9); a.add_argument('--dry',action='store_true',help='framing checks only')
A=a.parse_args(); A.out=A.outdir or A.out; A.shots=A.shots or ('' if A.demo or A.turntable else 'all'); A.out=os.path.abspath(A.out); os.makedirs(A.out,exist_ok=True); t0=time.time()
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(A.blend)); S=bpy.context.scene; O=bpy.data.objects
rig=O.get('RIG_dragon'); parts=[o for o in O if o.name.startswith('DRG_') and o.type=='MESH' and not o.hide_render]; rotor=O['STUDIO_rotator']
def rest():
    if not rig: return
    if rig.animation_data:
        rig.animation_data.action=None; rig.animation_data.use_nla=False
    for p in rig.pose.bones:
        p.matrix_basis.identity()
        for k in p.keys():
            if isinstance(p[k],float): p[k]=0.0
    S.frame_set(1); bpy.context.view_layer.update()
def stand():
    """rest pose with the tail held up: seen straight from the front it would hang between the legs"""
    rest()
    for n,a in(('tail1',9),('tail2',7),('tail3',4)):
        b=rig.pose.bones.get(n) if rig else None
        if b: h=b.matrix.translation.copy(); b.matrix=Matrix.Translation(h)@Matrix.Rotation(math.radians(a),4,'X')@Matrix.Translation(-h)@b.matrix; bpy.context.view_layer.update()
def action(n,frame=None):
    rest(); act=bpy.data.actions.get(n)
    if not (rig and act): 
        if rig: print('WARNING: no action',n,'- using rest pose')
        return 1,1
    ad=rig.animation_data or rig.animation_data_create(); ad.action=act
    if getattr(act,'slots',None) and len(act.slots) and ad.action_slot is None: ad.action_slot=act.slots[0]
    r=act.frame_range; S.frame_set(int(r[0]) if frame is None else frame); return int(r[0]),int(r[1])
def head_yaw():
    """azimuth (deg) the posed head is facing, 0 = straight ahead"""
    if not rig or 'head' not in rig.pose.bones: return 0.
    R=(rig.matrix_world@rig.pose.bones['head'].matrix@rig.data.bones['head'].matrix_local.inverted()).to_3x3(); d=R@Vector((0,-1,0)); y=math.degrees(math.atan2(d.x,-d.y)); print(f'  head yaw {y:.1f} deg'); return y
def eye_point():
    """the nearer eye of the posed dragon"""
    e=O['DRG_eyes'].evaluated_get(bpy.context.evaluated_depsgraph_get()); v=np.array([e.matrix_world@x.co for x in e.data.vertices]); c=np.array(S.camera.matrix_world.translation); return v[np.argsort(((v-c)**2).sum(1))[:200]].mean(0)
def points(stride=3):
    dg=bpy.context.evaluated_depsgraph_get(); P=[]
    for o in parts:
        e=o.evaluated_get(dg); m=e.data; v=np.empty(len(m.vertices)*3,np.float32); m.vertices.foreach_get('co',v); M=np.array(e.matrix_world); P.append(v.reshape(-1,3)[::stride]@M[:3,:3].T+M[:3,3])
    return np.vstack(P)
def project(cam,P):
    """x across the frame width in [0,1], y centred on .5 in the same units (a frame of aspect h/w spans .5 -+ h/w/2)"""
    bpy.context.view_layer.update(); M=np.array(cam.matrix_world.inverted()); Q=P@M[:3,:3].T+M[:3,3]; d=cam.data
    if d.type=='ORTHO': return Q[:,:2]/d.ortho_scale+.5
    return Q[:,:2]/-Q[:,2:]*(d.lens/d.sensor_width)+.5
def aspect(): return S.render.resolution_y/S.render.resolution_x
def fit(cam,P,az,el,margin):
    d=viewdir(az,el); t=Vector(((P.min(0)+P.max(0))/2).tolist()); dist=8.
    for _ in range(8):
        setcam(cam,t+d*(14 if cam.data.type=='ORTHO' else dist),t); q=project(cam,P); lo,hi=q.min(0),q.max(0); size=max(hi[0]-lo[0],(hi[1]-lo[1])/aspect()); c=(lo+hi)/2-.5
        scale=cam.data.ortho_scale if cam.data.type=='ORTHO' else dist*cam.data.sensor_width/cam.data.lens
        R=cam.matrix_world.to_3x3(); t=t+R@Vector((c[0]*scale,c[1]*scale,0))
        if cam.data.type=='ORTHO': cam.data.ortho_scale*=size*margin
        else: dist*=size*margin
    setcam(cam,t+d*(14 if cam.data.type=='ORTHO' else dist),t); rotor.rotation_euler.z=math.radians(az)
def check(cam,P,n):
    q=project(cam,P); lo,hi=q.min(0),q.max(0); h=aspect()/2; lo[1]=(lo[1]-.5+h)/(2*h); hi[1]=(hi[1]-.5+h)/(2*h); ok=lo.min()>.005 and hi.max()<.995
    print(f'  frame {n}: x {lo[0]:.3f}-{hi[0]:.3f} y {lo[1]:.3f}-{hi[1]:.3f} min z {P[:,2].min():+.3f}','OK' if ok else 'CROPPED'); return ok
def ortho(on): 
    O['STUDIO_wall'].hide_render=not on; O['STUDIO_wall'].hide_viewport=not on; O['STUDIO_cyc'].hide_render=on; S.render.resolution_y=round(S.render.resolution_x*ORTHO_ASPECT/2)*2 if on else S.render.resolution_x
def out(path,fmt='PNG'): S.render.image_settings.file_format=fmt; S.render.filepath=path; bpy.ops.render.render(write_still=True)
def settle(cam,P):
    """put the sloping floor of the sheets under the feet that are furthest away, and the light pool behind the subject"""
    if not O['STUDIO_wall'].hide_render:
        a=rotor.rotation_euler.z; y=P[:,1]*math.cos(a)-P[:,0]*math.sin(a); O['STUDIO_wall'].location.y=float(y[P[:,2]<.03].max())
    aim_backdrop(cam)
def focus(cam,n,p):
    """thin-lens blur with the aperture given in metres, focused on world point p"""
    d=cam.data; d.dof.use_dof=n in DOF
    if n in DOF: bpy.context.view_layer.update(); d.dof.focus_distance=-(cam.matrix_world.inverted()@Vector(p)).z; d.dof.aperture_fstop=d.lens*.001/DOF[n]; d.dof.aperture_blades=0
def setup(res,sp): S.render.use_stamp_filename=False; S.render.resolution_x=S.render.resolution_y=res; S.render.resolution_percentage=100; S.cycles.samples=sp; S.cycles.use_denoising=True; S.render.use_persistent_data=True
def stills():
    names=list(FULL)+list(CLOSE) if A.shots=='all' else A.shots.split(','); setup(A.res or 1600,A.samples or 40); bad=[]
    # one shared scale for the orthographic sheets, whichever subset is asked for
    orth=[n for n in FULL if FULL[n][2] is None]; oscale=None
    if set(orth)&set(names):
        stand(); P=points(1); ortho(True)
        for n in orth: fit(O['CAM_'+n],P,*FULL[n][:2],FULL[n][3])
        oscale=max(O['CAM_'+n].data.ortho_scale for n in orth); json.dump({n:dict(ortho_scale=oscale) for n in orth},open(A.out+'/shots.json','w'))
    for n in names:
        t=time.time(); cam=O['CAM_'+n]; S.camera=cam; action(POSE[n]) if n in POSE else stand() if n in orth else rest(); print('shot',n)
        if n in FULL:
            az,el,lens,mg=FULL[n]; az+=head_yaw() if n=='hero' else 0; ortho(lens is None); P=points(1); fit(cam,P,az,el,mg); settle(cam,P)
            focus(cam,n,eye_point())
            if lens is None: cam.data.ortho_scale=oscale; bpy.context.view_layer.update()
            if not check(cam,P,n): bad.append(n)
        else:
            ortho(False); bone,tg,d,size=CLOSE[n]; tg=Vector(tg); d=Vector(d).normalized()
            if rig and bone and bone in rig.pose.bones:
                M=rig.matrix_world@rig.pose.bones[bone].matrix@rig.data.bones[bone].matrix_local.inverted(); tg=M@tg; d=(M.to_3x3()@d).normalized()
            d.z=max(d.z,.02); d.normalize(); setcam(cam,tg+d*size*cam.data.lens/36,tg); rotor.rotation_euler.z=math.atan2(d.x,-d.y); aim_backdrop(cam); focus(cam,n,tg)
        if A.dry: continue
        p=f'{A.out}/{n}.png'; out(p); im=bpy.data.images.load(p); x=np.array(im.pixels[:],np.float32).reshape(-1,4)[:,:3]; bpy.data.images.remove(im)
        print(f'  {n}: {time.time()-t:.1f}s  clipped(>=254/255 all channels) {100*(x.min(1)>.996).mean():.2f}%  any channel {100*(x.max(1)>.996).mean():.3f}%  mean {x.mean():.2f}  max {x.min(1).max():.3f}')
    if bad: print('FAILED framing:',bad); sys.exit(1)
def encode(files,mp4,fps):
    import imageio.v2 as iio
    w=iio.get_writer(mp4,fps=fps,codec='libx264',quality=8,macro_block_size=16,pixelformat='yuv420p',
        ffmpeg_params=['-vf','atadenoise='+':'.join(f'{i}a=.02:{i}b=.04' for i in range(3))+':s=5'])      # evens out render noise between frames where a pixel changes by under 2 %
    for f in files: w.append_data(iio.imread(f))
    w.close(); print('DONE',mp4,len(files),'frames',f'{len(files)/fps:.1f}s')
def reel():
    setup(A.res or 960,A.samples or 6); c=S.cycles; c.max_bounces=4; c.diffuse_bounces=2; c.glossy_bounces=2; c.transmission_bounces=2; c.seed=0; c.use_animated_seed=False; c.denoising_prefilter='FAST'; S.render.image_settings.quality=97; ortho(False); cam=O['CAM_rig_pose']; S.camera=cam; cam.data.lens=60
    for o in parts:
        for m in o.modifiers:
            if m.type=='SUBSURF': m.render_levels=0
    fd=f"{A.out}/frames_{S.render.resolution_x}_{c.samples}_s{A.step}_{hashlib.md5(open(A.blend,'rb').read()).hexdigest()[:8]}"; os.makedirs(fd,exist_ok=True);     # frames of another blend or setting are never mixed in
    jobs=[]; n=0
    if A.turntable: jobs=[('Turntable',None,[round(360*i/A.frames,3) for i in range(A.frames)])]
    else:
        for x in (A.actions.split(',') if A.actions else ACTIONS):
            if x not in bpy.data.actions: print('skip missing action',x); continue
            r=bpy.data.actions[x].frame_range; jobs.append((x,x,list(range(int(r[0]),max(int(r[1]),int(r[0])+1),A.step))))
    files=[]
    for nm,act,fr in jobs:
        paths=[f'{fd}/{nm}_{i:04d}.jpg' for i in range(len(fr))]; files+=paths
        if all(os.path.exists(p) for p in paths): continue
        if act: 
            action(act); P=[]
            for f in fr[::max(1,len(fr)//8)]+[fr[-1]]: S.frame_set(f); P.append(points(6))
            P=np.vstack(P); az,el={'Idle':(8,9),'Curious':(8,9),'Sit':(-17,7),'Fly':(14,-3),'WingFold':(16,14)}.get(nm,(58,9)); fit(cam,P,az,el,1.12); check(cam,P,nm); settle(cam,P)      # angles at which no wing tip hangs under the chin
        else: 
            rest(); P=points(6)
            r=np.abs(P[:,:2]).max(); z=P[:,2].max(); ring=np.array([[r*math.cos(t),r*math.sin(t),h] for t in np.linspace(0,6.28,24) for h in(0,z)])   # constant distance while turning
        for f,p in zip(fr,paths):
            if os.path.exists(p): continue
            if time.time()-t0>A.max_seconds: print(f'PAUSED {sum(map(os.path.exists,files))}/{len(files)} of current set - rerun to continue'); return
            if act: S.frame_set(f)
            else: fit(cam,ring,f,9,1.02); settle(cam,P)
            out(p[:-4]+'.tmp.jpg','JPEG'); os.replace(p[:-4]+'.tmp.jpg',p); n+=1
    if n: print(f'{n} frames, {(time.time()-t0)/n:.1f}s/frame')
    if files: encode(files,f"{A.out}/{'turntable' if A.turntable else 'demo'}.mp4",24/A.step if not A.turntable else 16)
if A.turntable or A.demo: reel()
if A.shots: stills()
