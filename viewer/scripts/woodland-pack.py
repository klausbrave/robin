"""Pack the two daylight volumes. Each axis is sampled independently in WebGL.
RGB stores the square root of irradiance divided by pi, A stores sun visibility.
A face slab occupies 40x22x28 texels, the two grids sit side-by-side.
"""
import hashlib
import json
import pathlib
import sys
import numpy as np


def read(f):
    field = np.fromfile(f, '<f4').reshape(6, 28, 22, 40, 4)
    assert np.isfinite(field).all() and field.min() >= 0 and field[..., 3].max() < 1.00001
    return field


def statistics(a, b):
    d = abs(a[..., :3] - b[..., :3])
    return {k: round(float(x), 7) for k, x in [('mae', d.mean()), ('p95', np.quantile(d, .95)), ('max', d.max())]}


def pack(far, near):
    field = np.concatenate((far, near), 3)
    copy = field.copy()
    copy[..., 3] = field[..., 3].mean(axis=0)
    copy[..., :3] = np.sqrt(field[..., :3] / 1.25)
    assert copy.max() < 1.00001
    compressed = np.rint(copy * 255).astype('u1')
    decoded = compressed.astype(np.float32) / 255
    decoded[..., :3] = 1.25 * decoded[..., :3] ** 2
    assert statistics(decoded, field)['mae'] < .0013
    return compressed, statistics(decoded, field)


if __name__ == '__main__':
    far, near = [read(p) for p in sys.argv[1:3]]
    dest = pathlib.Path(sys.argv[3])
    bytes_, quantisation = pack(far, near)
    dest.write_bytes(bytes_.tobytes())
    report = {'bytes': bytes_.size, 'sha256': hashlib.sha256(dest.read_bytes()).hexdigest(),
              'quantisation': quantisation, 'probes': int(near.size*2/24),
              'willowHemisphereMeans': near[..., :3].mean((1, 2, 3)).tolist(),
              'flightHemisphereMeans': far[..., :3].mean((1, 2, 3)).tolist()}
    for f in sys.argv[4:]:
        report[pathlib.Path(f).stem] = statistics(read(f), far if 'grove' in f else near)
    print(json.dumps(report, indent=2))
