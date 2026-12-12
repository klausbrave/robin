"""Reduce four visibility heights, then interleave the four shoulder poses.

Run the visibility integrator from feather-visibility.cu on shoulder.scene
for indices 0..3 with 32768 rays each, writing wing0.f32 ... wing3.f32.
Usage: python3 pack-shoulder.py DIR output.bin
"""
import json
import sys
from pathlib import Path

import numpy as np


def shade(samples):
    q = np.fromfile(samples, '<f4').reshape(-1, 4)
    assert np.isfinite(q).all() and q.min() >= 0 and q.max() < 1.00001
    return np.rint((q @ np.array([.59, .26, .12, .03])) * 255).astype('u1')


if __name__ == '__main__':
    root = Path(sys.argv[1])
    rows = json.loads((root / 'shoulder.scene.json').read_text())
    assert rows['poses'] == [0, .16, .56, 1]
    channels = [shade(root / f'wing{i}.f32') for i in range(4)]
    array = np.stack(channels, -1)
    assert array.shape == (rows['q'], 4)
    array.tofile(sys.argv[2])
