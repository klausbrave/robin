"""Bake the contour-plumage atlas from registered photographic-style views."""

from pathlib import Path
import math
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter, distance_transform_edt
from PIL import Image, ImageDraw
from morphology import RINGS, profile

BASE = Path(__file__).resolve().parent.parent / "assets"


def sample(image, x, y):
    return np.stack(
        [
            map_coordinates(image[:, :, i], [y, x], order=1, mode="nearest")
            for i in range(3)
        ],
        axis=-1,
    )


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blend(a, b, w):
    return a * (1 - w[..., None]) + b * w[..., None]


def rgb(filename):
    return np.asarray(Image.open(BASE / filename).convert("RGB"), dtype=np.float32)


def feather_field(image, along, across, centers, angle, seed):
    """Quilt overlapping reference contour-feather patches in physical tract coordinates.

    Each patch covers a locally flat region of the body. Its longitudinal axis
    follows the shaft direction in the lateral reference. The irregular patch
    choices preserve the fine barb texture through the dorsal UV seam.
    """
    u, v = np.broadcast_arrays(along / 54.0, across / 47.0)
    ii, jj = np.floor(u).astype(np.int32), np.floor(v).astype(np.int32)
    fu, fv = u - ii, v - jj
    # Overlap only the outer third of adjacent patches to retain sharp detail.
    wx, wy = sm(0.32, 0.68, fu), sm(0.32, 0.68, fv)
    stitched = np.zeros((*u.shape, 3), dtype=np.float32)
    patches = np.asarray(centers, dtype=np.float32)
    for di, weight_x in ((0, 1.0 - wx), (1, wx)):
        for dj, weight_y in ((0, 1.0 - wy), (1, wy)):
            i, j = ii + di, jj + dj
            key = np.mod(i * 4093 + j * 3571 + i * j * 37 + seed, 997)
            pick = (key * 43 + key**2) % len(patches)
            phi = angle + 0.11 * np.sin(key * 8.13)
            du, dv = (fu - di) * 54.0, (fv - dj) * 47.0
            x = patches[pick, 0] + np.cos(phi) * du - np.sin(phi) * dv
            y = patches[pick, 1] + np.sin(phi) * du + np.cos(phi) * dv
            stitched += (weight_x * weight_y)[..., None] * sample(image, x, y)
    return stitched


def overhead_projection(colour, py, front, rear, wide, cs, sn):
    """Project the crown, mantle and rump in the bird's horizontal plane."""
    overhead = rgb("Plumage dorsal.png")
    # Longitudinal matches run from the forehead to the uppertail coverts.
    # Each row gives lateral-reference x, overhead-reference y, and the
    # half-width of the dorsal feather tract, clear of both spread wings.
    landmarks = np.array(
        [
            (145, 78, 10),
            (171, 91, 23),
            (201, 110, 38),
            (240, 130, 47),
            (285, 148, 54),
            (320, 167, 62),
            (395, 194, 73),
            (470, 225, 83),
            (560, 265, 101),
            (690, 320, 114),
            (820, 413, 129),
            (970, 526, 130),
            (1100, 637, 91),
            (1130, 675, 72),
        ]
    )
    x = (front + rear) / 2 + (rear - front) * cs / 2
    y = sn * wide * (1 - 0.49 * sm(0.05, 1, cs))
    # Register transverse positions against the model's real planform.
    # This retains the crown's natural centre part on the cylindrical UV seam.
    stations = np.rint(x).astype(np.int32)
    envelope = np.zeros(stations.max() + 1)
    np.maximum.at(envelope, stations, np.abs(y))
    occupied = np.nonzero(envelope)[0]
    model_width = np.interp(x, occupied, envelope[occupied])
    ref_y = np.interp(x, landmarks[:, 0], landmarks[:, 1])
    ref_width = np.interp(x, landmarks[:, 0], landmarks[:, 2])
    ref_x = 768 + np.clip(y / np.maximum(model_width, 1.0), -1, 1) * ref_width
    registered = sample(overhead, ref_x, ref_y)

    # Choose the well-exposed camera at each point by the direction of the
    # anatomical surface normal. The flank and orange bib stay on their own maps.
    dx_dt = (np.roll(x, -1, axis=1) - np.roll(x, 1, axis=1)) / 2
    dy_dt = (np.roll(y, -1, axis=1) - np.roll(y, 1, axis=1)) / 2
    dx_dpy = np.gradient(x, py[:, 0], axis=0)
    dy_dpy = np.gradient(y, py[:, 0], axis=0)
    nz = dx_dpy * dy_dt - dy_dpy * dx_dt
    nz /= np.sqrt(nz**2 + dx_dt**2 + dy_dt**2 + 1e-12)
    crown = sm(0.57, 0.88, nz) * (1 - sm(76, 139, py))
    dorsal = np.maximum(sm(0.06, 0.69, cs), crown)
    weight = sm(0.06, 0.48, nz) * dorsal * sm(156, 214, x)
    return blend(colour, registered, weight)


