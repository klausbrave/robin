"""Local barb-grain samples from C-M's European robin portrait (CC BY-SA 4.0)."""

from functools import lru_cache
from pathlib import Path

import numpy as np


ASSET = Path(__file__).resolve().parents[1] / "assets/Scapular vane grain.npz"
REFERENCE = "https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_profile.jpg"
# Centres lie within broad feather webs in the 960px field photograph. A
# sample contributes only its local luminance residual, never its outline.
CENTRES = ((408,483), (434,471), (444,443), (467,426), (481,448),
           (500,412), (521,431), (539,408), (558,399))


# Quadratic centre lines through the olive and grey web groups. Coordinates
# are reference-photo pixels, and the last number is the sampling half-width.
WEB_STRIPS=(
    ((421,409),(486,391),(562,392),9),
    ((397,458),(449,420),(529,411),9),
    ((394,477),(448,445),(521,429),10),
    ((387,493),(440,475),(504,448),9),
    ((390,505),(428,495),(490,469),7),
    ((408,516),(462,502),(527,472),6),
)


def prepare(photo, output=ASSET):
    """Bake the small, oriented sample bank using the ordinary Python tools."""
    from PIL import Image
    from scipy.ndimage import gaussian_filter, map_coordinates

    im = np.array(Image.open(photo).convert("L"),dtype=np.float32)
    if im.shape[0] != im.shape[1] or len(im) < 1920:
        raise ValueError("The original square field photograph is required to resolve vane barbs")
    scale = len(im)/960.
    # Integrate the finest sensor noise at the atlas sampling footprint. Retain
    # the 3–8 original-pixel-wide barb detail lost in the 960px display preview.
    fine = gaussian_filter(im,.17*scale)
    mid = gaussian_filter(im,.76*scale)
    residual = 1.74*(fine-mid) + .53*(mid-gaussian_filter(im,3.45*scale))
    r,h = round(24*scale),round(13*scale)
    x,y = np.meshgrid(np.arange(-r,r+1),np.arange(-h,h+1))
    patches = []
    for cx,cy in CENTRES:
        cx,cy = round(cx*scale),round(cy*scale)
        extent = round(9*scale)
        gy,gx=np.gradient(gaussian_filter(im[cy-extent:cy+extent+1,cx-extent:cx+extent+1],.54*scale))
        a=.5*np.arctan2(2*np.sum(gx*gy),np.sum(gx*gx-gy*gy)) + .5*np.pi
        u,v=cx+x*np.cos(a)-y*np.sin(a),cy+x*np.sin(a)+y*np.cos(a)
        patch=map_coordinates(residual,[v,u],order=1)
        patches.append(np.clip((patch-np.mean(patch))/max(4.,np.std(patch)),-3.,3.))
    strips=[]
    t=np.linspace(0,1,620)[None,:]
    q=np.linspace(-1,1,90)[:,None]
    for a,b,c,width in WEB_STRIPS:
        a,b,c=np.array(a),np.array(b),np.array(c)
        path=a[:,None,None]*(1-t)**2+2*b[:,None,None]*t*(1-t)+c[:,None,None]*t*t
        tangent=2*(b-a)[:,None,None]*(1-t)+2*(c-b)[:,None,None]*t
        tangent/=np.sqrt(np.sum(tangent*tangent,axis=0))
        px=scale*(path[0]-width*q*tangent[1])
        py=scale*(path[1]+width*q*tangent[0])
        field=map_coordinates(residual,[py,px],order=1)
        field=(field-field.mean())/max(2.,field.std())
        strips.append(np.clip(field.T,-3.,3.).astype(np.float16))
    # Register only intermediate-scale group pigmentation from feathered
    # mantle pixels. Direct illumination and individual barb shading are
    # excluded; those live on the separate three-dimensional vanes.
    local = gaussian_filter(im,.76*scale)-gaussian_filter(im,3.45*scale)
    px,py=np.meshgrid(np.arange(340,761),np.arange(340,556))
    groups=map_coordinates(local,[py*scale,px*scale],order=1)/11.8
    np.savez_compressed(output, groups=groups.astype(np.float16),strips=np.array(strips), residual=np.asarray(patches,dtype=np.float32),
                        source=REFERENCE,creator="C-M",license="CC BY-SA 4.0")


