#!/bin/bash
# From a complete 60 Hz pass, make a sound master and a web upload.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
export FILM_DIR="$(cd "${FILM_DIR:-$root/output/Sunwing}" && pwd)"
cd "$root"
export CUE_SHEET="$root/viewer/scripts/sunwing-cues.json"
python3 viewer/scripts/sunwing-audio.py
cd "$FILM_DIR"
common=(-i audio.wav -map 0:v:0 -map 1:a:0
        -c:a aac -b:a 256k -ar 48000 -movflags +faststart
        -metadata title="Sunwing" -metadata comment="European robin · rendered from the Field Perch 3D rig. Recorded song, original animation and Foley.")
ffmpeg -v error -y -i master.mp4 "${common[@]}" -c:v copy 'Sunwing - 60fps.mp4'
# Preserve individual frames without averaging two different wing positions.
input=(-i master.mp4)
scale=(-vf "select='not(mod(n,2))',setpts=N/(30*TB),scale=1920:1080:flags=lanczos+accurate_rnd:in_color_matrix=bt709:out_color_matrix=bt709")
if [[ ${HD_NEGATIVE:-0} == 1 ]]; then
  input=(-i source-1080.mp4)
  scale=()
fi
ffmpeg -v error -y "${input[@]}" "${common[@]}" "${scale[@]}" -r 30 -threads 12 -c:v libx264 -preset medium -crf 14 \
  -profile:v high -level:v 4.1 -pix_fmt yuv420p -maxrate 21M -bufsize 7M \
  -g 60 -colorspace bt709 -color_primaries bt709 -color_trc bt709 'Sunwing - X.mp4'
for video in 'Sunwing - X.mp4' 'Sunwing - 60fps.mp4'; do
  ffmpeg -v error -xerror -i "$video" -f null -
  ffprobe -v error -show_entries stream=codec_name,width,height,avg_frame_rate,pix_fmt,sample_rate,channels,duration,nb_frames,bit_rate:format=duration,size -of json "$video" > "${video%.mp4}.json"
done
python3 - <<'PY'
import json, os
from fractions import Fraction
from pathlib import Path
seconds=json.loads(Path(os.environ['CUE_SHEET']).read_text())['duration']
for name,fps in [('Sunwing - X',30),('Sunwing - 60fps',60)]:
    details=json.loads(Path(name+'.json').read_text())
    video,audio=details['streams']
    assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p'
    assert (video['width'],video['height']) in ([(1920,1080),(3840,2160)] if fps==60 else [(1920,1080)])
    assert Fraction(video['avg_frame_rate'])==fps
    assert int(video['nb_frames'])==round(seconds*fps)
    assert audio['codec_name']=='aac' and int(audio['sample_rate'])==48000 and audio['channels']==2
    assert all(abs(float(s['duration'])-seconds)<.03 for s in [video,audio])
    if fps==30:
        assert int(video['bit_rate'])+int(audio['bit_rate'])<25e6
        assert int(details['format']['size'])<512e6
    print(name, details['format'])
PY
