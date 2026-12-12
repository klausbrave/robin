"""Individually shaped scapular and covert vanes for the resting wing."""

from dataclasses import dataclass
from functools import lru_cache
import math
import random

import bpy
import numpy as np

from feathers import MANTLE, mantle_point, name_side
from morphology import MM, OX, OY, smooth
from scene_tools import Batch
from scapular_grain import REFERENCE as GRAIN_REFERENCE, joined_web, sample_web, tract_pigment


AGEING_PLATES = "https://www.blascozumeta.com/specie_files/10990_ENG_Erithacus_rubecula_aranzadi.pdf"
ADULT_WING = "https://ringersdigiguide.ottenby.se/species/erithacus-rubecula/spring/"
FOLDED_TRACTS = "https://www.bto.org/sites/default/files/field_craft_bto_news_summer_2024.pdf"
FOLDED_SHEET = "Folded scapulars | lateral registration"
DEPLOYING_MANTLE = "Scapular and lesser-covert mantle"
MESH_NAMES = ("Folded wing | overlapping scapulars", "Folded wing | overlapping coverts",
              "Folded wing | exposed remex vanes")
OPEN_CLEARANCE = "Deployed covert clearance"
COVER_PLACEHOLDERS = ("Greater coverts", "Median and lesser coverts")
DETAIL_PARTS = ("Pennaceous barb geometry | wing tracts", "Tapered rachides | wing tracts")
MANTLE_STATIONS = np.array(MANTLE).T
SPAN_MM = 62.172
ATLAS_COLS = 18
ATLAS_ROWS = 11
SEAT_TILE = -1
TILE_WIDTH = 112
TILE_LENGTH = 336
PADDING = 3.0

# Root chord, follicle stations, full vane dimensions in mm, sweep and camber.
# Scapulars follow oblique, overlapping groups. The short marginal coverts
# occupy a different tract from the three broad, caudodorsally swept plumes.
TRACTS = (
    (.155, (.013,.051,.136,.297,.386,.545),           17.5, 5.4, -.047, .31),
    (.310, (.010,.059,.127,.244,.405,.480,.568),      20.0, 6.3, -.124, .38),
    (.455, (.011,.088,.138,.219,.339,.429,.502),      20.6, 6.2, -.156, .37),
    (.594, (.014,.046,.114,.193,.308,.390,.535),      18.9, 5.4, -.189, .38),
    (.757, (.019,.092,.210,.286,.373,.438,.492),      17.0, 5.1, -.135, .39),
    (.887, (.027,.099,.141,.233,.366,.434),           14.7, 4.65,-.070, .34),
    (.089, (.023,.056,.128,.230,.277,.360,.455,.526), 13.7, 4.3, -.024, .28),
)
SCAPULAR_TRACTS = (0, 1, 6)


@dataclass
class Guide:
    side: int
    cohort: int
    root_u: float
    lane: float
    length: float
    width: float
    sweep: float
    camber: float
    rotation: float
    roll: float
    seating: float = 0.0
    greater: bool = False

    def parted_web(self):
        return 0.68 + 0.105 * math.sin(61 * self.root_u + self.cohort), (-1 if self.rotation < 0 else 1)

    def projection(self, t, across):
        """Map the asymmetrical vane into the registered mantle coordinates."""
        u = self.root_u + t * self.length / SPAN_MM
        v = self.lane + self.sweep*t**1.16 + self.rotation*np.sin(math.pi*t)
        v = np.clip(v,.033,.957)
        top = np.interp(u, MANTLE_STATIONS[0], MANTLE_STATIONS[1])
        bottom = np.interp(u, MANTLE_STATIONS[0], MANTLE_STATIONS[2])
        span = np.maximum(1.0, (bottom - top) * 0.099)
        taper = np.maximum(0, np.sin(math.pi * t**0.74)) ** 0.53
        half = np.minimum.reduce((self.width / (2 * span) * taper, (0.98 - v) / 1.27, (v - 0.012) / 1.27))
        if self.greater:
            # The free end passes narrowly beneath the next olive vane. A
            # blunt, full-width minor covert gives a false leaf-shaped lip.
            distal=np.clip((t-.52)/.48,0,1)
            half=half*(1-.44*distal**1.10)
        asymmetry = np.where(across < 0, 0.83, 1.14)
        scallop = 1 + 0.019 * np.sin(math.tau * (10.5 * t + self.rotation * 11) + self.cohort) * abs(across) ** 3
        split, edge = self.parted_web()
        parting = np.maximum(0, across * edge) ** 3 * np.exp(-((t - split) / .013) ** 2)
        secondary = np.maximum(0, -across * edge) ** 3 * np.exp(-((t - (1.49 - split)) / .012) ** 2)
        curved_v = v + across * asymmetry * half * scallop * (1 - .22 * parting - .12 * secondary)
        tip = np.clip((t - 0.69) / 0.31, 0.0, 1.0)
        tip = tip * tip * (3 - 2 * tip)
        # Scale the backward sweep with shaft length so marginal barbs on a
        # short covert still end before its terminal barb.
        sweep = self.length / SPAN_MM * .64 * t * (1 - t) * (abs(across) * .65 + across ** 2 * .35)
        curved_u = u + sweep - (0.024 + 0.011 * across) * across ** 2 * tip * taper
        return curved_u, curved_v


