"""Regrade the contour atlas using broad plumage tracts from the supplied adult.

Colour is estimated from small areas of plumage. Feather microstructure is
sampled from separate, fully feathered patches, stripped of broad illumination
and distributed in tract coordinates. The eye, bill, fence and silhouette in
the field photograph are excluded.
"""
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from morphology import profile, MM

ROOT = Path(__file__).resolve().parents[1]
SWATCHES = {
    'crown': (304, 377, 335, 395),
    'cheek': (361, 437, 386, 456),
    'breast': (280, 532, 311, 552),
    'flank': (412, 586, 447, 606),
}
LUMA = np.array([.2126, .7152, .0722], dtype=np.float32)
# Coordinates refer to a 960-pixel version of C-M's lateral field portrait.
# Even the outer blend regions of these samples lie on their named tract.
PATCH_CENTERS = {
    'crown': [(300,393),(325,383),(349,380),(367,387),(391,380),(412,377)],
    'cheek': [(352,440),(371,424),(390,425),(379,447),(391,437),(367,449)],
    'breast': [(263,510),(279,531),(290,550),(303,576),(319,599),(279,506)],
    'flank': [(402,574),(422,597),(449,610),(482,607),(486,629),(445,642)],
}


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2*t)


def barb_texture(photo, scale, x, y, name):
    # Reflect across the longitudinal dorsal seam by sampling both flanks in
    # the same anatomical reference frame. Overlap patch ends smoothly.
    centers = PATCH_CENTERS[name]
    size = 15.
    ix = np.floor(x/size).astype('int32')
    iy = np.floor(y/size).astype('int32')
    tx, ty = x/size-ix, y/size-iy
    result = np.zeros_like(x,dtype=np.float32)
    for dx in (0,1):
        for dy in (0,1):
            gx, gy = ix+dx, iy+dy
            key = np.mod(gx*457 + gy*229 + gx*gy*19,499)
            ids = (key*17+key*key) % len(centers)
            cx, cy = np.asarray(centers)[ids].transpose(2,0,1)
            angle = .12*np.sin(key*1.47)
            ux, vy = (tx-dx)*size, (ty-dy)*size
            sx=(cx + np.cos(angle)*ux - np.sin(angle)*vy)*scale
            sy=(cy + np.sin(angle)*ux + np.cos(angle)*vy)*scale
            weight_x = ramp(.38,.64,tx)
            weight_y = ramp(.36,.66,ty)
            weight=(weight_x if dx else 1-weight_x)*(weight_y if dy else 1-weight_y)
            result += weight*map_coordinates(photo,[sy,sx],order=1,mode='nearest',prefilter=False)
    return result


