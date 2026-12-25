"""The pearl dragon's eight moves; only Sit is changed to the pose of the picture: tail curled up in a loop, wings raised and spread."""
import anim
TAIL=([-4,-2,8,38,80,128,184],[48,92,102,104,105,106,107])      # elevation and yaw of the seven tail bones, degrees
WING=dict(k=.25,up=-30,fore=-14,far=-22,lift=10)      # far, lift: the wing behind the neck swings back and drops a little, so it shows beside the head
_sit=anim.sit
def sit(f=0,n=96):
    p=_sit(f,n); u=f/n; w=anim.sin(anim.TAU*u); b=anim.lung(2*u-.15)
    p.tail([e+w*i**1.5*.45 for i,e in enumerate(TAIL[0])],[y+anim.sin(anim.TAU*u-.5*i)*i*.5 for i,y in enumerate(TAIL[1])])
    for x in [x for x in p.q if x.startswith('wing_')]: del p.q[x]                        # drop the hanging wings of the pearl pose
    anim.drape(p,WING['k'],2*u); p.both('wing_upper',('y',WING['up']-2*(b-.5))); p.both('wing_fore',('y',WING['fore'])); p.rot('wing_upper.L',('z',WING['far']),('y',WING['lift'])); return p
def apply(ctx):
    anim.CLIPS=[(n,sit if n=='Sit' else fn,l,s) for n,fn,l,s in anim.CLIPS]; anim.apply(ctx)
