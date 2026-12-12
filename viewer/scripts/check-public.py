"""Fail a hosted build on machine identifiers, unapproved files or account data.
Print only the rule and a relative file name. Never echo the matched value.
"""
import getpass, json, pathlib, platform, re, subprocess, sys, gzip
from PIL import Image
root=pathlib.Path(sys.argv[1]).resolve()
notebook=root/'notebook'
assert (notebook/'index.html').is_file()
public_files=[p for p in root.rglob('*') if p.is_file()]
patterns={
    'local path':r'/(?:Users|home|private/var|var/folders|Volumes|tmp)/|file:///|[A-Za-z]:\\Users\\',
    'local address':r'\b(?:127\.\d+\.\d+\.\d+|localhost|0\.0\.0\.0|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)\b',
    'infrastructure':r'(?:ssh-ed25519|BEGIN [^ ]* ?PRIVATE KEY|api[_-]key=|RUNPOD_API|token=[^&\s]{12}|/workspace/sunwing|sunwing-visibility-\d)',
}
machine={x for x in (platform.node(),platform.node().split('.')[0],getpass.getuser()) if len(x)>4}
private_text={
    'machine details':r'(?i)\b(?:macbook|Mac Studio|iMac|macOS|Apple M\d|Intel Core|RTX |NVIDIA|RunPod|AMD Ryzen|system memory|free disk|workstation|laptop|computer name|gpu hours)\b',
    'network address':r'\b(?:\d{1,3}\.){3}\d{1,3}\b',
    'local time':r'\b(?:[A-Z][a-z]+/[A-Z][a-z]+|[A-Z]{2,3}[DS]T)\b|\d{4}-\d\d-\d\dT\d\d:',
    'billing':r'\$[0-9]+[.][0-9]|balanceAmount|pod_id',
}
issues=[]
def reject(p,rule):issues.append((str(p.relative_to(root)),rule))
media=0
for p in public_files:
    isNote=notebook in p.parents
    data=p.read_bytes()
    if p.name.startswith('rig-') and data[:2]==b'\x1f\x8b':data=gzip.decompress(data)
    if p.name.startswith('light-') and p.suffix=='.bin':
        code=p.name.split('-')[1]
        assert code in {'d4','d8','p8'}
        step=int(code[1])
        delta=gzip.decompress(data)
        if code[0]=='p':
            n=len(delta)//step
            delta=b''.join(map(bytes,zip(*(delta[i:i+n] for i in range(0,len(delta),n)))))
        raw=bytearray(delta)
        for i in range(step,len(raw)):raw[i]=(raw[i]+raw[i-step])&255
        data=bytes(raw)
    # Binary texture data can contain coincidental sequences of zeros
    # and periods. Inspect text and actual runs of printable text in binary.
    textfile=p.suffix.lower() in {'.html','.css','.js','.vtt','.svg','.txt','.json','.md'}
    if textfile:scan=data
    else:
        # Extract the machine-readable payloads before testing addresses.
        # Standalone binary identifiers are checked directly below.
        scan=b'\n'.join(re.findall(rb'[\x20-\x7e]{12,}',data))
    for name,pattern in patterns.items():
        if re.search(pattern.encode(),scan,re.I):reject(p,name)
    # A published GitHub owner can also be a local account name. Exclude
    # just the known canonical URL in links from this one check.
    identity=data
    if p in (root/'index.html',notebook/'index.html'):
        identity=re.sub(rb'href="https://github\.com/klausbrave/robin(?=[/"])',b'href="',data)
    for part in machine:
        if part.lower().encode() in identity.lower():reject(p,'local machine identifier')
    if p.suffix.lower()=='.mp4':
        meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries',
            'format_tags:stream_tags:stream=codec_name,duration','-of','json',p]))
        if any(t not in {'language','handler_name','vendor_id','major_brand','minor_version','compatible_brands'} for s in [*meta['streams'],meta['format']] for t in s.get('tags',{})):reject(p,'media tag')
        assert 'h264' in [s['codec_name'] for s in meta['streams']]
        media+=1
    if not isNote:continue
    if p.suffix.lower() in {'.webp','.png','.jpg','.jpeg'}:
        with Image.open(p) as im:
            if im.getexif() or any(k in im.info for k in ['exif','xmp','comment','photoshop','xml','date']):reject(p,'image metadata')
            im.verify()
        media+=1
    elif p.suffix.lower() in {'.html','.css','.js','.vtt','.svg','.txt','.json'}:
        for rule,pattern in private_text.items():
            if re.search(pattern,data.decode()):reject(p,rule)
    elif p.suffix.lower()=='.m4s':
        if not re.fullmatch(r'(?:flight|making)-[a-f0-9]{12}-\d+\.m4s',p.name):
            reject(p,'unexpected fragment name')
        i=0
        tags=[]
        while i<len(data):
            n=int.from_bytes(data[i:i+4],'big')
            assert 8<=n<=len(data)-i
            tags.append(data[i+4:i+8])
            i+=n
        if tags not in ([b'ftyp',b'moov'],[b'moof',b'mdat']):reject(p,'unexpected fragment type')
        if tags[0]==b'ftyp':
            stem=p.name.rsplit('-',1)[0]+'-'
            numbered=sorted(p.parent.glob(stem+'*.m4s'),key=lambda f:int(f.stem.rsplit('-',1)[1]))
            import hashlib
            payload=b''.join(piece.read_bytes() for piece in numbered)
            assert hashlib.sha256(payload).hexdigest()[:12]==stem.split('-')[1]
            meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries',
                'format_tags:stream_tags:stream=codec_name,duration','-of','json','-'],input=payload))
            assert [s['codec_name'] for s in meta['streams']]==['h264','aac']
            if any(t not in {'language','handler_name','vendor_id','major_brand','minor_version','compatible_brands'} for s in [*meta['streams'],meta['format']] for t in s.get('tags',{})):reject(p,'stream metadata')
        media+=1
    elif p.suffix.lower()!='.mp4':reject(p,'unexpected notebook file')
if issues:raise ValueError(issues)
print('Public privacy checks passed for',len(public_files),'release files, including',media,'media tag checks.')