def body(output=BASE / "Contour plumage.jpg", clear_orbit=False):
    side = rgb("Plumage lateral.png")
    fh, fw = side.shape[:2]
    # Extend the RGB of the last interior plumage texel beyond the acquisition silhouette.
    dist = distance_transform_edt(np.min(side, axis=2) < 218.0)
    indices = distance_transform_edt(
        dist < 7.0, return_distances=False, return_indices=True
    )
    side = side[indices[0], indices[1]]
    h, w = 1280, 2304
    py = np.linspace(20, 702, h)[:, None]
    ang = np.arange(w)[None, :] / w * math.tau
    front, rear, wide = np.array([profile(float(y)) for y in py[:, 0]]).T[:, :, None]
    cs = np.cos(ang)
    sn = np.sin(ang)
    # Inset a few pixels from the white photographic sweep at tangencies.
    px = (rear + front) * 0.5 + (rear - front) * 0.493 * cs
    sy = np.broadcast_to(np.clip(py, 24, 696), px.shape)
    tx = np.clip(
        px,
        front + np.minimum(8.0, (rear - front) * 0.10),
        rear - np.minimum(12.0, (rear - front) * 0.15),
    )
    col = sample(side, tx, sy)
    eye = np.sqrt(((tx - 285) / 48) ** 2 + ((sy - 143) / 45) ** 2)
    col = blend(col, sample(side, tx + 19, sy + 62), 1 - sm(0.82, 1.16, eye))
    billmask = (1 - sm(193, 237, tx)) * (1 - sm(12, 29, abs(sy - 159)))
    col = blend(col, sample(side, tx + 22, sy + 43), billmask)
    mask = Image.new("L", (fw, fh))
    d = ImageDraw.Draw(mask)
    d.polygon(
        [
            (386, 271),
            (423, 245),
            (550, 242),
            (704, 280),
            (830, 320),
            (925, 396),
            (966, 480),
            (1037, 624),
            (960, 608),
            (823, 563),
            (689, 512),
            (546, 454),
            (425, 389),
            (390, 345),
        ],
        fill=255,
    )
    outside = distance_transform_edt(np.asarray(mask) == 0)
    weight = 1.0 - sm(5, 38, map_coordinates(outside, [sy, tx], order=1))
    brown_patches = [
        (525, 200),
        (549, 212),
        (570, 227),
        (593, 237),
        (610, 253),
        (528, 231),
        (550, 244),
        (589, 255),
        (620, 264),
        (572, 202),
    ]
    flank_patches = [
        (535, 567),
        (591, 580),
        (635, 592),
        (556, 603),
        (609, 604),
        (562, 578),
        (520, 593),
        (635, 565),
        (571, 612),
    ]
    # The normally hidden axillary region borrows naturally textured patches
    # from the adjacent mantle and flank. Physical lengths avoid folded maps.
    underwing = feather_field(
        side, tx * 0.79 + sy * 0.48, sy * 0.86 - tx * 0.48, flank_patches, 0.20, 13
    )
    shoulder = feather_field(
        side, tx * 0.80 + sy * 0.55, sy * 0.80 - tx * 0.55, brown_patches, 0.52, 31
    )
    col = blend(col, blend(shoulder, underwing, sm(288, 463, sy)), weight)
    if (BASE / "Plumage frontal.png").exists():
        fr = rgb("Plumage frontal.png")
        H, W = fr.shape[:2]
        # Frontal landmarks are measured on the actual matched view.
        landmarks = np.loadtxt(BASE / "Front registration.txt")
        fy = np.interp(py[:, 0], landmarks[:, 0], landmarks[:, 1])[:, None] * H
        half = np.interp(py[:, 0], landmarks[:, 0], landmarks[:, 2])[:, None] * W
        fx = W * 0.5 + sn * half * 0.97
        fv = sample(fr, fx, np.broadcast_to(fy, px.shape))
        for cx, cy, rx, ry, offset in [
            (0.421, 0.138, 0.027, 0.038, 0.068),
            (0.577, 0.138, 0.027, 0.038, 0.068),
            (0.5, 0.166, 0.056, 0.031, 0.085),
        ]:
            reg = np.sqrt(((fx / W - cx) / rx) ** 2 + ((fy / H - cy) / ry) ** 2)
            fv = blend(
                fv,
                sample(fr, fx, np.broadcast_to(fy + H * offset, px.shape)),
                1 - sm(0.75, 1.15, reg),
            )
        faceweight = (
            (1 - sm(-0.89, -0.46, cs)) * sm(20, 48, sy) * (1 - sm(651, 701, sy))
        )
        col = blend(col, fv, faceweight)
    # Dorsal feather flow follows the actual sagittal surface, where a lateral
    # camera sees only a few pixels and consequently has almost no useful detail.
    dorsal_arc = np.r_[
        0.0, np.cumsum(np.hypot(np.diff(rear[:, 0]), np.diff(py[:, 0])))
    ][:, None]
    transverse = sn * wide * (1 - 0.49 * sm(0.05, 1, cs))
    separation = 6.0 * np.sin(transverse * 0.031) + 0.0027 * transverse**2
    along = dorsal_arc + separation
    mantle = feather_field(side, along, transverse, brown_patches, 0.55, 47)
    pale = feather_field(side, along, transverse, flank_patches, 0.18, 71)
    dorsal = blend(mantle, pale, sm(531, 634, sy))
    col = blend(col, dorsal, sm(0.12, 0.77, cs) * np.ones_like(sy))
    col = overhead_projection(col, py, front, rear, wide, cs, sn)
    if clear_orbit:
        # Remove the painted line of the source photograph's eyelid. The new
        # model places a moving eye at this orbit and supplies its own rim.
        target = np.sqrt(((tx - 282.0) / 62.0) ** 2 + ((sy - 112.0) / 36.0) ** 2)
        orange = sample(side, 245.0 + (tx - 282.0) * 0.48, 162.0 + (sy - 112.0) * 0.52)
        blend_amount = 1.0 - sm(0.40, 1.05, target)
        col = blend(col, orange, blend_amount * 0.98)
    Image.fromarray(np.uint8(np.clip(col, 0, 255))).save(
        output, quality=96, subsampling=0
    )


if __name__ == "__main__":
    body()
