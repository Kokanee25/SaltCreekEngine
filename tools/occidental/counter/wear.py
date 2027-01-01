"""Bake a deterministic field of finish damage in physical counter coordinates."""
import argparse
from math import sin, cos
from pathlib import Path
import numpy as np
from PIL import Image

# x across the bar and z down its length, measured from the bottle in mm.
ORIGIN = (-320., -768.)
WIDTH = 768.


def field(width=2048,seed=1882):
    rng = np.random.default_rng(seed)
    step = WIDTH/width
    shape = (2*width,width)
    height = np.zeros(shape,np.float32)
    scuffs = np.zeros_like(height)
    liquid = np.zeros_like(height)

    def patch(x,z,rx,rz):
        i,j = (x-ORIGIN[0])/step,(z-ORIGIN[1])/step
        u = slice(max(0,int(i-rx/step)-2),max(0,int(i+rx/step)+3))
        v = slice(max(0,int(j-rz/step)-2),max(0,int(j+rz/step)+3))
        a,b = np.ogrid[v.start:min(v.stop,shape[0]),u.start:min(u.stop,shape[1])]
        return (v,u),(b.astype(np.float32)+.5-i)*step,(a.astype(np.float32)+.5-j)*step

    def scratch(x,z,l,angle,r,d):
        c,s=cos(angle),sin(angle)
        region,u,v = patch(x,z,abs(l*c)+3*r,abs(l*s)+3*r)
        t=(u*c+v*s)/l
        w=(v*c-u*s+.0015*l*t*t)/max(r,.5*step)
        fade=np.clip(1.-t*t,0.,1.)
        cut=np.exp(-w*w)*fade
        lip=np.exp(-((abs(w)-1.6)**2)*2)*fade
        height[region] += d*(lip*.19-cut)
        scuffs[region] += d*(cut+.35*lip)*6.

    for i in range(3500):
        x,z=rng.uniform(-318,446),rng.uniform(-766,766)
        a=rng.normal(1.48,.36) if i%4 else rng.uniform(0,3.14)
        length=min(84,rng.lognormal(2.,.89))
        depth=rng.uniform(.009,.046)
        if i%17==0:
            length,r,d = rng.uniform(.7,3.5),rng.uniform(.5,1.75),rng.uniform(.06,.38)
            scratch(x,z,length,a,r,d)
        else:
            scratch(x,z,length,a,rng.uniform(.075,.31),depth)
            if i%6==0:
                scratch(x+1.,z+.6,length*.81,a+.02,.17,depth*.5)

    def ring(x,z,r,amount,phase):
        region,u,v=patch(x,z,r+7,r+7)
        a=np.arctan2(u,v)
        wobble=.17*np.sin(a*7+phase)+.09*np.cos(a*21)
        t=np.hypot(u,v)+wobble-r
        broken=np.clip(.47+.29*np.cos(a*4+phase)+.17*np.cos(a*9)+.19*np.sin(25*a+phase),0.,1.)
        width=1.32+.35*np.sin(5*a+phase)
        body=np.exp(-(t/width)**2)*broken
        edge=np.exp(-((abs(t)-width)*2)**2)*broken
        liquid[region] += amount*(body+.56*edge+.11*np.exp(-.11*t*t))
        height[region] += abs(amount)*(.029*body+.018*edge)

    # A drying print, old varnish blush, scattered drips and distant marks.
    for mark in [(200,-111,24.8,.91,.4),(196,-115,25.1,-.41,1.3),
                 (80,-179,29,-.46,3.),(47,108,36,-.52,2.1),(20,83,29,-.3,1.1),
                 (172,48,25,-.37,.7),(126,-125,24,.7,1.8)]:
        ring(*mark)
    for _ in range(13):
        ring(rng.uniform(-121,252),rng.choice([-1,1])*rng.uniform(256,690),
             rng.uniform(22,39),rng.uniform(-.48,-.16),rng.uniform(0,6))
    for x,z in [(165,-87),(189,-140),(143,-152),(92,-117),(45,40),(219,-82),(64,-191)]:
        for i in range(6):
            r=rng.uniform(.28,1.05) if i else rng.uniform(1.3,2.25)
            region,u,v=patch(x+rng.normal(0,4),z+rng.normal(0,5),4,4)
            cap=np.clip(1-(u*u+v*v)/(r*r),0.,1.)
            height[region]+=.24*r*cap
            liquid[region]+=1.4*np.sqrt(cap)

    result=np.empty((*shape,4),np.uint8)
    for axis,channel in [(1,0),(0,1)]:
        slope=(np.roll(height,1,axis)-np.roll(height,-1,axis))/(2*step)
        result[:,:,channel]=np.clip(128+540*slope,0,255)
    result[:,:,2]=np.clip(scuffs*255,0,255)
    result[:,:,3]=np.clip(liquid*127+128,0,255)
    return result


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("dest",type=Path)
    args=p.parse_args()
    args.dest.mkdir(exist_ok=True,parents=True)
    data=field()
    # This is linear material data. Alpha stores wetness and is never premultiplied.
    Image.fromarray(data).save(args.dest/"finish.png")
    print(data.shape,data.nbytes)
