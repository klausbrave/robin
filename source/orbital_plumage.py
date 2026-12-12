"""The fixed palpebral opening and the small feathers that frame it."""
import math
import random

import numpy as np
from mathutils.bvhtree import BVHTree

from anatomy import surface
from feathers import name_side
from morphology import MM, OX, OY, smooth, theta_at, uv_at
from scene_tools import Batch


def surface_coordinates(point, side):
    py = OY - point.z / MM
    theta = theta_at(OX + point.x / MM, py, side)
    return py, theta


def geometry_tree(obj):
    mesh = obj.data
    mesh.calc_loop_triangles()
    return BVHTree.FromPolygons(
        [v.co * 1000 for v in mesh.vertices],
        [tuple(tri.vertices) for tri in mesh.loop_triangles], all_triangles=True)


def socket(collection, rig, side, basis, skin, tear):
    from contour_filaments import groom_finish

    center, normal, horizontal, up = basis
    reverse = horizontal.cross(up).dot(normal) > 0
    shell = next(obj for obj in rig.children if obj.name == "Continuous contour surface")
    cranial = geometry_tree(shell)
    globe = next(obj for obj in collection.objects if obj.name == "Eye globe" + name_side(side))
    eyeball = geometry_tree(globe)
    mesh = Batch()
    rings = [[] for _ in range(10)]
    shades = []

    def vertex(p):
        return mesh.v(p, 'Head', uv_at(*surface_coordinates(p, side)))

    def ray_hit(tree, plane):
        return tree.ray_cast(center + plane + normal * 12., -normal, 30.)[0]

    # Fit the lid to the actual triangulated skull. In profile the upper
    # nasal lid descends toward the bill and rises toward the temporal corner.
    # The lower lid rolls more gently over the cornea. The rotating globe
    # remains spherical underneath this fixed, asymmetric opening.
    for i in range(128):
        a = math.tau * i / 128
        x, y = math.cos(a), math.sin(a)
        axis = horizontal*x + up*y
        lo, hi = 1.15, 2.75
        for _ in range(12):
            r = .5*(lo+hi)
            cornea = ray_hit(eyeball, axis*r)
            skull = ray_hit(cranial, axis*r)
            if cornea is not None and (skull is None or (cornea-skull).dot(normal)>0):
                lo = r
            else:
                hi = r
        upper = max(0., y-.24*x)
        lower = max(0., -y+.14*x)
        lid_edge = lo*(.987 - .27*upper**1.45 - .099*lower**2)
        lid_edge += .018*math.sin(7*a+.3) + .009*math.sin(13*a+1.1)
        for j, (edge_offset, radius, merge) in enumerate((
            (0., 2.735, 0.), (.014, 2.79, 0.), (.045, 2.858, 0.),
            (.11, 2.883, 0.), (.21, 2.899, .04), (.33, 2.923, .12),
            (.49, 2.947, .38), (.67, 2.956, .71), (.86, 2.95, .94), (1.04, 2.95, 1.)
        )):
            step = edge_offset*(1.+.13*y)
            r = lid_edge+step
            plane = axis*r
            base = ray_hit(cranial, plane)
            if base is None:
                base = surface(*surface_coordinates(center+plane, side))
            height = math.sqrt(max(0., radius**2-r*r))
            envelope = max(height, (base-center).dot(normal)+.018)
            outer = center+plane+normal*envelope
            p = outer.lerp(base-normal*.026,merge)
            # Sparse coverts expose a narrow shaded crease at the canthi.
            # The fold runs into the coverts gradually on the rest of the lid.
            # The buff lower margin catches diffuse light between tiny
            # coverts. A deeper pigment crease lies under the upper lid.
            crease = .39 + .21*max(0.,-y) + .055*math.sin(3*a+.9)
            shades.append(crease+(1-crease)*smooth(.012,.52+.13*math.sin(2*a),step))
            rings[j].append(vertex(p))
    for ring in rings:
        ring.append(ring[0])
    for i in range(len(rings)-1):
        mesh.grid(rings[i:i+2], slot=2 if i==0 else 1 if i==1 else 0, reverse=reverse)
    margin = groom_finish(shell)
    margin.name = "Periocular coverts | palpebral fold" + name_side(side)
    lid = mesh.finish('Periocular feathers and palpebral margin' + name_side(side),
                      collection, [margin, skin, tear], rig)
    attr = lid.data.color_attributes.new(name="Barb reflectance", type="BYTE_COLOR", domain="POINT")
    rgba = np.ones((len(shades),4), dtype=np.float32)
    rgba[:,:3] = np.asarray(shades)[:,None]
    attr.data.foreach_set("color",rgba.ravel())
    lid.data.color_attributes.active_color = attr
    orbital_feathers(collection, rig, shell, cranial, side, basis, lid, eyeball)
    return lid