@lru_cache(maxsize=1)
def swatches():
    with np.load(ASSET) as file:
        return file["residual"]


@lru_cache(maxsize=1)
def strips():
    with np.load(ASSET) as file:
        return file["strips"].astype(np.float32)


@lru_cache(maxsize=1)
def tract_values():
    with np.load(ASSET) as file:
        return file["groups"].astype(np.float32)


def tract_pigment(u,v,greater):
    """Reconstruct the group markings between the mantle and folded coverts."""
    x=np.clip(368+397*u,371,642)
    # The longest scapulars cross obliquely over the neutral greater coverts.
    # These landmarks outline that curved band in the field portrait.
    stops=(371,392,420,450,480,510,540,573,606,642)
    top=np.interp(x,stops,(474,443,418,404,393,385,382,383,387,398))
    edge=np.interp(x,stops,(505,508,505,496,482,457,437,418,404,403))
    chord=.12+.78*np.clip(v,0,1)
    y=top+(edge-top)*chord
    if greater:
        lower=np.interp(x,stops,(510,520,528,528,519,505,484,460,438,423))
        y=edge+(.13+.68*np.clip(v,0,1))*(lower-edge)
    px,py=x-340,y-340
    i,j=px.astype(int),py.astype(int)
    a,b=px-i,py-j
    field=tract_values()
    return (1-b)*((1-a)*field[j,i]+a*field[j,i+1])+b*((1-a)*field[j+1,i]+a*field[j+1,i+1])


def joined_web(t,across,guide,index):
    """Map a long, unbroken piece of web grain onto this feather's own vane."""
    bank=strips()
    source_index=(5 if guide.greater else min(4,int(guide.lane*4.5+.45*np.sin(index))))
    strip=bank[max(0,source_index)]
    # The source pieces are larger than most coverts. Each feather takes a
    # different longitudinal interval and a different portion of each web.
    fraction=min(.97,.45+.017*guide.length)
    start=.5*(1-fraction)*(1+.89*np.sin(5.71*index))
    x=(start+fraction*t+.017*(1-t)*np.sin(np.pi*t)*across)*(len(strip)-1)
    y=(.50+across*.437+.043*np.sin(4*t+.39*index))*(strip.shape[1]-1)
    x,y=np.clip(x,0,len(strip)-1.001),np.clip(y,0,strip.shape[1]-1.001)
    i,j=x.astype(int),y.astype(int)
    a,b=x-i,y-j
    return (1-b)*((1-a)*strip[i,j]+a*strip[i+1,j])+b*((1-a)*strip[i,j+1]+a*strip[i+1,j+1])


def sample_web(x,y,seed):
    """Blend oriented patches in a feather's own barb coordinates (photo px)."""
    bank=swatches()
    rx,ry=(bank.shape[2]-1)/2,(bank.shape[1]-1)/2
    scale=ry/13.
    # Follow a continuous barb much further along its shaft than across it.
    gx,gy=np.floor(x/18.).astype(int),np.floor(y/9.).astype(int)
    fx,fy=x/18.-gx,y/9.-gy
    wx,wy=fx*fx*(3-2*fx),fy*fy*(3-2*fy)
    out=np.zeros_like(x+y)
    for dy in (0,1):
        for dx in (0,1):
            ix,iy=gx+dx,gy+dy
            h=(ix*127+iy*313+ix*iy*37+seed*91)%193
            patch=((h*h+5*h+seed)%len(bank))
            angle=.12*np.sin(h*1.19)
            u,v=(fx-dx)*18.,(fy-dy)*9.
            px=rx+scale*(u*np.cos(angle)-v*np.sin(angle))
            py=ry+scale*(v*np.cos(angle)+u*np.sin(angle))
            i,j=px.astype(int),py.astype(int)
            a,b=px-i,py-j
            value=(1-b)*((1-a)*bank[patch,j,i]+a*bank[patch,j,i+1])
            value+=b*((1-a)*bank[patch,j+1,i]+a*bank[patch,j+1,i+1])
            out+=value*(wx if dx else 1-wx)*(wy if dy else 1-wy)
    return out


if __name__ == "__main__":
    import sys
    prepare(sys.argv[1])
