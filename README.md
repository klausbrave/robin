# Robin

**Built with Three.js, Python, and Blender.** Fly an interactive European robin, pause a wingbeat, follow a single feather or watch a pair exchange food on a willow branch.

[Explore the bird](https://field-perch.klausbiz.chatgpt.site/) · [Watch *Sunwing* · 30 s](https://field-perch.klausbiz.chatgpt.site/notebook/#flight) · [Behind the scenes · 40 s](https://field-perch.klausbiz.chatgpt.site/notebook/#making) · [How we judged quality](https://field-perch.klausbiz.chatgpt.site/notebook/#quality)

[![Sunlight passing through the flight feathers of the banking 3D robin](viewer/publish/media/flight.webp)](https://field-perch.klausbiz.chatgpt.site/notebook/#flight)

*Follow the shadow across the raised wing. A thin edge lets the sun through. Near the wrist, several feathers stand between the camera and the same light.*

## Try it

[![Reflected canopy on the cornea](viewer/publish/media/glint-right-sm.webp)](https://field-perch.klausbiz.chatgpt.site/?view=eye) | [![Barbs on the breast and belly](viewer/publish/media/plumage-right-sm.webp)](https://field-perch.klausbiz.chatgpt.site/?view=feathers) | [![Toes holding the willow](viewer/publish/media/grip-right-sm.webp)](https://field-perch.klausbiz.chatgpt.site/?view=foot)
:--:|:--:|:--:
[Orbit the eye](https://field-perch.klausbiz.chatgpt.site/?view=eye) | [Ruffle the breast](https://field-perch.klausbiz.chatgpt.site/?view=feathers) | [Inspect the grip](https://field-perch.klausbiz.chatgpt.site/?view=foot)

Drag to orbit and scroll or pinch to zoom. In [Flight](https://field-perch.klausbiz.chatgpt.site/?view=flight), pause during the turn. **Step** advances the underlying motion by 1/120 of a second. For a stationary study, [move the wing through the sunlight](https://field-perch.klausbiz.chatgpt.site/?view=backlight). In [Courtship](https://field-perch.klausbiz.chatgpt.site/?view=courtship&t=17), scrub across the offer and watch which bill holds the caterpillar.

### Run it locally

Use Node.js 22.13+ or 24 LTS, npm and a WebGL 2 browser. The rig, textures, lighting data, calls and notebook films are in the checkout. No Blender installation, cloud account or API keys are needed to explore it.

```sh
git clone --depth 1 https://github.com/klausbrave/robin.git
cd robin
npm ci
npm run dev
```

Open [the local viewer](http://127.0.0.1:5179/) or [the local notebook](http://127.0.0.1:5179/notebook/#quality). The model alone is about 91 MB, so give the first load time. The hosted viewer uses a smaller progressive download.

```sh
npm test
npm run build
npm run preview
```

Preview the static build at [port 5180](http://127.0.0.1:5180/). See the [build guide](docs/build.md) for the progressive web edition, Blender export, film camera and browser checks.

## How do you hill climb when quality is subjective?

The first time we looked at the backlit wing, it looked like a comb. Our guess was that the shafts were too thick. It was a reasonable guess. It was also wrong.

| Original | Shafts hidden | Vanes hidden |
| --- | --- | --- |
| ![Frame 981 showing dark bars across the sun](viewer/publish/media/methods-base.webp) | ![Removing the shafts leaves the bars almost unchanged](viewer/publish/media/methods-shafts.webp) | ![Removing the broad vanes leaves only hairline shafts](viewer/publish/media/methods-webs.webp) |
| Early render at 16.35 s | 365 pixels changed · **0.46%** | 16,676 pixels changed · **21.10%** |

We froze the pose, camera and light. In each image we counted the pixels in the same 356 × 222 window whose greyscale value moved by more than 12 steps out of 255. The bars came from the **vanes**, the broad webs seen almost edge-on. Thinning the shafts would have missed the cause.

That count told us **what changed**. We still had to decide **what looked right**. We built a smaller scene with two feathers. Moving one feather had to move its shadow across the other. Moving only the camera had to leave that shadow in place. How much warmth to keep at the edges remained an artistic choice.

[Pick a wing before seeing our decision](https://field-perch.klausbiz.chatgpt.site/notebook/#quality) · [Recount the pixels in your browser](https://field-perch.klausbiz.chatgpt.site/notebook/#methods-experiment) · [Run the same test in Python](tools/replay_wing.py)

### Where the target came from

| Evidence | What it helped us decide | Where we drew the line |
| --- | --- | --- |
| Field photographs and real recordings | [C-M’s profile](https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_profile.jpg) showed the cheek grain. We tracked the distance between bill tips in 96 frames of [Gail Hampshire’s singing robin](https://commons.wikimedia.org/wiki/File:Robin_Singing_video.webm). | One filmed performance gives us timing for that song. It cannot reveal the shape of the syrinx. |
| Specimens and experiments | [Featherbase specimen 1613](https://www.featherbase.info/en/specimen/1613) gave us primary lengths. [Hedenström, Rosén & Spedding](https://doi.org/10.1098/rsif.2005.0091) measured steady flight. | Figure 6 follows one bird. We authored the launch, turn, landing and camera speed. |
| ImageGen and video on fal.ai | Generated studies pushed us to resolve a reflected tree, a pad shadow and the glow through a wing. The six-shot storyboard tested whether a food offering could carry the story. | A convincing generated crossing also had low trailing legs and cropped wingtips. We used field references to judge posture. [Watch both experiments](https://field-perch.klausbiz.chatgpt.site/notebook/#methods-film). |
| The running model | We could orbit, interrupt a movement, swap one renderer setting and check a landing from below. | A flattering camera angle can conceal a sliding foot. A high mesh count can hide a flat-looking breast. |

Art direction and AI-assisted critiques helped choose the next problem. The loop was hands-on. Save the worst view, state what should happen, change one thing, inspect the same frame and motion, then try to break the fix in another pose. Keep a comparison and revisit the weakest remaining detail. The [studio journal](https://field-perch.klausbiz.chatgpt.site/notebook/#journal) records the reversals as well as the wins.

### The score that went down

![An early model with a smooth orange breast](viewer/publish/media/methods-chest.webp) | ![Later 3D portrait with visible feather groups](viewer/publish/media/portrait-right-sm.webp)
:--:|:--:
Early viewer | Later portrait, a different shot

We used separate scorecards for the **usefulness of generated references** and the **working bird**. For the viewer, each of eleven criteria earns `weight × mark / 5`. We chose weights for what a visitor can inspect and control. They reflect our priorities. A missing test stays pending.

An early review gave plumage 4/5. A close look showed that the strands we could count in the geometry disappeared into a continuous orange patch. We tightened the visible-detail test and lowered the mark to 3/5. With an eight-point weight, **82.4 became 80.8**. That is a correction to an older review. The current release has no certified realism score.

The acceptance rule requires evidence in all eleven areas, six mandatory checks and two reviews of the same build above 90, within two points. Read the [full rubric, examples and verification protocol](docs/quality.md) or [change the historical mark yourself](https://field-perch.klausbiz.chatgpt.site/notebook/#methods-rubric).

## Building a bird that holds up in motion

[![Two renders of the robin folding its wing. The early tip vanishes on the left and stays attached on the right.](docs/images/fold.webp)](https://field-perch.klausbiz.chatgpt.site/notebook/#fold)

*Watch the dark tips against the flank at one-sixth speed. On the left, one set of feathers disappears before its replacement arrives. On the right, the same fan travels all the way through the fold.*

Three.js bends individual feathers, lights the wing from behind and keeps the camera, calls and movement in sync. Python scripts build the jointed bird in Blender and export a [skinned GLB](viewer/public/assets/robin.glb) with seven animation clips, a 137-joint skin, textures and shape changes. The browser and *Sunwing* share the rig. The film spends extra samples on focus, exposure and motion.

- **Wing.** The sixth primary measures 64.5 mm on the reference specimen, the outermost just 25 mm. [Flight vanes](viewer/src/flight-vanes.js) and [wing flex](viewer/src/wing-flex.js) preserve the fan as the wrist folds. The rig’s nominal 14.65 Hz beat sits inside the measured 14.1–15.5 Hz range. The film slows it down during the bank.
- **Breast.** A raised barb once crossed fourteen stripes in the painted grain. Now [one nine-point curve](viewer/src/barb-chart.js) guides geometry and shading. A later diagnostic view used 53,389 curved barbs. [Follow a single ridge](https://field-perch.klausbiz.chatgpt.site/notebook/#research).
- **Light.** [Layered transmission](viewer/src/sunwing-light.js) handles overlapping feathers. [Sky visibility](viewer/src/sky-visibility.js) changes as the coat lifts. On six poses held apart from the 18 used to build the approximation, mean error against a lighting simulation fell from 6.61 to 2.74 percentage points.
- **Eye and voice.** The [cornea](viewer/src/eye-optics.js) reflects the surrounding wood. The [recorded track](viewer/src/recorded-track.js) separates bill opening from estimated throat motion. The [eleven recordings](viewer/public/assets/repertoire/manifest.json) carry individual authors, edits and licences.
- **Feet.** Three toes reach forward and one wraps behind. An early rear claw entered the wood by about 0.65 mm. We sampled contact transitions at 960 Hz to catch failures between displayed frames. [Eighty-eight shadow samples](viewer/src/foot-shadow.js) follow the toes.

## Research behind the implementation

| Question | Start with |
| --- | --- |
| How does a feather grow and bend? | [Streit & Heidrich’s parametric feather model](https://vccimaging.org/Publications/Streit2002BPF/Streit2002BPF.pdf), [de la Hera et al. on robin primary stiffness](https://doi.org/10.1111/jeb.13630) and [Jouve et al. on directional elasticity](https://doi.org/10.1145/3641519.3657503) |
| How do the edges catch light? | [Padrón-Griffe et al. on feather appearance](https://doi.org/10.1111/cgf.15235) and [Lokovic & Veach on deep shadow maps](https://graphics.stanford.edu/papers/deepshadows/) |
| What anchors the anatomy? | [The DK03 skull scan](https://doi.org/10.48370/OFD/NZ9SXX), [Jovani et al. on the breast and grey fringe](https://frodriguezsanchez.net/pdf/Jovanietal_Ibis_2012.pdf) and [Backus et al. on avian grasping](https://doi.org/10.1098/rsos.140350) |

The [research guide](docs/research.md) traces the papers, photographic references, dissertations and graphics projects into the code. The [interactive field notes](https://field-perch.klausbiz.chatgpt.site/notebook/#research-sources) include diagrams, song playback and further reading.

## Inside the repository

| Path | What to look for |
| --- | --- |
| [viewer/src/](viewer/src/) | Three.js scene, shaders, motion, live studies, interaction and staged loading |
| [source/](source/) and [assets/](assets/) | Python builders for Blender, fitted reference data, appearance maps and recordings |
| [viewer/scripts/](viewer/scripts/) | Tests, asset packing, lighting tools, the film camera and sound mix |
| [viewer/publish/](viewer/publish/) | Notebook templates, public journal, captions, comparison images and films |
| [docs/](docs/) | [Build and render](docs/build.md) · [Quality](docs/quality.md) · [Research](docs/research.md) |

## Contribute and reuse

A useful report can be as small as a timestamp and a screenshot of a toe sliding on the bark. [How to contribute](CONTRIBUTING.md) explains how to record the view and check a change.

Original code is under [MIT](LICENSE). The model, textures, recordings and films have separate terms. See [credits and asset licences](CREDITS.md) before redistributing them. The bird uses procedural geometry, photographic feather detail, synthetic colour references and recorded sound. The moving bird in *Sunwing* is rendered from the rig.

Built by [Klaus Bravenboer](https://klaus.co.nz) from [Hack Humanity](https://hackhumanity.com).