def orbital_feathers(collection, rig, shell, tree, side, basis, lid, globe_tree):
    """Grade the fine lid coverts into lores, supercilium and auriculars."""
    from contour_filaments import groom_finish
    from facial_plumage import cheek_slope
    from vane_grain import install_vane_grain

    center, normal, horizontal, up = basis
    lip_tree = geometry_tree(lid)
    def contact(x, y):
        start = center + horizontal*x + up*y + normal*20
        skin = tree.ray_cast(start, -normal, 44.)
        lip = lip_tree.ray_cast(start, -normal, 44.) if x*x+y*y < 15. else None
        return lip if lip and lip[0] is not None and (skin[0] is None or lip[3]<skin[3]) else skin

    # The visible contact line is the intersection of the globe with the
    # actual cranial shell and rolled lid. It lies inside their nominal
    # planform and its radius varies with angle.
    opening = []
    for i in range(72):
        a = i*math.tau/72
        low, high = 1.12, 2.73
        for _ in range(10):
            r = .5*(low+high)
            x,y = r*math.cos(a),r*math.sin(a)
            hit = globe_tree.ray_cast(center+horizontal*x+up*y+normal*20,-normal,44.)
            skin = contact(x,y)
            if hit[0] is not None and (skin[0] is None or hit[3]<skin[3]):
                low = r
            else:
                high = r
        opening.append(.5*(low+high))

    def aperture(angle):
        pos = (angle % math.tau) * len(opening)/math.tau
        i = math.floor(pos)
        return opening[i % len(opening)] + (opening[(i+1) % len(opening)]-opening[i % len(opening)])*(pos-i)
    batch = Batch()
    shades = []
    vane_coords = []
    dimensions = []
    stats = [0, 0]
    scatter = random.Random(19471 + side)
    shapes = random.Random(574811 + side)

    def lid_distance(x, y):
        a = math.atan2(y,x)
        return a, math.hypot(x,y)-aperture(a)

    # Variable-radius dart throwing avoids a series of annular feather rows.
    # The temporal tract continues farther into the longer cheek plumage.
    cells = {}
    cell_size = .76
    roots = []
    for _ in range(16500):
        x, y = scatter.uniform(-7.35, 8.65), scatter.uniform(-7.1, 7.45)
        angle, gap = lid_distance(x, y)
        limit = 5.27 + 1.15*math.cos(angle) + .35*math.sin(2*angle+.31)
        if gap < .10 or gap > limit + scatter.uniform(-.32, .37):
            continue
        spread = smooth(.03, 5.9, gap)
        spacing = .215 + .278*spread
        ix, iy = math.floor(x/cell_size), math.floor(y/cell_size)
        if any(math.hypot(x-ox, y-oy) < .5*(spacing+step)
               for i in range(ix-1,ix+2) for j in range(iy-1,iy+2)
               for ox, oy, step in cells.get((i,j), ())):
            continue
        cells.setdefault((ix,iy), []).append((x,y,spacing))
        roots.append((x,y,angle,gap,None))

    # Position the small terminal coverts by their free tip. This fills the
    # narrow tract behind the eye even though the local cheek flow points
    # away from it. Individual webs approach the margin obliquely.
    for i in range(117):
        a = (i + scatter.uniform(-.46,.46))*math.tau/117
        tip_r = aperture(a) + scatter.uniform(.024,.16)
        root_r = tip_r + scatter.uniform(.32,.74)
        slip = scatter.uniform(.11,.23)*(1 if math.sin(a-.28)>0 else -1)
        x,y = root_r*math.cos(a+slip),root_r*math.sin(a+slip)
        tip = tip_r*math.cos(a),tip_r*math.sin(a)
        roots.append((x,y,a,root_r-aperture(a+slip),tip))

    for x,y,angle,gap,tip_site in roots:
        grade = smooth(.02, 5.2, gap)
        length = shapes.uniform(.83,1.18)*(.51 + 1.34*grade)
        width = shapes.uniform(.82,1.21)*(.079 + .124*grade)
        lift = shapes.uniform(.83,1.16)*(.070 + .077*grade)
        # Flow heads toward the nape. The two nasal streams separate above
        # and below the eye; temporal web tips follow the cheek backward.
        rx, ry = math.cos(angle), math.sin(angle)
        dx, dy = 1., cheek_slope(x,y) + .09*math.sin(.55*x + .28*y)
        near = 1-smooth(.14, 2.75, gap)
        into = min(0., dx*rx+dy*ry)*near
        dx,dy = dx - into*rx, dy - into*ry
        dy += (1 if y > .13 else -1) * max(0.,-rx)**3 * near*.86
        shake = shapes.uniform(-.12,.12)
        dx,dy = dx-shake*dy,dy+shake*dx
        norm = math.hypot(dx,dy)
        dx,dy = dx/norm,dy/norm
        lateral = shapes.uniform(-.11,.13)*length
        if tip_site:
            dx,dy = tip_site[0]-x,tip_site[1]-y
            length = math.hypot(dx,dy)
            dx,dy = dx/length,dy/length
            width *= .86
            lateral *= .21
        if min(lid_distance(x+dx*length*t, y+dy*length*t)[1]
               for t in (.28,.55,.86,1.)) < (.022 if tip_site else .075):
            continue
        tint = shapes.uniform(.89,1.)
        variant = shapes.randrange(8)
        dimensions.append((2*width,length,lift))
        def vertex(t, u, branch=0.):
            arc = math.sin(math.pi*min(1,t))
            offset = u*width + lateral*t*t
            px,py = x + dx*t*length - dy*offset, y + dy*t*length + dx*offset
            a,d = lid_distance(px,py)
            # Project along the ocular normal onto the exact triangulated
            # skin used for the asset. Its contour differs from the analytic
            # section near the caudal socket in particular.
            if d < .025:
                px,py = (aperture(a)+.025)*math.cos(a), (aperture(a)+.025)*math.sin(a)
            p = center + horizontal*px + up*py
            base,n,_,_ = contact(px,py)
            if base is None:
                base = surface(*surface_coordinates(p,side))
                n = normal
            if n.dot(normal)<0:
                n = -n
            h = (-.038 + lift*smooth(.06,.78,t)
                 + width*.23*arc*(1-min(1.,abs(u))**1.65) + branch)
            q = base+n*h
            # Leave room above the 2.862 mm lower lid as it lifts over the
            # folded nictitating membrane and the 2.796 mm corneal apex.
            along = (q-center).dot(normal)
            planar = (q-center) - normal*along
            safe = math.sqrt(max(0.,2.90**2-planar.length_squared))
            q += normal*max(0., safe-along)
            rim = .58 + .13*max(0.,-math.sin(a))
            crease = rim+(1-rim)*smooth(.018,.40,d)
            shades.append(crease*tint*(.88+.12*smooth(.15,.79,t))*(1-.035*abs(u)))
            vane_coords.append((u, t, variant))
            return batch.v(q, "Head", uv_at(*surface_coordinates(q,side)))

        # Five joined web sections and eight swept bunches share rachis-side
        # vertices; their free ends can occlude one another in a grazing view.
        stations = (.00,.17,.33,.49,.64,.78,.90)
        rows = []
        for t in stations:
            radius = math.sin(math.pi*t)**.68
            rows.append([vertex(t, sign*radius*(.70-.25*t)) for sign in (-1,0,1)])
        # Planar (direction, cross-direction) has the horizontal × up normal.
        flip = horizontal.cross(up).dot(normal)>0
        batch.grid(rows, reverse=flip)
        tip = vertex(1., shapes.uniform(-.05,.05))
        for j in (0,1):
            tri = (rows[-1][j], rows[-1][j+1], tip)
            batch.face(*(tri[::-1] if flip else tri))
        for i,(a,b) in enumerate(zip(stations,stations[1:])):
            for sign, edge in ((-1,0),(1,2)):
                t = .5*(a+b)
                outer = sign*(math.sin(math.pi*t)**.66)*shapes.uniform(.88,1.17)
                reach = (.23+.06*grade)*math.sin(math.pi*(.11+.83*t))**.65
                left,right = rows[i][edge],rows[i+1][edge]
                rise = lift*shapes.uniform(-.08,.10)
                l = vertex(t + .43*reach - .052, .80*outer, rise*.5)
                r = vertex(t + .43*reach + .060, .79*outer, rise*.6)
                fork = vertex(t + .82*reach, .91*outer, rise)
                tip1 = vertex(t + reach + shapes.uniform(.020,.056), outer, rise)
                tip2 = vertex(t + reach + shapes.uniform(.012,.043), .89*outer, rise+.005)
                faces = [(left,l,r,right),(l,tip1,fork),(l,fork,r),(r,fork,tip2)]
                for face in faces:
                    batch.face(*(face[::-1] if (sign<0) != flip else face))
        stats[0] += 1
        stats[1] += int(x>0)

    material = groom_finish(shell)
    material.name = "Orbital coverts | fine feather pigment" + name_side(side)
    obj = batch.finish("Orbital coverts | lores and auriculars" + name_side(side),
                       collection, [material], rig)
    attr = obj.data.color_attributes.new(name="Barb reflectance", type="BYTE_COLOR", domain="POINT")
    rgba = np.ones((len(shades),4), dtype=np.float32)
    rgba[:,:3] = np.array(shades)[:,None]
    attr.data.foreach_set("color",rgba.ravel())
    obj.data.color_attributes.active_color = attr
    install_vane_grain(obj, material, vane_coords, strength=.49)
    obj["Individual orbital feathers"] = stats[0]
    obj["Temporal-side feathers"] = stats[1]
    obj["Median width, length and lift (mm)"] = np.median(dimensions, axis=0).tolist()
    obj["Target vertex clearance from lower eyelid (mm)"] = .038
    return obj
