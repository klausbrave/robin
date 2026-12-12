#!/usr/bin/env bash
# Two-pass web versions for Field Perch and its production notebook.
# Run in the folder built by cluster-join.py and sunwing-finish.sh.
set -euo pipefail
cd "${FILM_DIR:-.}"
case "${1:-}" in
  app)
    source=master.mp4
    fps=60; rate=6330k; peak=13M; buf=19M; level=4.2; gop=90; limit=26214400
    filter="scale=1920:1080:flags=lanczos+accurate_rnd:in_color_matrix=bt709:out_color_matrix=bt709";;
  public)
    source=source-1080.mp4
    fps=30; rate=4870k; peak=9M; buf=12M; level=4.1; gop=60; limit=20000000
    filter=null;;
  *) echo "Choose app or public" >&2; exit 1;;
esac
test -s "$source" && test -s audio.wav || { echo "Missing source" >&2; exit 1; }
work=$(mktemp -d "./.web-$1-XXXXXX")
trap 'rm -rf "$work"' EXIT
output=sunwing-$1.mp4
decode=(-v error -nostdin -y -threads 6 -i "$source")
video=(-map 0:v:0 -vf "$filter" -c:v libx264 -preset slow -threads 12 -b:v "$rate"
       -maxrate "$peak" -bufsize "$buf" -profile:v high -level:v "$level" -pix_fmt yuv420p
       -g "$gop" -colorspace bt709 -color_trc bt709 -color_primaries bt709 -passlogfile "$work/pass")
ffmpeg "${decode[@]}" "${video[@]}" -pass 1 -an -f null -
ffmpeg "${decode[@]}" -i audio.wav "${video[@]}" -pass 2 -map 1:a:0 -c:a aac -b:a 192k -ar 48000 \
  -movflags +faststart -map_metadata -1 -map_chapters -1 "$work/$output"
ffmpeg -v error -nostdin -xerror -threads 6 -i "$work/$output" -f null -
python3 - "$work/$output" "$fps" "$limit" <<'PY'
import json, subprocess, sys, os
from fractions import Fraction
path, fps, limit = sys.argv[1:]
v,a = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',path]))['streams']
size = os.stat(path).st_size
assert size < int(limit), size
assert (v['width'],v['height'],v['pix_fmt']) == (1920,1080,'yuv420p')
assert v['color_space'] == 'bt709'
assert Fraction(v['avg_frame_rate']) == int(fps)
assert int(v['nb_frames']) == 30 * int(fps)
assert a['codec_name']=='aac' and a['sample_rate']=='48000' and a['channels']==2
assert all(abs(float(x['duration'])-30) < .03 for x in (v,a))
print(size,'bytes',fps,'frames/s',v['nb_frames'],'frames',a['duration'],'s')
PY
mv "$work/$output" "$output"
sha256sum "$output"
