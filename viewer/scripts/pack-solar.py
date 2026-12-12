"""Pack two independent CUDA estimates into a linear-filtered RGBA16F volume.

Build with scripts/solar-transport.cu. Pass directory containing a.bin, b.bin
(seeds 101 & 15733, 2048 groups each). Optional first.bin, second.bin
(42 & 761, 256 groups), pilote.bin (42, 8 groups) and cpu-{bin}.bin
(42, 256 groups) compare variance and individual solver implementations.
"""
from pathlib import Path
import argparse, hashlib, json
import numpy as np

M, D, A = 14, 36, 20
shape = (M, M, D, A, 4)

def read(folder, name):
    result = np.fromfile(folder / (name + '.bin'), '<f4').reshape(shape).astype(np.float64)
    assert np.isfinite(result).all() and result.min() >= 0 and result.max() < 1.01
    assert np.allclose(result[:, :, 0], [0, 0, 0, 1])
    assert (result[..., 0] >= result[..., 1]).all() and (result[..., 1] >= result[..., 2]).all()
    return result

def compare(a, b):
    diff = abs(a - b)
    return dict(rms=np.sqrt((diff**2).mean()).item(), p95=np.quantile(diff, .95).item(),
                max=diff.max().item())

def pack(folder, out):
    a, b = read(folder, 'a'), read(folder, 'b')
    data = dict(layout='outgoing cosine, incident cosine, optical thickness, relative azimuth, RGBA',
                shape=shape, pathsPerCell=2*2048*256*8, paths=2*2048*256*8*A*D*M*M,
                independent=compare(a, b))
    if (folder / 'first.bin').exists():
        control = read(folder, 'first')
        data['control'] = compare(control, read(folder, 'second'))
        data['pilot'] = compare(control, read(folder, 'pilote'))
        cpu = {}
        for f in sorted(folder.glob('cpu-*.bin')):
            idx = int(f.stem.split('-')[1])
            cpu[idx] = abs(control.reshape(-1, 4)[idx] - np.fromfile(f, '<f4')).max().item()
        data['cpuDifferences'] = cpu
        assert data['independent']['rms'] < data['control']['rms'] < data['pilot']['rms']
    m = (a + b) / 2
    # No dependence on azimuth at the pole or on view for ballistic energy.
    m[:, -1] = m[:, -1].mean(axis=2, keepdims=True)
    m[-1] = m[-1].mean(axis=2, keepdims=True)
    m[..., 3] = m[..., 3].mean(axis=(0, 3), keepdims=True)
    # Divide out incident cosine to test reciprocity. Weight the two
    # estimates by exit cosine since grazing next-event estimates are noisy.
    ci = np.linspace(.045, 1, M)[None, :, None, None, None]
    co = np.linspace(.045, 1, M)[:, None, None, None, None]
    f = m[..., :3] / ci
    reverse = f.swapaxes(0, 1)
    data['reciprocalRms'] = np.sqrt(((f-reverse)**2).mean()).item()
    m[..., :3] = (co*f + ci*reverse) * ci/(co+ci)
    assert np.max(np.diff(m[..., 3], axis=2)) <= 1e-6
    # Integrate the scattered radiance over the outgoing hemisphere,
    # comparing total forward flux + direct flux to incident irradiance.
    # Approximate 0..0.045 with the lowest bin, using zero projected area
    # at grazing incidence. Ordinary trapezoidal quadrature in mu and phi.
    average = (m[..., :3][:, :, :, :-1] + m[..., :3][:, :, :, 1:]).mean(axis=3)/2
    x = co.ravel()
    area = average * x[:, None, None, None]
    scatter = ((area[1:] + area[:-1])*np.diff(x)[:, None, None, None]).sum(axis=0)
    scatter += area[0]*x[0]
    flux = scatter/ci.reshape(-1, 1, 1) + m[0, :, :, 0, 3, None]
    data['maxForwardFluxOutsideVacuum'] = flux[:, 1:].max().item()
    assert flux.max() <= 1.01
    encoded = m.astype('<f2').tobytes()
    data['sha256'] = hashlib.sha256(encoded).hexdigest()
    data['bytes'] = len(encoded)
    out.write_bytes(encoded)
    return data

if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('folder', type=Path)
    cli.add_argument('output', type=Path)
    args = cli.parse_args()
    print(json.dumps(pack(args.folder, args.output), indent=2))