def guides():
    rng = random.Random(9107)
    for side in (-1, 1):
        for cohort, (lane, stations, length, width, sweep, camber) in enumerate(TRACTS):
            for index, start in enumerate(stations):
                root = max(.006, start + rng.uniform(-.011, .012))
                if cohort == 5:
                    # A lower tier of long greater coverts passes beneath the
                    # scapular tips. Only its ash-brown distal webs are seen.
                    yield Guide(side,cohort,root,lane+rng.uniform(-.015,.022),
                                (24.2+4.8*math.sin((index+.2)*.57))*rng.uniform(.95,1.02),
                                rng.uniform(4.5,5.5),-.34-.20*math.sin((index+.3)*.57),
                                .33,rng.uniform(-.03,.01),rng.uniform(-.07,.06),
                                .032+.039*math.sin(index*.84),True)
                    continue
                # The mantle follows a shared current around the arc of the
                # wrist. Adjacent feathers agree locally, but are neither
                # parallel nor locked to a regular longitudinal pitch.
                group = math.sin(8.1*root + 3.1*lane)
                bend = .072 * group + .032 * math.sin(18.7*root - 2.1*lane)
                edge_room = math.sin(math.pi*lane)
                chord = lane + edge_room*(bend + rng.uniform(-.034,.034))
                spread = rng.uniform(.82,1.19)
                vane_length = min((.968-root)*SPAN_MM,length*spread)
                yield Guide(side,cohort,root,chord,vane_length,
                            width*(.78+.19*spread+rng.uniform(-.12,.17)),
                            sweep + edge_room*(.046*group + rng.uniform(-.042,.035)),
                            camber*rng.uniform(.7,1.15),
                            edge_room*rng.uniform(-.040,.035),rng.uniform(-.13,.13),
                            rng.uniform(-.18,-.045))
        # Dominant scapulars overlap the smaller feathers massed underneath.
        # Their roots sit in the curved front of the shoulder. Successive free
        # ends emerge at different heights along its trailing edge.
        for root, lane, length, width, sweep, seat in (
            (.007,.26,24.6,7.2,-.16,.21), (.011,.48,25.8,7.8,-.24,.18),
            (.017,.70,22.0,6.5,-.34,.17),
            (.037,.57,27.6,8.2,-.39,.27), (.082,.69,26.8,8.0,-.43,.34),
            (.126,.74,28.4,7.1,-.51,.39), (.206,.53,24.2,6.8,-.34,.23),
            (.265,.36,23.1,6.4,-.23,.16), (.333,.48,17.4,5.8,-.26,.14),
        ):
            yield Guide(side,1,root+rng.uniform(-.006,.006),lane+rng.uniform(-.011,.011),
                        length*rng.uniform(.97,1.03),width*rng.uniform(.96,1.04),
                        sweep+rng.uniform(-.016,.016),rng.uniform(.36,.48),
                        rng.uniform(-.038,-.013),rng.uniform(-.075,.065),seat)


@dataclass
class ExposedRemex:
    side: int
    index: int
    primary: bool
    root: float
    tip_jitter: float
    lane: float
    width: float
    bank: float

    def parted_web(self):
        return 0.70 + 0.12 * math.sin(1.79 * self.index + self.side), (-1 if self.index % 3 else 1)

def long_vanes():
    rng = random.Random(16478)
    for side in (-1, 1):
        for index in range(12):
            primary = index >= 4
            q = (index - 4) / 7 if primary else index / 3
            root = .403 + .108*q if primary else .436 + .034*q
            lane = .550 + .418*q if primary else .319 + .182*q
            width = 1.60 - .20*q if primary else 1.85
            yield ExposedRemex(
                side, index, primary, root + rng.uniform(-.011,.013),
                rng.uniform(-.38,.30), lane + rng.uniform(-.008,.008),
                width * rng.uniform(.91,1.09), rng.uniform(-.045,.055),
            )


def mantle_frame(u, v, side):
    p, _ = mantle_point(u, v, side)
    along = mantle_point(min(1, u + .006), v, side)[0] - mantle_point(max(0, u - .006), v, side)[0]
    cross = mantle_point(u, min(1, v + .018), side)[0] - mantle_point(u, max(0, v - .018), side)[0]
    return p, along.cross(cross).normalized() * side


@lru_cache(maxsize=2)
def shoulder_bed(side):
    """Reconstruct a continuous support and normal field from the mantle stations."""
    us, vs = np.linspace(0,1,145), np.linspace(0,1,65)
    field = np.array([[tuple(mantle_point(u,v,side)[0]) for v in vs] for u in us])
    # Relax station corners over less than a millimetre. All feather roots
    # then sample the same bed, including roots on opposite sides of a knot.
    for axis in (0,1):
        moved = np.moveaxis(field,axis,0)
        padded = np.pad(moved,((2,2),(0,0),(0,0)),mode="edge")
        field = np.moveaxis(sum(w*padded[i:i+len(moved)] for i,w in enumerate((1,4,6,4,1)))/16,0,axis)
    normals = np.cross(np.gradient(field,axis=0),np.gradient(field,axis=1))*side
    normals /= np.maximum(1e-9,np.linalg.norm(normals,axis=2,keepdims=True))
    return field,normals


def shoulder_frame(u,v,side):
    from scene_tools import V

    bed,normals = shoulder_bed(side)
    u,v = max(0.,min(1.,u))*(len(bed)-1), max(0.,min(1.,v))*(bed.shape[1]-1)
    i,j = min(int(u),len(bed)-2),min(int(v),bed.shape[1]-2)
    du,dv = u-i,v-j
    weights = ((1-du)*(1-dv),du*(1-dv),(1-du)*dv,du*dv)
    def sample(field):
        return V(field[i,j]*weights[0]+field[i+1,j]*weights[1]
                 +field[i,j+1]*weights[2]+field[i+1,j+1]*weights[3])
    return sample(bed),sample(normals).normalized()


