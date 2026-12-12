# Build and render Robin

[Return to Robin](../README.md) · [Review protocol](quality.md) · [Credits](../CREDITS.md)

The browser consumes a complete rig and precomputed lighting. Blender and CUDA are optional for exploring and editing the viewer. The main model is a regular 91,228,464-byte Git blob. A shallow checkout still includes that file. Allow room for the checkout, dependencies, caches and another copy of the assets during a build.

## Open the bird

Run from the repository root with Node.js 22.13+ or Node 24 LTS and npm.

```sh
npm ci
npm run dev
```

[Field Perch](http://127.0.0.1:5179/) and its [notebook](http://127.0.0.1:5179/notebook/) share one local server. For a static bundle run `npm run build`, then `npm run preview`. Serve the resulting `viewer/dist/` over HTTP or HTTPS. The preview listens at [port 5180](http://127.0.0.1:5180/). Vite reports a large Three.js chunk in this simple build.

For the progressive edition, install FFmpeg with ffprobe, the WebP tools (cwebp and dwebp), Python 3 and Pillow. The following Unix shell examples assume those executables are on PATH.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install Pillow
npm run build:site
npm run preview
```

This also writes `viewer/dist/`. It packs the smaller model into five parts, checks decoded attributes against the source, compresses lighting tables, prepares seekable films and scans the release for identifying information. Every deployment needs the **complete** output tree. Keep it separate from the source tree. For a notebook-only edit, run `npm run notebook` to rebuild `viewer/public/notebook/` from [the edition](../viewer/publish/edition.mjs), the curated journal, measurements and finished media. Edit the templates rather than generated HTML.

## Check a change

```sh
npm test
python3 tools/replay_wing.py
npm run build
npm run check:browser
npm run check:notebook
REDUCED=1 npm run check:browser
npx playwright install webkit
MOBILE=1 WEBKIT=1 npm run check:browser
```

Browser tests and film capture use an installed Google Chrome with WebGL 2. Playwright can install Chrome with `npx playwright install chrome` if you do not have one. The phone profile changes the viewport and input model. Test a physical phone separately before claiming device performance. Screenshots and observations go under `output/`. To inspect an existing preview use `TARGET=http://127.0.0.1:5180/ npm run check:browser`. The diagnostic query `?inspect=1` enables the viewer’s inspection interface.

[Browser checks](../viewer/scripts/browser-check.mjs) exercise the live camera, rendered pixels, surface details, animation, landing, courtship and notebook. [Notebook checks](../viewer/publish/check.mjs) cover both layouts, sliders, magnification, film timings and captions. The [rubric](quality.md) explains what still needs a person looking at the bird.

## Rebuild the Blender scene

The Python builders use Blender’s bundled Python. We tested Blender 5.3.0. Run from the repository root in a clean checkout. The scripts write scene files in the root and measurements under `renders/`. Pass a full path to the Blender executable if it is not on PATH.

```sh
blender --background --factory-startup --python-exit-code 1 -P source/build.py
blender -b 'European Robin.blend' --python-exit-code 1 -P source/validate.py
mkdir -p output/rebuilt
ROBIN_VIEWER_EXPORT=1 ROBIN_GLB_OUTPUT="$PWD/output/raw.glb" \
  blender -b 'European Robin.blend' --python-exit-code 1 -P source/build_robin_detail.py
npm run optimize-assets -- "$PWD/output/raw.glb" "$PWD/output/rebuilt"
npm run verify:rig
```

The second output path keeps the shipped files safe. [Optimisation](../viewer/scripts/optimize-assets.mjs) requires cwebp, adds flight detail, converts image maps, and packs meshes. The source rig measured 221.19 mm at full extension, with no unweighted vertices. Portable export preserves the rest orientation used by the browser’s [breast feather adjustment](../viewer/src/breast-midline.js).

[The comparator](../tools/verify-rig.mjs) first checks the binary digest, then the manifest, textures and all decoded accessors if needed. The reference SHA-256 is `497a4b28b9d5b2f3f323d817e9f7b224d074f1019304d6aeae4085ee01208655`. A clean rebuild matched the manifest and 31 embedded textures. Of 2,701 accessors, two tangent components differed by at most 3/32767. The script permits up to four quantisation steps on signed 16-bit tangent XYZ only, with no tolerance on handedness, positions or other data. This is a reconstruction check. Inspect intentional geometry changes separately. Existing visibility tables and shoulder data depend on the original topology and order.

For the additional native feather study, build in this order.

```sh
blender -b 'European Robin.blend' --python-exit-code 1 -P source/feather_study.py
blender -b 'European Robin - Feather Detail.blend' --python-exit-code 1 -P source/build_robin_detail.py
```

## Behind the light

The [visibility](../viewer/scripts/feather-visibility.cu), [solar](../viewer/scripts/solar-transport.cu) and [woodland](../viewer/scripts/woodland-transport.cu) kernels are offline research tools. The viewer includes their packed results. There is no remote job or cloud bill when starting it. A changed topology requires its own calibration. The scripts expose the methods, but the full offline experiments, intermediate buffers and worker provisioning are outside the checkout.

## Make a shot

Try three frames before doing a full exposure pass. With Chrome installed, `npm run check:film` renders the eye, bank and landing. The first frame is deliberately a close-up so a missing shadow texture in the corneal probe is caught. Pick alternative times in seconds below.

```sh
STILLS=1.75,6.35,16.72,26.3 WIDTH=1280 npm run render
```

Find JPEGs in `output/Sunwing/proof/` and motion observations beside them. [Shot timing](../viewer/scripts/sunwing-cues.json), [camera and shutter](../viewer/scripts/sunwing.js), [lens](../viewer/scripts/sunwing-lens.js) and [mix](../viewer/scripts/sunwing-audio.py) share a timeline. Render cost scales with resolution, aperture and time samples. The notebook contains the finished films, so you can compare the shot without rebuilding them. The proof settings and original production render budget differ.

Recreate the 48 kHz sound mix on its own with the saved 900 animation samples.

```sh
python3 -m pip install numpy scipy
mkdir -p output/mix
cp viewer/publish/flight-motion.json output/mix/flight.json
FILM_DIR="$PWD/output/mix" python3 viewer/scripts/sunwing-audio.py
```

The tested mix reproduced the original WAV exactly (SHA-256 `4153546fe10e90cc16b0253c86cc0e3ffa08244a146c8353ba0ffaa81280ca80`). The voices are [field recordings](../CREDITS.md). The flaps come from the weight, phase and glide of the animated strokes.

For a new full-length master use an empty output directory, the Python packages above, Chrome and FFmpeg with libx264 and AAC. The complete 60 fps run supplies its own motion samples to the mixer.

```sh
FPS=60 WIDTH=1920 NAME=master npm run render
bash viewer/scripts/sunwing-finish.sh
```

The second command writes 60 fps and 30 fps H.264/AAC prints to `output/Sunwing/`. The 30 fps version selects alternate frames so the wing positions stay distinct. The separately edited making-of documentary and earlier comparison footage are included as finished media.
