"""Fit the measured sky visibility of each animated groom to two RGBA8 attributes.

Run from viewer/ after the independent visibility solves. All error statistics
below include quantization and are evaluated in linear transmittance.
"""
from pathlib import Path
import gzip, os, hashlib, json, numpy as np

data=Path(os.environ.get('BED_DIR','../output/Sunwing-Lab/visibility'))
out=Path(os.environ.get('BED_OUT','src'))
out.mkdir(exist_ok=True,parents=True)
bed=json.loads((data/'bed.json').read_text())
poses=bed['poses']
n=bed['count']
def payload(path):
    if path.is_file():
        return path.read_bytes()
    with gzip.open(str(path)+'.gz','rb') as stream:
        return stream.read()

def load(path):
    a=np.frombuffer(payload(path),np.float32).reshape(n,4)
    assert np.all(np.isfinite(a)) and np.min(a)>=0 and np.max(a)<=1.001
    return a
def write(file, obj):
    file.write_text(json.dumps(obj,indent=2)+'\n')
def metrics(a):
    e=np.abs(a.ravel())
    return dict(mae=float(e.mean()),rms=float(np.sqrt((e*e).mean())),p95=float(np.quantile(e,.95)),
        p99=float(np.quantile(e,.99)),worst=float(np.max(e)))
def clean(a):
    return a.astype(np.float64).round(7).tolist()
def sha(p):
    return hashlib.sha256(payload(p)).hexdigest()

spp=int(os.environ.get('SPP',16384))
source=[data/f'vis-{j}.bin' for j in range(len(poses))]
stack=[load(p) if not p.is_file() else np.memmap(p,dtype=np.float32,mode='r',shape=(n,4)) for p in source]
report=dict(sites=n,input=bed['sha256'],facets=bed['facets'],poses=len(poses),samplesPerHeight=spp,
    rays=n*4*spp*len(poses),data=[sha(p) for p in source],layers=[],checks={})
for j in [3,7]:
    cpu=np.fromfile(data/f'cpu{j}.f32',np.float32)
    gpu=np.fromfile(data/f'gpu{j}.f32',np.float32)
    assert cpu.size==gpu.size==len(range(0,n,1999))*4
    report['checks'][f'pose{j}']=dict(samples=int(cpu.size),**metrics(cpu-gpu))
    print(j,report['checks'][f'pose{j}'])
    assert report['checks'][f'pose{j}']['mae']<.001
    for test in ['warm','repeat']:
        comp=data/f'{test}{j}.f32'
        if comp.exists() or Path(str(comp)+'.gz').exists():report['checks'][test+str(j)]=metrics(load(comp)-stack[j])
packed=np.zeros((n,8),np.uint8)
info={'byteLength':packed.size,'layers':[]}
for rec in bed['records']:
    region=slice(rec['start'],rec['start']+rec['count'])
    A=np.concatenate([s[region].T for s in stack])
    assert np.isfinite(A).all() and A.min()>=0 and A.max()<=1.001
    center=A.mean(axis=0)
    X=(A-center).astype(np.float64)
    # The leading left singular vectors provide a common basis across
    # all the postures and all four distances above the same follicle.
    eig,U=np.linalg.eigh(X@X.T)
    basis=U[:,-7:][:,::-1]
    codes=np.vstack([center,basis.T@X])
    lo=codes.min(axis=1)
    rng=np.maximum(1e-8,codes.max(axis=1)-lo)
    q=np.clip(np.rint((codes-lo[:,None])*255/rng[:,None]),0,255).astype('uint8')
    packed[region]=q.T
    transform=np.column_stack((np.ones(A.shape[0]),basis))
    intercept=transform@lo
    P=transform*rng[None,:]
    # Strided contraction matches the eight-term vertex shader and avoids
    # leaving exception flags from platform BLAS microkernels on ARM Macs.
    reconstructed=np.einsum('ij,jk->ik',P.astype('float32'),q.astype('float32')/255)
    reconstructed+=intercept.astype('float32')[:,None]
    assert np.isfinite(reconstructed).all()
    np.clip(reconstructed,.004,1,out=reconstructed)
    err=metrics(A-reconstructed)
    err['meanVisibility']=clean(A.reshape(len(poses),4,-1).mean((0,2)))
    err['varianceRetained']=float(eig[-7:].sum()/max(1.e-8,eig.sum()))
    report['layers'].append(dict(name=rec['name'],**err))
    print(rec['name'],round(err['varianceRetained'],4),{k:round(err[k],4) for k in ['mae','p95','p99','worst']})
    # The shortest orbital feathers have no native lift. Their main moving
    # occluder is the overlying crown. Use its actual posed height.
    driver=next(r for r in bed['records'] if 'crown' in r['name']) if rec['name'].startswith('Orbital') else rec
    samples=[]
    for j,p in enumerate(poses):
        g=slice(4*j,4*j+4)
        weights=p['weights'][driver['group']]
        samples.append(dict(shape=clean(np.asarray(weights)),
            a=clean(P[g,:4].T.ravel()),b=clean(P[g,4:].T.ravel()),c=clean(intercept[g])))
    info['layers'].append(dict(name=rec['name'],driver=driver['name'],offset=rec['start']*8,count=rec['count'],poses=samples))
file=out/'plumage-visibility.bin'
file.write_bytes(packed.tobytes())
report['packedSHA256']=sha(file)
report['errors']='Training poses only, after PCA and RGBA8 quantization. Interpolated poses require separate tests.'
(out/'plumage-visibility.json').write_text(json.dumps(info,separators=(',',':'))+'\n')
write(out.parent/'quality/sunwing-lab/visibility-verification.json' if out.name=='src' else out/'verification.json',report)