def remex_surface(guide, t, across):
    """The folded shafts continue past the rump in a tapering, layered fan."""
    from scene_tools import V

    # The root follows the mantle until the free shaft clears the scapulars.
    # From there each shaft describes one continuous arc, independent of the
    # rapidly narrowing boundary of the old closed-wing carrier sheet.
    root, _ = mantle_frame(guide.root, guide.lane, guide.side)
    j = guide.index
    if guide.primary:
        q = (j - 4) / 7
        # Middle outer primaries make the wing point; the last primary is shorter.
        tip_x = 45.8 + 19.4 * math.sin((.17 + .83 * q) * math.pi * .665)
        tip_z = 34.8 - .345 * (tip_x - 45.) - .67 * q
        tip_y = 8.1 + 1.40 * (1 - q)
    else:
        q = j / 3
        tip_x = 36.0 + 13.0 * q
        tip_z = 42.4 - .45 * (tip_x - 36.) - .51 * q
        tip_y = 12.4 - 2.7 * q
    tip_x += guide.tip_jitter
    # Gentle first-derivative continuity at both ends. Between those ends,
    # adjacent outward webs bank over the edge of the preceding feather.
    outward = guide.side
    bow = math.sin(math.pi*t)
    x = root.x + (tip_x - root.x)*t
    y = abs(root.y)*(1-t) + tip_y*t + (1.65 + .36*q)*bow
    z = root.z*(1-t) + tip_z*t + (.75 + .78*(1-q))*bow
    width = guide.width * math.sin(math.pi * t**.79)**.60
    width *= (.85 if across < 0 else 1.14)
    web = across * width
    y += (.38 + guide.bank) * web + .12 * bow * (1 - abs(across)**1.7)
    z -= web
    x -= .78 * across**2 * width * (.15 + .85*t)
    return V((x, outward*y, z))

def remex_vane(batch, guide, index, portable):
    stations = np.concatenate((np.linspace(.045,.92,21 if portable else 32), [.952,.978,.994]))
    split, _ = guide.parted_web()
    stations = np.unique(np.append(stations, (split - .020, split, split + .020)))
    widths = (-1.,-.94,-.83,-.68,-.42,0.,.42,.68,.83,.94,1.)
    bone = "Folded scapulars" + name_side(guide.side)
    rows = [
        [batch.v(remex_surface(guide,t,across), bone, atlas_uv(index,t,across)) for across in widths]
        for t in stations
    ]
    batch.grid(rows, reverse=guide.side > 0)
    for t, row in ((0.,rows[0]),(1.,rows[-1])):
        tip = batch.v(remex_surface(guide,t,0.), bone, atlas_uv(index,t,0.))
        for a,b in zip(row,row[1:]):
            order = (tip,b,a) if t == 0 else (a,b,tip)
            batch.face(*(order[::-1] if guide.side > 0 else order))