def make_atlas(reference_path, output_path):
    ref = Image.open(reference_path).convert('RGB')
    if ref.width != ref.height or ref.width < 960:
        raise ValueError('Swatches require the uncropped square field portrait')
    scale = ref.width / 960
    swatches = {name: np.median(np.asarray(ref.crop(tuple(round(i*scale) for i in box))), axis=(0,1))
                for name, box in SWATCHES.items()}
    source = np.asarray(Image.open(ROOT / 'assets/Contour plumage - eye detail.jpg'),
                        dtype=np.float32)
    h,w,_ = source.shape
    # The reference's olive crown comes down to the upper border of the
    # orbital aperture. Register this tract independently of globe motion.
    py = np.linspace(20,702,h)[:,None]
    anterior, posterior, _ = np.array([profile(float(row)) for row in py[:,0]]).T
    az = 2*np.pi*np.arange(w)[None,:]/w
    px = anterior[:,None]+.5*(posterior-anterior)[:,None]*(1+np.cos(az))
    offset_mm = (2.65*np.exp(-((py-108)/67)**2)*
                 (1-ramp(308,431,px))*ramp(26,68,py))
    rows = np.clip(np.arange(h)[:,None]-offset_mm*(h-1)/(682*MM),0,h-1)
    col = np.arange(w)
    low = rows.astype(np.int32)
    frac = (rows-low).astype(np.float32)[...,None]
    source = source[low,col]*(1-frac)+source[np.minimum(low+1,h-1),col]*frac
    y = (np.arange(h,dtype=np.float32)[:,None] + .5) / h
    side = np.abs(np.cos(2*np.pi*((np.arange(w)+.5)/w)))[None,:]
    luma = source @ LUMA
    r,g,b = np.moveaxis(source, -1, 0)
    # Pigment separates the orange bib from overlapping grey auriculars.
    orange = ramp(.31,.60,(r-g)/np.maximum(g,18))*ramp(.33,.64,(g-b)/np.maximum(g,18))
    chest = orange * (1-ramp(.69,.82,y))
    grey = (1-orange) * (1-ramp(.13,.38,(r-g)/np.maximum(g,18)))
    cheek = grey*(1-ramp(.31,.50,y))*(1-ramp(.66,.96,side))
    upper = (1-orange)*(1-ramp(.28,.74,y))
    flank = (1-orange)*ramp(.30,.62,y)*(1-ramp(.79,.97,y))
    result=source.copy()
    for name,weight,amount in [('crown',upper,.65),('flank',flank,.57),
                               ('cheek',cheek,.55),('breast',chest,.36)]:
        ratio = swatches[name] / (swatches[name] @ LUMA)
        target = luma[...,None] * ratio.astype(np.float32)
        mix = (weight*amount)[...,None]
        result += (target-result)*mix
    # Under the viewer's daylight, the old warm undercoat dominated both the
    # bib and crown. Lift diffuse value selectively, leaving the already
    # cool auriculars and the brightest belly feather tips alone.
    red = result[..., 0].copy()
    bib_gain = chest * (1 - .55*ramp(140, 224, luma)) * red
    result += bib_gain[..., None] * np.array((.044, .136, .185))
    olive = upper * (1-cheek) * (1-flank)
    result *= 1 + olive[..., None] * np.array((-.062, .073, .136))
    underside = (1-orange) * ramp(.29, .62, y) * (1-ramp(118, 225, luma))
    result *= 1 + underside[..., None] * np.array((.255, .266, .204))
    photo = np.asarray(ref.convert('L'),dtype=np.float32)
    # Remove scene lighting and preserve local edge detail at feather scale.
    photo -= gaussian_filter(photo,1.9*scale)
    under = gaussian_filter(result,sigma=(2.6,3.8,0),mode=('nearest','wrap','nearest'))
    y_px = np.linspace(20,702,h)
    azimuth = np.abs(np.angle(np.exp(2j*np.pi*np.arange(w)/w)))[None,:]
    radius = np.array([profile(v)[2]*MM for v in y_px])[:,None]
    along = (np.pi-azimuth)*radius*5.0
    down = np.broadcast_to(y_px[:,None]*MM*5.0, along.shape)
    for start in range(0,h,96):
        rows = slice(start,min(h,start+96))
        masks = [('crown',upper[rows]),('flank',flank[rows]),
                 ('cheek',cheek[rows]),('breast',chest[rows])]
        field = np.zeros_like(along[rows],dtype=np.float32)
        for name,mask in masks:
            details = barb_texture(photo,scale,along[rows],down[rows],name)
            field += (details-field)*mask
        # Preserve low-frequency feather tracts. Geometry supplies the tip
        # height, self-shadow, deformation and individual silhouette strands.
        cover=np.maximum.reduce([mask for _,mask in masks])
        result[rows] += (under[rows]-result[rows])*(.83*cover[...,None])
        result[rows] += .83*field[...,None]
    Image.fromarray(np.clip(result,0,255).astype('uint8')).save(output_path,quality=95,subsampling=0)


if __name__=='__main__':
    make_atlas(Path(sys.argv[1]),Path(sys.argv[2]))
