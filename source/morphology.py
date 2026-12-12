"""Body landmarks in the lateral reference image and millimetre space."""

import math
from bisect import bisect_right

MM = 0.099
OX, OY = 525.0, 940.0
# y in the source photograph, anterior x, posterior x, transverse half-width in pixels.
RINGS = [
    (20, 310, 325, 8),
    (24, 274, 367, 47),
    (38, 235, 420, 87),
    (60, 201, 462, 110),
    (86, 178, 502, 128),
    (112, 161, 542, 140),
    (143, 154, 584, 149),
    (174, 156, 635, 157),
    (214, 168, 697, 167),
    (260, 181, 749, 182),
    (309, 186, 795, 197),
    (365, 186, 860, 210),
    (418, 193, 946, 219),
    (462, 205, 1032, 216),
    (493, 220, 1102, 206),
    (513, 230, 1130, 198),
    (529, 239, 1101, 193),
    (550, 251, 985, 186),
    (579, 270, 908, 175),
    (608, 294, 851, 157),
    (638, 327, 783, 138),
    (664, 370, 724, 113),
    (682, 409, 667, 89),
    (695, 454, 614, 62),
    (701, 498, 553, 20),
    (702, 517, 531, 5),
]
ROWS = [r[0] for r in RINGS]


def clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(x, hi))


def smooth(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def profile(py):
    i = min(max(bisect_right(ROWS, py) - 1, 0), len(ROWS) - 2)
    p, q = RINGS[i], RINGS[i + 1]
    a = RINGS[max(0, i - 1)]
    b = RINGS[min(len(RINGS) - 1, i + 2)]
    d = q[0] - p[0]
    t = clamp((py - p[0]) / d)
    t2 = t * t
    t3 = t2 * t
    values = []
    for k in (1, 2, 3):
        m0 = (q[k] - a[k]) / (q[0] - a[0])
        m1 = (b[k] - p[k]) / (b[0] - p[0])
        values.append(
            (2 * t3 - 3 * t2 + 1) * p[k]
            + (t3 - 2 * t2 + t) * m0 * d
            + (-2 * t3 + 3 * t2) * q[k]
            + (t3 - t2) * m1 * d
        )
    return values


def place(py, theta):
    front, back, w = profile(py)
    c = math.cos(theta)
    x = (back + front + (back - front) * c) * 0.5
    y = w * math.sin(theta) * (1 - 0.49 * smooth(0.05, 1, c))
    return ((x - OX) * MM, y * MM, (OY - py) * MM)


def theta_at(px, py, side):
    a, b, _ = profile(py)
    return side * math.acos(clamp((2 * px - a - b) / (b - a), -1, 1))


def uv_at(py, t):
    return ((t / (2 * math.pi)) % 1, 1 - (py - 20) / 682)


# Measured lengths from European Robin specimen 1613 (Featherbase).
PRIMARIES = (56.5, 58, 59, 60.5, 64, 64.5, 63, 59.5, 50.5, 25)
SECONDARIES = (55, 54, 53, 51.5, 49, 47, 43.5, 35.5, 24)
RECTRICES = (62, 63, 63, 63.5, 63.5, 62)