@lru_cache(maxsize=1)
def tile_layout():
    # Only the dominant scapulars need twice the resolution in both axes.
    # Two rows of 2x2 blocks occupy the first four atlas rows. Regular
    # coverts, remiges and the inner-coat swatch share the smaller blocks.
    feathers = (*guides(),*long_vanes())
    large=[i for i,g in enumerate(feathers) if isinstance(g,Guide) and g.seating >= .14 and not g.greater]
    layout={i:(2*(j%(ATLAS_COLS//2)),2*(j//(ATLAS_COLS//2)),2) for j,i in enumerate(large)}
    first=2*math.ceil(len(large)/(ATLAS_COLS//2))*ATLAS_COLS
    for j,index in enumerate(i for i in range(len(feathers)) if i not in layout):
        slot=first+j
        if slot >= ATLAS_COLS*ATLAS_ROWS-1:
            raise ValueError("Folded feather atlas is full")
        layout[index]=(slot%ATLAS_COLS,slot//ATLAS_COLS,1)
    layout[SEAT_TILE]=(ATLAS_COLS-1,ATLAS_ROWS-1,1)
    return layout


def atlas_uv(index,t,across):
    x,y,span=tile_layout()[index]
    pu,pv=PADDING/(TILE_WIDTH*span),PADDING/(TILE_LENGTH*span)
    return ((x + span*(pu+(across*.5+.5)*(1-2*pu)))/ATLAS_COLS,
            (y + span*(pv+t*(1-2*pv)))/ATLAS_ROWS)


def vane_noise(rng,shape,frequencies):
    """Band-limited variations shared by adjacent, interlocking barbules."""
    ny,nx=frequencies
    values=rng.uniform(-1.,1.,(ny+1,nx+1))
    y,x=np.linspace(0,ny-.0001,shape[0])[:,None],np.linspace(0,nx-.0001,shape[1])[None,:]
    i,j=y.astype(int),x.astype(int)
    a,b=y-i,x-j
    a,b=a*a*(3-2*a),b*b*(3-2*b)
    return ((1-a)*((1-b)*values[i,j]+b*values[i,j+1])
            +a*((1-b)*values[i+1,j]+b*values[i+1,j+1]))


def seat_pigment(u,v):
    grain=sample_web(340*u+38*v,83*v+17*np.sin(3*u),633)
    return (np.array((.356,.351,.306))+.039*grain[...,None]
            +falling_mask(.09,.47,u)[...,None]*np.array((.073,.082,.112)))


def feather_material(substrate, geometry):
    """Matte olive coverts, brown remiges and buff keratin margins in feather UVs."""
    finish = substrate.copy()
    finish.name = "Folded wing | registered individual feather pigment"
    tree = finish.node_tree
    pigment_node = next(node for node in tree.nodes if node.type == "TEX_IMAGE")
    width_px,height_px = ATLAS_COLS*TILE_WIDTH,ATLAS_ROWS*TILE_LENGTH
    atlas = np.ones((height_px, width_px, 4), dtype=np.float32)
    normals = np.ones_like(atlas)
    normals[:, :, :2] = .5
    def axis(size):
        return np.clip((np.arange(size) + .5 - PADDING)/(size - 2*PADDING), 0, 1)
    axes={s:(axis(TILE_LENGTH*s)[:,None],axis(TILE_WIDTH*s)[None,:]*2-1) for s in (1,2)}
    rng = np.random.default_rng(12318)
    for index, guide in enumerate(geometry):
        tile_x,tile_y,span=tile_layout()[index]
        t,across=axes[span]
        width=abs(across)
        remex = isinstance(guide, ExposedRemex)
        if remex:
            base = np.array((.340,.321,.292) if guide.primary else (.375,.358,.326))
            # The outer (positive-across) web is the exposed hem in the stacked
            # primaries. Its pale woven edge runs over the dark next feather.
            outer_edge = np.exp(-((across-.85)/(.144-.021*t))**4)
            inner_edge = np.exp(-((across+.84)/(.16-.018*t))**2)
            edge = (.45*outer_edge + .27*inner_edge) * (.61+.39*np.sin(np.pi*t*.88)**.6)
            length_mm, width_mm = 41., guide.width
        else:
            # Similar anatomical neighbourhoods share pigment across feather
            # boundaries. The short feathers nearest the cheek carry more of
            # its neutral grey; exposed dorsal webs grade into olive-brown.
            u = guide.root_u + t*guide.length/SPAN_MM
            lane = guide.lane + t*guide.sweep
            chord = np.clip((lane-.20)/.68,0.,1.)
            front = falling_mask(.11,.50,u)
            base = np.array((.374,.360,.302)) + chord[...,None]*np.array((.056,.047,.039))
            base += front[...,None]*np.array((.086,.096,.148))
            if guide.greater:
                base += np.array((.101,.104,.129))*(.37+.63*t[...,None])
            base -= (1-front[...,None])*np.array((.0,.018,.027))
            edge = .038*np.exp(-((width-.90)/.145)**2)*(.20+.80*t)
            length_mm, width_mm = guide.length, guide.width*.5
        shade = rng.uniform(-.015,.014) - .045*(1.-t)**2
        wear = .90 + .10*np.sin(16*t+.71*index)
        # Individual barbs arc towards the tip and gather into small bundles.
        # Give along-shaft detail more texels than across-shaft detail.
        # The two webs have independent pitch and stagger. Soft groups lose
        # coherence on the outer web instead of meeting in repeated chevrons.
        rake = np.where(across < 0,rng.uniform(.16,.30),rng.uniform(.16,.30))
        rake = rake * (1. + .18*np.sin(9*t+index) + .10*across)
        oblique = t - rake*width**1.15
        oblique += .011*np.sin(10*t + 2.3*across + .5*index)
        density = rng.uniform(22.,27.)
        phase = rng.uniform(0,1) + density*oblique + .12*across
        grouped = np.cos(math.tau*(phase + .18*np.sin(phase*1.36)))
        fine = np.cos(math.tau*(2.5*phase + .12*np.sin(phase*.79)))
        shaft = np.exp(-(across/(.033 + .044*(1-t)))**2)
        barb = .65*grouped+.35*fine
        grain = .56 + .22*np.sin(19*oblique+3.6*across+index) + .13*np.cos(42*t-3*across)
        tint = grain*(.043*grouped+.027*fine)*(1-.48*shaft) + .048*shaft*np.sin(np.pi*t)**.7
        tint += .010*np.cos(phase*1.95 + .5*np.sin(5.*across))
        if not remex:
            # Lay individual, slightly unequal barb groups along either side
            # of the shaft. Small local changes in pitch fan out through the
            # vane. Spacing is integrated once, keeping each barb continuous.
            shape = (len(t),across.shape[1])
            clumps = vane_noise(rng,shape,(10,7))
            breaks = vane_noise(rng,shape,(32,18))
            filaments = vane_noise(rng,shape,(99,47))
            rake = np.where(across<0,rng.uniform(.22,.36),rng.uniform(.22,.37))
            oblique = t - rake*(width**1.06 + .24*width**2)
            # Neighbouring groups fork, curve and rejoin. The shaft stays
            # continuous while the edges lose coherence through short breaks.
            oblique += width*(.017*np.sin(8.5*t+4.2*across+index)
                              +.025*clumps + .005*breaks)
            knots = np.cumsum(rng.uniform(.022,.044,96))-.64
            phase = np.interp(oblique,knots,np.arange(len(knots)))
            strength = np.interp(phase,np.arange(len(knots)),rng.uniform(.53,1.08,len(knots)))
            soft_gaps = np.clip(.46+.58*breaks+.24*clumps,.05,.96)
            ridge = .5+.5*np.cos(math.tau*(phase+.11*breaks))
            group = (ridge**1.23-.42)*strength*soft_gaps
            # Each group has finer fibres, with tint and relief fading
            # independently before they reach the edge of the web.
            siblings = .5*np.sin(math.tau*(2.63*phase+.36*filaments+.43*breaks))
            grain = (group + .19*siblings + .19*filaments + .12*breaks)
            rim = 1-.39*np.clip((width-.73)/.27,0.,1.)**2
            shaft = np.exp(-(across/(.019+.025*(1-t)))**2)
            barb = grain*rim
            # Rotate photographed microstructure into each individual web.
            # The two webs can differ in barb angle and take independent
            # samples. Their geometry still supplies the vane and split tip.
            along=t*guide.length
            cross=across*.5*guide.width*np.maximum(0,np.sin(np.pi*t**.74))**.53
            along=along+.64*guide.length*t*(1-t)*(.65*width+.35*width**2)
            angle=np.where(across<0,-.95,1.28)*np.arctan2(.5*guide.width,rake*guide.length)
            # The strongest coherent group markings broaden towards the
            # posterior scapulars. The finer anterior coverts mingle with
            # the cheek at the shoulder and have shorter, more broken webs.
            # Choose a physical sampling pitch for this feather. Changing a
            # scale after multiplying by distance would turn the last part
            # of the rachis back through the same texels and broaden its barbs.
            midshaft=guide.root_u+.50*guide.length/SPAN_MM
            pix=8.0+2.2*falling_mask(.15,.55,midshaft)
            x=pix*.82*(along*np.cos(angle)+cross*np.sin(angle)) + 12.3*index
            y=pix*(-along*np.sin(angle)+cross*np.cos(angle)) + 5.7*index
            micro=sample_web(2.1*x,2.1*y,index)
            # Keep long actual pairs of barbs together on the principal
            # scapulars. Small independent samples contribute the loose
            # fibres and local variations on both sides of their rachis.
            intact=joined_web(t,across,guide,index)
            sampled=.32*intact+.68*micro
            coherence=.81+.41*clumps+.12*breaks
            # Resolve fine barb shafts above the scale of the large, soft web
            # markings. The extended, curved sample tracks remain tied to the
            # physical vane while the two sides of its rachis can separate.
            barb=(.045*barb + .47*sampled)*(.83+.28*clumps)
            # A barb line is legible at macro scale, while adjacent webs
            # merge at portrait distance. The more exposed lower edging of
            # the greater coverts makes the overlap legible from a distance.
            cu,cv=guide.projection(t,across)
            groups=tract_pigment(cu,cv,guide.greater)
            tint=.88*(.44*barb - .012*shaft + .010*clumps) + .016*groups
            # Subpixel barb relief averages away at portrait zoom. At grazing
            # angles it supplies the higher contrast of the photographic
            # macro without etching a second broad stripe into each vane.
            padded=np.pad(micro,((2,2),(2,2)),mode="edge")
            blur=(4*micro+padded[2:-2,:-4]+padded[2:-2,4:]
                  +padded[:-4,2:-2]+padded[4:,2:-2])/8.
            fine_relief=micro-blur
            tint+=.092*fine_relief
            if guide.greater:
                tint *= .71
                edge += .067*np.exp(-((across-.864)/.10)**2)*t**.88
        rgb = base + (shade+tint)[...,None] + (wear*edge)[...,None]*np.array((1.,.923,.744))
        if not remex and guide.root_u < .18:
            bedding=falling_mask(.065,.185,cu)[...,None]*.94
            rgb=rgb*(1-bedding)+seat_pigment(cu,cv)*bedding
        x,y=tile_x*TILE_WIDTH,tile_y*TILE_LENGTH
        slot=np.s_[y:y+span*TILE_LENGTH,x:x+span*TILE_WIDTH,:3]
        atlas[slot] = np.clip(rgb,0,1)
        # Vane ridges are only micrometres high. The colour margin does not
        # create a second, millimetre-scale ridge in the lighting response.
        height = (.0054 if remex else .006)*barb + .025*shaft*(1-.64*t)
        if not remex:
            height+=.023*fine_relief
        dy,dx = np.gradient(height, length_mm/(span*TILE_LENGTH),(2*width_mm)/(span*TILE_WIDTH))
        vectors = np.stack((-dx,-dy,np.ones_like(dx)),axis=-1)
        normals[slot] = .5+.5*vectors/np.linalg.norm(vectors,axis=-1,keepdims=True)
    # The fixed support is an inner contour coat. It has a separate, dull
    # grain tile, used only where neighbouring free vanes part.
    t,across=axes[1]
    u=(t+np.zeros_like(across))
    v=(across+np.zeros_like(t)+1)*.5
    seat=seat_pigment(u,v)
    atlas[-TILE_LENGTH:,-TILE_WIDTH:,:3]=np.clip(seat,0,1)
    def packed(name, pixels, space):
        image = bpy.data.images.new(name,width_px,height_px,alpha=False)
        image.colorspace_settings.name = space
        image.pixels.foreach_set(pixels.ravel())
        image.update()
        image.file_format = "PNG"
        image.pack()
        return image

    pigment_node.image = packed("Folded wing | overlapping feather registration",atlas,"sRGB")
    normal_texture = tree.nodes.new("ShaderNodeTexImage")
    normal_texture.image = packed("Folded wing | intrinsic vane normals",normals,"Non-Color")
    normal = tree.nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = .72
    tree.links.new(normal_texture.outputs["Color"],normal.inputs["Color"])
    principled = tree.nodes.get("Principled BSDF")
    tree.links.new(normal.outputs["Normal"],principled.inputs["Normal"])
    principled.inputs["Roughness"].default_value = .84
    principled.inputs["Specular IOR Level"].default_value = .16
    finish["Scapular microstructure"] = f"Adapted from C-M, {GRAIN_REFERENCE} (CC BY-SA 4.0)."
    return finish


def feather_surface(u, v, guide, t, across):
    p, n = shoulder_frame(u, v, guide.side)
    free = smooth(.14, .72, t)
    cap = math.sin(math.pi * t) ** .64
    # A rooted vane arches along the rachis, banks across the preceding
    # feather and relaxes at its cap. The shoulder mantle sits higher than
    # the narrow median coverts below it.
    shoulder = guide.cohort in SCAPULAR_TRACTS
    stack = (.36 if shoulder else .37) + .11 * math.sin(43 * guide.root_u + 1.53 * guide.cohort)
    curve = (.56 if shoulder else .69) * guide.camber
    rachis = -.34 + free * (stack + .34) + curve * smooth(.18, .83, t)
    rachis -= .18 * smooth(.82, 1., t)
    width = min(1., abs(across))
    cup = (.022 * guide.width + .026) * (1 - width ** 1.45)
    roll = (.105 + .90 * guide.roll + .078 * math.sin(31 * guide.root_u)) * across
    flex = .062 * width ** 3 * math.sin(8.2 * t + 34 * guide.root_u + across)
    # The top blade laps over its neighbour along one margin. The other
    # web relaxes into the tract, so its whole perimeter never reads as an
    # embossed plate.
    hidden = .21*smooth(.21,.85,across) * smooth(.15,.74,t)
    relief = rachis + free * cap * (cup - roll + flex - hidden)
    # Lift only the exposed web. The proximal rachis starts underneath its
    # neighbour; the sudden proximal lip otherwise casts a false scallop.
    if guide.seating > .16:
        relief += .20*smooth(.20,.83,t)
    relief -= .22*smooth(.78,.98,v)
    if guide.greater:
        relief-=.33*smooth(.64,1.,t) + .12*smooth(-.1,.9,across)
    feather = p + n*(relief+guide.seating)
    weight = 1-smooth(.071,.194,u)
    if weight > 0:
        # A short, tightly preened crescent joins the body coat to the long
        # scapulars. Seat neighbouring roots against the actual recessed bed;
        # otherwise the leading short tips stand up as individual dark chips.
        level = max(2.42*(1-smooth(.014,.19,v)),
                    2.05*(1-smooth(.016,.13,u))*(1-smooth(.45,.80,v)),1.12)
        seated=p.copy()
        seated.y+=guide.side*(.22+.22*math.sin(math.pi*u)*math.sin(math.pi*v)-level)
        seated+=n*(.035+.155*smooth(.48,.97,t))
        feather=feather.lerp(seated,.97*weight)
    return feather,n


def folded_vane(batch, guide, index, portable):
    shaft = np.linspace(.06,.84,15 if portable else 23)
    split, _ = guide.parted_web()
    secondary = 1.49 - split
    shaft = np.unique(np.append(shaft, (split - .022, split, split + .022,
                                        secondary - .018, secondary, secondary + .018)))
    shaft = shaft[shaft <= .84001]
    spans = np.linspace(-1.,1.,13 if portable else 19)
    u, v = guide.projection(shaft[:, None], spans[None, :])
    bone = "Folded scapulars" + name_side(guide.side)
    rows = []
    for i, t in enumerate(shaft):
        row = []
        for j, across in enumerate(spans):
            p, _ = feather_surface(u[i, j], v[i, j], guide, t, across)
            row.append(batch.v(p, bone, atlas_uv(index, t, across)))
        rows.append(row)
    batch.grid(rows, reverse=guide.side > 0)

    def endpoint(t, across, rise=0.):
        cu, cv = guide.projection(np.asarray(t), np.asarray(across))
        p, n = feather_surface(cu, cv, guide, t, across)
        return batch.v(p+n*rise, bone, atlas_uv(index,t,across))

    root = endpoint(0.,0.)
    for a,b in zip(rows[0],rows[0][1:]):
        batch.face(*((root,a,b) if guide.side>0 else (root,b,a)))
    # Individual barb bundles separate in the distal web. They share their
    # roots and shorten toward the margin; the tip remains a tapered brush.
    rng = random.Random(17403 + 311*index)
    for j,(lo,hi) in enumerate(zip(spans,spans[1:])):
        mid = (lo+hi)*.5
        end = 1 - .043*abs(mid)**1.7 - rng.uniform(.001,.027)
        curl = rng.uniform(-.055,.045)
        left,right = rows[-1][j:j+2]
        for f in (.38,.70,.87):
            t = shaft[-1]+f*(end-shaft[-1])
            half = (hi-lo)*.5*(1-.48*f**1.6)
            a,b = endpoint(t,mid-half,curl*f*f),endpoint(t,mid+half,curl*f*f)
            face = (left,right,b,a)
            batch.face(*(face[::-1] if guide.side>0 else face))
            left,right = a,b
        tip = endpoint(end,mid,curl)
        batch.face(*((tip,right,left) if guide.side>0 else (left,right,tip)))


def shoulder_underfeathers(batch):
    """Short marginal coverts lap over the webbing at the leading shoulder."""
    rng = random.Random(718199)
    stations = np.array((.04,.15,.30,.47,.64,.79,.90,.97))
    widths = np.array((-1.,-.70,-.32,0.,.40,.74,1.))
    count = 0
    for side in (-1,1):
        for row in range(16):
            lane = .048 + .915*(row+rng.uniform(-.27,.27))/15
            # Basal feathers overlap all the way under the larger free vanes.
            # Let each follicle group follow the shoulder fan and give its
            # neighbours staggered tips, including around the leading lip.
            root = rng.uniform(.0005,.025)
            while root < .73:
                front = 1-smooth(.025,.14,root)
                chord = lane + .038*math.sin(12*root+3.4*lane)*math.sin(math.pi*lane)
                length = rng.uniform(5.6,8.8) + (1-front)*rng.uniform(2.5,4.2)
                width = rng.uniform(2.65,4.20) * (1-.46*front)
                length *= 1-.12*front
                guide = Guide(side,1,root,chord,length,width,
                              -.13*math.sin(math.pi*chord) + rng.uniform(-.030,.064),
                              rng.uniform(.10,.22),rng.uniform(-.027,.026),rng.uniform(-.062,.061),
                              -.51 + .27*front + rng.uniform(-.055,.045))
                root += rng.uniform(.025,.049)+(1-front)*rng.uniform(.012,.027)
                # Choose the nearest anatomical pigment family. The basal
                # layer should not switch from mantle olive to a pale covert
                # whenever two neighbouring short feathers overlap.
                visible_chord = min(5,int(6*chord))
                offset = sum(len(tract[1]) for tract in TRACTS[:visible_chord])
                tile = offset + rng.randrange(len(TRACTS[visible_chord][1]))
                def pigment(u,v,t,across):
                    if guide.root_u < .105:
                        return atlas_uv(SEAT_TILE,u,2*v-1)
                    return atlas_uv(tile,t,across)
                u,v = guide.projection(stations[:,None],widths[None,:])
                bone = "Folded scapulars" + name_side(side)
                rows = []
                for i,t in enumerate(stations):
                    row_vertices = []
                    for j,across in enumerate(widths):
                        pt,_ = feather_surface(u[i,j],v[i,j],guide,t,across)
                        row_vertices.append(batch.v(pt,bone,pigment(u[i,j],v[i,j],t,across)))
                    rows.append(row_vertices)
                batch.grid(rows,reverse=side>0)
                for t,row_vertices in ((0.,rows[0]),(1.,rows[-1])):
                    u,v = guide.projection(np.array(t),np.array(0.))
                    pt,_ = feather_surface(u,v,guide,t,0.)
                    end = batch.v(pt,bone,pigment(u,v,t,0.))
                    for a,b in zip(row_vertices,row_vertices[1:]):
                        tri = (end,b,a) if t==0. else (a,b,end)
                        batch.face(*(tri[::-1] if side>0 else tri))
                count += 1
    return count


def surface_barbs(batch, guide, index, portable):
    """Shallow swept barb bundles crest the vane and taper down into its web."""
    bone = "Folded scapulars" + name_side(guide.side)
    rng = random.Random(21763 + index*199)
    count = 19 if portable else 30
    for side in (-1,1):
        for i in range(count):
            start = .15 + .66*(i + rng.uniform(.12,.87))/count
            reach = min(.982-start, rng.uniform(.14,.28))
            root = rng.uniform(.045,.38)
            margin = rng.uniform(.59,.99)
            radius = rng.uniform(.030,.061)
            height = rng.uniform(.022,.042)
            steps = (0.,.25,.57,.82,1.)
            ts = start + np.asarray(steps)*reach
            aa = side*(root + (margin-root)*np.asarray(steps)**.78)
            us, vs = guide.projection(ts,aa)
            path = [feather_surface(u,v,guide,t,across)
                    for u,v,t,across in zip(us,vs,ts,aa)]
            rows = []
            for j,((pt,n),t,across,f) in enumerate(zip(path,ts,aa,steps)):
                along = path[min(j+1,4)][0]-path[max(j-1,0)][0]
                taper = math.sin(f*math.pi)**.56
                spread = n.cross(along).normalized()*radius*(.13+.87*taper)
                uv = atlas_uv(index,t,across)
                lip = pt+n*(-.016 + .010*taper)
                along_uv = radius / guide.length * taper * side
                rows.append([batch.v(lip-spread,bone,atlas_uv(index,t-along_uv,across)),
                             batch.v(lip+n*(height*taper),bone,uv),
                             batch.v(lip+spread,bone,atlas_uv(index,t+along_uv,across))])
            batch.grid(rows,reverse=True)
    return 2*count


def edge_barbs(batch, guide, index, portable):
    """Tapered marginal barb bundles follow the swept web out of its fringe."""
    bone = "Folded scapulars" + name_side(guide.side)
    rng = random.Random(80117 + 133 * index)
    count = (8 if portable else 13) + int(guide.cohort in SCAPULAR_TRACTS) * 3
    for edge in (-1, 1):
        for i in range(count):
            start = 0.40 + 0.52 * (i + rng.uniform(0.05, 0.89)) / count
            reach = rng.uniform(.039, .073)
            split = rng.uniform(.31, .50)
            width = rng.uniform(.034, .070)
            height = rng.uniform(.038, .10)
            path = []
            for step in (0., 0.38, 0.72, 1.):
                t = start + reach * step
                across = edge * (.75 + split * step ** 1.14)
                cu, cv = guide.projection(np.asarray(t), np.asarray(across))
                p, n = feather_surface(cu, cv, guide, t, across)
                path.append((p + n * (-0.028 + height * step**1.56), n, t, min(1., abs(across)) * edge))
            rows = []
            for j, (p, n, t, across) in enumerate(path):
                tangent = path[min(j + 1, 3)][0] - path[max(0, j - 1)][0]
                spread = n.cross(tangent).normalized() * width * (1 - 0.92 * j / 3)
                uv = atlas_uv(index, t, across)
                rows.append([batch.v(p - spread, bone, uv), batch.v(p + spread, bone, uv)])
            batch.grid(rows, reverse=True)
    return 2 * count


def falling_mask(lo, hi, values):
    part = np.clip((values - lo) / (hi - lo), 0, 1)
    return 1 - part * part * (3 - 2 * part)


def folded_foundation_offset(xyz):
    """Nest the shoulder seam beneath overlapping plumage in the closed pose."""
    u = (xyz[:, 0] * 1000 / MM + OX - 390) / 628
    row = OY - xyz[:, 2] * 1000 / MM
    top = np.interp(u, MANTLE_STATIONS[0], MANTLE_STATIONS[1])
    bottom = np.interp(u, MANTLE_STATIONS[0], MANTLE_STATIONS[2])
    v = (row - top) / np.maximum(bottom - top, 0.5)
    shoulder = falling_mask(0.39, 0.70, u)
    upper_lip = falling_mask(0.014, 0.19, v)
    front_lip = falling_mask(0.016, 0.13, u) * falling_mask(0.45, 0.80, v)
    # The original skin projects 0.22–0.44 mm above the mantle. Lower this
    # continuous carrier beneath even the short, seated marginal feathers.
    inner_seat = 1.12*falling_mask(.70,.94,u)
    depth = np.maximum.reduce((2.42*upper_lip*shoulder, 2.05*front_lip, inner_seat))
    offset = np.zeros_like(xyz)
    offset[:, 1] = -np.sign(xyz[:, 1]) * (depth * 0.001)
    return offset


def cushion_shoulder_floor(floor,finish):
    floor.data.materials[0]=finish
    uv=floor.data.uv_layers.active.data
    for loop in floor.data.loops:
        p=floor.data.vertices[loop.vertex_index].co
        u=np.clip((p.x*1000/MM+OX-390)/628,0.,1.)
        top=np.interp(u,MANTLE_STATIONS[0],MANTLE_STATIONS[1])
        bottom=np.interp(u,MANTLE_STATIONS[0],MANTLE_STATIONS[2])
        v=np.clip((OY-p.z*1000/MM-top)/max(.5,bottom-top),0.,1.)
        uv[loop.index].uv=atlas_uv(SEAT_TILE,u,2*v-1)


def folded_mantle_offset(points):
    # The open-wing carrier bends about a different set of bones. Tuck it
    # especially deep under the anterior shoulder while closed. The existing
    # clearance morph restores its exact flight coordinates when it opens.
    offset=folded_foundation_offset(points)
    u=(points[:,0]*1000/MM+OX-390)/628
    tuck=3.6*falling_mask(.68,.93,u)
    offset[:,1]-=.001*np.sign(points[:,1])*tuck
    return offset


def nest_folded_foundation(floor):
    coords = np.empty(len(floor.data.vertices) * 3, dtype=np.float32)
    floor.data.vertices.foreach_get("co", coords)
    floor.data.vertices.foreach_set("co", coords + folded_foundation_offset(coords.reshape(-1, 3)).ravel())
    floor.data.update()


def nest_aft_carrier(floor):
    """Keep the support under the individually exposed rear vane webs."""
    coords = np.empty(len(floor.data.vertices) * 3, dtype=np.float32)
    floor.data.vertices.foreach_get("co", coords)
    points = coords.reshape(-1,3)
    u = (points[:,0] * 1000 / MM + OX - 390) / 628
    row = OY - points[:,2] * 1000 / MM
    top = np.interp(u, MANTLE_STATIONS[0], MANTLE_STATIONS[1])
    bottom = np.interp(u, MANTLE_STATIONS[0], MANTLE_STATIONS[2])
    v = (row - top) / np.maximum(bottom - top, .5)
    exposure = (1 - falling_mask(.39,.63,u)) * (1 - falling_mask(.41,.77,v))
    points[:,1] -= np.sign(points[:,1]) * (.00112 * exposure)
    floor.data.vertices.foreach_set("co", coords)
    floor.data.update()


def folded_contact_offset(coords):
    """Tuck the dorsal covert tips under the registered folded wing edge."""
    x, y, z = coords.T * 1000
    lateral = abs(y)
    u = (x / MM + OX - 390) / 628
    edge_row = np.interp(u, MANTLE_STATIONS[0], MANTLE_STATIONS[1])
    target_z = (OY - edge_row) * MM - 2.25
    wing = (1 - falling_mask(4, 11.5, x)) * falling_mask(24, 33, x)
    outside = (1 - falling_mask(8, 12.3, lateral)) * falling_mask(18, 22.8, lateral)
    contact = np.clip(z - target_z, 0, 4.65) * wing * outside
    return np.column_stack((np.zeros_like(contact), -0.22 * contact * np.sign(y), -contact)) * 0.001


def release_on_extension(obj, rig, name, offset_function):
    """Carry the closure offset on the bind surface, release it into flight."""
    keys = obj.data.shape_keys
    if keys is not None and name in keys.key_blocks:
        return
    if keys is None:
        obj.shape_key_add(name="Basis")
        keys = obj.data.shape_keys
    original = np.empty(len(keys.reference_key.data)*3, dtype=np.float32)
    keys.reference_key.data.foreach_get("co", original)
    offset = offset_function(original.reshape(-1,3)).astype(np.float32).ravel()
    if not np.any(offset):
        return
    coords = np.empty_like(original)
    for key in keys.key_blocks:
        key.data.foreach_get("co",coords)
        key.data.foreach_set("co",coords+offset)
    release = obj.shape_key_add(name=name,from_mix=False)
    release.data.foreach_set("co",original)
    release.value = 0
    driver = release.driver_add("value").driver
    driver.type = "SCRIPTED"
    folded = driver.variables.new()
    folded.name = "folded"
    folded.type = "SINGLE_PROP"
    folded.targets[0].id = rig
    folded.targets[0].data_path = 'pose.bones["Folded scapulars.L"].scale[0]'
    driver.expression = "min(max((0.96 - folded) / 0.80, 0), 1)"


def tuck_coverts(scene, rig, portable):
    names = (DEPLOYING_MANTLE, *COVER_PLACEHOLDERS) if portable else (DEPLOYING_MANTLE, *COVER_PLACEHOLDERS, *DETAIL_PARTS)
    for name in names:
        obj = scene.objects.get(name)
        if obj is None or obj.parent != rig:
            continue
        offset = folded_mantle_offset if name == DEPLOYING_MANTLE else folded_contact_offset
        release_on_extension(obj,rig,OPEN_CLEARANCE,offset)
        obj["Folded wing contact"] = "Dorsal covert roots tuck beneath the folded scapulars. Their original coordinates return during deployment."


def folded_flight_stack(points):
    # Under the folded webs the true primaries/secondaries lie banked tightly
    # together. Their dorsal and ventral edges must not stick out of the fan.
    x,y,z = points.T*1000.
    gain = 1.-falling_mask(-1.,31.,x)
    plane = 56.7 - .425*x
    height = (plane-z)*(.72*gain)
    inset = np.sign(y)*gain*(2.85 + .11*np.minimum(8.,abs(z-plane)))
    return .001*np.column_stack((np.zeros_like(x),-inset,height))


def finish_folded_flight_stack(scene, rig, portable=False):
    names = ("Primaries","Secondaries and tertials")
    names += ("Flight feather shafts | primaries and secondaries",) if portable else DETAIL_PARTS
    for name in names:
        obj=scene.objects.get(name)
        if obj is not None and obj.parent==rig:
            release_on_extension(obj,rig,"Folded remiges unfurl",folded_flight_stack)


def install_folded_plumage(scene, rig, portable=False):
    """Place articulated vanes over the original registered folded foundation."""
    tuck_coverts(scene, rig, portable)
    if all(name in scene.objects for name in MESH_NAMES):
        return tuple(scene.objects[name] for name in MESH_NAMES)
    floor = scene.objects[FOLDED_SHEET]
    collection = floor.users_collection[0]
    geometry = tuple(guides())
    remiges = tuple(long_vanes())
    finish = feather_material(floor.data.materials[0], (*geometry,*remiges))
    cushion_shoulder_floor(floor,finish)
    nest_folded_foundation(floor)
    nest_aft_carrier(floor)
    batches = (Batch(), Batch(), Batch())
    counts = [0, 0, len(remiges)]
    rim_counts = [0, 0, 0]
    vane_barbs = [0, 0, 0]
    for index, guide in enumerate(geometry):
        tract = int(guide.cohort not in SCAPULAR_TRACTS)
        folded_vane(batches[tract], guide, index, portable)
        vane_barbs[tract] += surface_barbs(batches[tract], guide, index, portable)
        rim_counts[tract] += edge_barbs(batches[tract], guide, index, portable)
        counts[tract] += 1
    underfeathers = shoulder_underfeathers(batches[1])
    counts[1] += underfeathers
    for index, guide in enumerate(remiges, len(geometry)):
        remex_vane(batches[2], guide, index, portable)
    result = tuple(batch.finish(name, collection, [finish], rig) for batch, name in zip(batches, MESH_NAMES))
    result[1]["Shoulder underfeathers"] = underfeathers
    for obj, count, rim_count, barbs in zip(result, counts, rim_counts, vane_barbs):
        obj["Individual vanes"] = count
        obj["Geometric rim barbs"] = rim_count
        obj["Raised vane barb bundles"] = barbs
        obj["Adult greater-covert reference"] = AGEING_PLATES
        obj["Adult closed-wing pigment reference"] = ADULT_WING
        obj["Folded-wing tract reference"] = FOLDED_TRACTS
    return result
