# How we judged quality

[Try the blind comparison](https://field-perch.klausbiz.chatgpt.site/notebook/#quality) · [Check our arithmetic](https://field-perch.klausbiz.chatgpt.site/notebook/#methods-rubric) · [Research and acknowledgements](research.md) · [Build the viewer](build.md)

The question that kept coming up was whether the bird would still look alive when somebody else held the camera. We started with taste. Then we had to say exactly what had bothered us, what a real bird might do and which observation could change our minds.

## Follow one decision

![The earlier backlit wing with regular dark lines](../viewer/publish/media/methods-base.webp)

1. **Choose a failure.** In an early shot, the sunlit fan looked like a comb. We suspected the thick central shafts. Store the frame before opening the editor.
2. **Control the view.** Hold the bird, pose, camera, exposure, light and crop fixed at frame 981, 16.35 seconds into the earlier cut. Hide one kind of geometry at a time. A different camera could hide the defect.
3. **Measure one consequence.** In each 864 × 540 image convert RGB to 8-bit greyscale and crop from (56, 62) up to, but excluding, (412, 284). Count absolute differences above 12. The denominator is 79,032 pixels. Removing shafts changes 365 (0.46%). Removing the broad vanes changes 16,676 (21.10%).
4. **Revise the explanation.** The dark stripes survived without shafts. We studied how nearly edge-on webs overlap. A two-feather test asked if moving one feather moved its shadow on the other. Moving only the camera should leave that shadow attached to the same place on the feather.
5. **Check what else broke.** Hold a single frame, play through the bank, inspect the opposite wing, pause at a reversal, try the fold and land. A better-looking edge can cost continuity. Keep the worst view alongside the chosen one.

```sh
python3 -m pip install Pillow
python3 tools/replay_wing.py
python3 tools/replay_wing.py --threshold 20
```

The [counter](../tools/replay_wing.py) remeasures the saved interventions. It does not regenerate the historical renderer. A difference count locates a cause in an image. It cannot choose the more convincing sunrise. We used the same distinction for the eye, belly, toe contact and bill timing.

## Why the mark fell

An early viewer review had evidence for 74 points of the scale. It earned **42.4 of those 74**, with 26 pending. Rescaling that fraction to 100 would let an untested feature improve the apparent result.

A later historical review awarded **82.4**. Looking directly at the underside in the live viewer revealed a smooth breast that a separate detail study had made easy to miss. We reduced B2 from 4 to 3. Its eight-point weight cost 8 × (4 − 3) / 5 = 1.6 points. The amended result was **80.8**. The ratings in order were 4, 3, 4, 4, 5, 4, 3, 5, 4, 4, 4.

These were internal judgements. We set the weights to express our design priorities. We used generated stills and film tests to set visual ambitions and search for faults, field sources to check anatomy and timing, and the running asset to test the result. We have no independent panel score for this release. A passing test suite cannot assign one.

## Using the original scorecards

The following is the review protocol we set for the project. Some targets are deliberately more demanding than the checks automated in the [browser exercise](../viewer/scripts/browser-check.mjs). Each new review starts from fresh observations. A screenshot of a disabled control or a link to another study cannot prove that the user can operate the live scene.

## Decision rule

**Scorecard A measures the usefulness of the generated visual references. Scorecard B measures the delivered robin and its running viewer.** Each is out of 100. A still earns points for appearance, composition and reference quality. Movement, working controls, sound and accessibility earn points from the product.

A verified **above 90** means a raw B score greater than 90.0, all hard gates passed, all applicable criteria evidenced, and a second run on the same candidate within 2 points. Aim for **92 or higher** to leave room for differences between reviewers. A pending or failed hard gate blocks acceptance at every arithmetic total. Report partial subtotals against the weight actually assessed. Keep the original 100-point scale.

| Evidence status | Meaning | Scoring |
| --- | --- | --- |
| Verified | Reproducible observation on the exact candidate | Eligible for points |
| Partial | A specified subset was observed | Use the highest anchor supported by the subset |
| Pending | Missing, stale or from a different candidate | Hold the item and its weight outside the evidenced subtotal |
| Failed | Current evidence demonstrates a failure | Apply the anchor and record the gate outcome |
| Different artifact role | The reference image, native rig, browser state and film have different jobs | Score the reference package against A and the delivered experience against B |

Multiply each weight by its rating divided by 5. Use a whole 0–5 rating per reviewer and report one decimal place. **5** requires the row's stated conditions. **4** allows a minor defect. **3** identifies a material correction visible in ordinary inspection. **2** requires multiple corrections or the absence of a major part. **1** identifies isolated usable evidence. **0** means directly observed absence, unusability or contradiction. Hold missing evidence as pending.

## Reference layers

| Layer | Governs | Evidence |
| --- | --- | --- |
| Living species | Adult European robin identity, seasonal variation and external anatomy | Adult orange face and breast, grey sides, pale belly, olive-brown upperparts, short thin dark bill and dark eye. Juvenile plumage differs. [Cornell](https://www.allaboutbirds.org/guide/European_Robin/id) · [Natural History Museum](https://www.nhm.ac.uk/discover/robin-erithacus-rubecula.html) · [Blasco-Zumeta and Heinze](https://www.blascozumeta.com/specie_files/10990_ENG_Erithacus_rubecula_aranzadi.pdf) |
| Specimen and experimental data | Feather planform, scale and measured flight quantities | Original project peak span of 221.19 mm lies between the 220 and 226 mm spans of the two measured birds. Featherbase measures P6 as 64.5 mm in specimen 1613. Compare like quantities and disclose the small species sample. [Wind-tunnel paper](https://doi.org/10.1098/rsif.2005.0091) · [Featherbase specimen 1613](https://www.featherbase.info/en/specimen/1613) |
| Comparative biomechanics | Qualitative coupling, deflection and feather response | Use experimental work on general birds or other passerines where identified. Distinguish geometry, visible motion, inferred motion and forces. [Primary deflection](https://pubmed.ncbi.nlm.nih.gov/32470956/) · [Feather coupling](https://pubmed.ncbi.nlm.nih.gov/31949079/) · [Barbule release](https://doi.org/10.1073/pnas.1808293115) |
| Field Perch ImageGen still | Composition, material treatment, control grouping and perceived photographic quality | Compare to the supplied synthetic target in a like-for-like visual frame. Use living species references to corroborate anatomy. |
| Generated turnarounds | Art direction and geometry registration | Use front, side and dorsal to compare silhouette, landmarks and tract continuity. Establish cross-view identity from evidence. |
| Running viewer and native asset | Actual movement, audio, controls, close-up detail and performance | Inspect the real runtime asset. Link the render and its rig. Native studies count toward microscopic geometry where they are discoverable and explicitly labeled as magnified or illustrative. |

Use matching projection and documented mirror transforms where possible. Photograph-derived dimensions without camera calibration are normalized appearance diagnostics. Establish morphology in neutral matched 3D views or against specimens. For image color, document exposure, white balance and display pipeline before making quantitative cross-image claims. Pixel color comparisons under different lighting describe the renders.

## A. Generated reference fidelity and usefulness

### Hard gates

1. **A-G1 provenance.** Preserve the original images, roles, prompts, input references, dimensions, image-generation model when exposed, and a record of crops or adjustments. Document whether the images were generated together or individually.
2. **A-G2 species.** Check the primary bird against an adult European robin field reference. Wrong species or age, extra limbs, duplicate visible iris structures, fused bill elements or high-confidence anatomical contradictions fail the gate.
3. **A-G3 coverage.** Across the reference package, resolve bill, head, tail, feet and full wingspan. Document neutral views and intentional crop boundaries. Allow a detail crop when the uncropped plate supplies its missing landmarks.
4. **A-G4 claims.** Label the interface target as synthetic. Each depicted control has a product requirement. Placeholder timings stay provisional until the WAV manifest supplies actual durations.

### Weighted score

| ID and weight | Inspect | 1 to 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| A1 Species and age **10** | Orange face/breast, grey transition, pale belly, olive upperparts and dark face structures across useful views | Label does most of the identification, or a major cue is wrong | Recognizable adult with a conspicuous regional error | Immediate adult identity with one uncertain boundary or lighting compromise | Every useful view is consistently identifiable as an adult European robin against real references |
| A2 Head, body and appendages **12** | Silhouette, skull, bill taper, body volumes, wing outline, tail, leg joints and toe attachment at 1:1 | Multiple wrong proportions or fused attachments | Recognizable silhouette with a head, limb or tail correction needed | Credible gross anatomy with a minor proportion or attachment uncertainty | Folded and extended forms plausibly attach. Both feet, bill origin, neck and tail read. Required occlusion is resolved in a complementary view |
| A3 Plumage and tract detail **10** | Face/chest, coverts, primary/secondary break, flank and tail crops. Trace shaft directions and overlap | Generic hair, heavily repeated feather copies or implausible edges | Basic layering with a clear inconsistent region | Major tracts read with minor repetition or soft breaks | Growth, laying direction, boundaries and overlaps remain coherent from whole bird to crop |
| A4 Eye, bill and foot detail **10** | Iris or pupil boundary where resolvable, lid crease, nostril, upper/lower bill join, scales, claw tips and support | Detail dissolves or the anatomy conflicts at crop scale | Major features read with one notable gap or defect | Features read credibly with one soft or uncertain landmark | The specified facial and grip structures survive the supplied resolution with anatomically plausible connections and consistent catchlight |
| A5 Cross-view registration **14** | Match eye height, relative eye-to-bill position, crown, breast boundary, flank break, tail base and plumage continuity | No matchable identity or conspicuous landmark disagreement | Species is consistent in useful front, side and dorsal views. Same-individual registration is inferred | Matched landmarks generally align within 5% of the relevant extent, with one view or pose dependency uncertain | Controlled matching views agree within 3% neutral landmark extent. Identity, pattern and scale are attached to overlays |
| A6 Lighting and photographic texture **8** | Direction, catches, clipped whites, red/orange separation, perch contact, midtone feather detail and bokeh | Lighting flattens or damages feather detail | Visually coherent overview with weak material separation in detail | Credible light and material, with one minor exposure or range issue | Surfaces retain detail, dark eye remains resolved, and highlight, contact, foliage and background cues agree |
| A7 Production reuse **8** | Neutral edge, clean masks, uncropped anatomy, resolution, scale and projection notes | Main silhouette is clipped, dirty, unclear or warped | Usable plates without some known scale/camera guides | Clean silhouettes and matchable views with one incomplete crop or overlay | The set includes ready-to-use plates, role and projection notes, known dimensions and registered landmark/detail crops |
| A8 Hierarchy and framing **8** | Page title, viewport, movement and voice rail, visual priority, white space, selected state and size | Bird is dwarfed or controls are poorly organized | Composition has one material density or hierarchy correction | Bird-first with minor crop or spacing issue | Stage and controls are coherent at fit view. Bird dominates the layout, movement and voice findable, labels legible |
| A9 Depicted controls and copy **8** | Read displayed labels, icons, durations, selection treatments and zoom/reset/focus affordances | Garbled, duplicated or ambiguous primary actions | Readable groups with placeholder timing or ambiguous icons | Requirements map to nearly every depiction. A minor state remains unverified | Depicted controls have plain names, consistent semantics, meaningful states and data verified against the runtime manifest |
| A10 Provenance and reconstruction **7** | Original files, exact prompt, role, model or seed if exposed, edit history and dimensions | Origin or files unavailable | Original files and roles can be found with partial prompt lineage | Versioned originals and asset edits documented with tool limits stated | Exact inputs/history and output transformations can be traced. Unavailable model metadata is recorded explicitly |
| A11 Readability **5** | Inspect fit view, native-resolution crops and one alternate angle | Blur/artifact erases multiple evaluation regions | Clear overview with some difficult fine detail | Main regions inspectable. One supporting crop or angle would help | Target framing and crop evidence preserve relevant anatomy, feather structure and controls without relying on synthetic fine detail as biological proof |

Use the global scale for 0. A5 is capped at 3 when only resemblance supports individual identity. A4 is capped at 4 when a required iris, lid, claw or rooted detail remains unresolved at the supplied resolution. Placeholder timings or ambiguously labeled controls cap A9 at 3.

## B. Actual model and viewer

The candidate comprises the running web view, exact served GLB, its audio manifest and media, and linked native detail studies. Numerical evidence pins the candidate under review. Keep the same inclusion of linked and live content across comparable runs.

### Hard gates

1. **B-G1 real runtime.** Load the true 3D model from the production route on a cold visit and a reload. Orbit front, side and back. Capture required responses and browser logs. Exercise the explicit fallback when WebGL is unavailable.
2. **B-G2 controls.** A user can operate perch, look, blink, hop, takeoff, wingbeats, land, eye/wing focus, zoom and reset. Repeating, interrupting and switching controls leaves a coherent model and selected state.
3. **B-G3 contacts and anatomy.** Neutral, hop impact, unfolding, reversal and landing retain stable eye, lid, wing-root and feather-root attachments. Both feet remain coherent through grip and release. Material anatomical disconnection or visible repeated planted sliding fails the gate.
4. **B-G4 literal movement.** In eye focus, the pupil/globe moves relative to fixed surrounding feathers. A blink has a readable close, occlusion and reopen. Three adjacent feathers display separate movement in a close-up. A linked scale-labeled macro demonstrates local shaft/barb/barbule or down movement with visible attachment.
5. **B-G5 authentic audio.** Play every shown clip. Verify source specimen/species label or recording metadata, license, context, edit and actual encoded duration. Show bill animation on short/long recordings, plus pause, seek, switch and end state.
6. **B-G6 accessible operation.** Main controls work with keyboard and touch. Test visual focus, names, status, mobile reflow, manual sound, reduced-motion behaviour and failure recovery. Record the scoped standard checks.

### Weighted score

| ID and weight | Reproducible inspection | 1 to 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| B1 Anatomical form **12** | Capture both profiles, face and back, dorsal wings, bill and feet. Compare matched normalized landmarks and at least one measured length/span | Strong stylization, incomplete anatomy or conspicuous contradictions | Recognizable with a clear form/stance defect | Credible from multiple angles and dimensions with minor stylization | All required angles and documented measurements agree. Tail, feet, bill, eye and wing anatomy remain coherent through the tested envelope |
| B2 Plumage and material **8** | Inspect 1:1 chest, forehead, flanks, wing joins and tail before/after deployment. Compare texture direction, feather edges, sheen, shadow and wet eye | Flat or misleading pattern, seams or strong tiling | Credible main coloration with visibly artificial layering, sheen, edge or tract direction | Convincing under normal orbit, with a minor close-view issue | Directional layers and highlights hold on macro and default views under multiple angles in both flight and rest |
| B3 Eye and facial life **12** | Capture stationary-head gaze endpoints and 5+ blink frames. Compare pupil centroid relative to nearby fixed features. Inspect close detail, cornea, iris, eyelid/membrane and head response | Static or head-only movement | A genuine independent channel works, but important gaze or full blink phase is weak/unclear | Independent gaze and blink can both be seen. One minor phase, framing or eyelid issue | Motion reads clearly without exaggerated sclera/gaze. Reflections, closure/reopening and head response are coordinated, stable and repeatable |
| B4 Whole-body motion **12** | Hop and launch→flight→land from the viewer. Capture normal and 0.25× playback and the matching native measurement. Repeat and interrupt | Missing, snapping, poorly timed or severe foot drift | Complete but one obvious float, snap or missing assist/anticipation | Convincing arcs, contact and recovery with small loop or timing compromise | Natural phase transitions, credible braking, release and contact on visible support, stable body arcs, plausible wing cycles and predictable interruption |
| B5 Feather subcomponent movement **12** | Track three adjacent primaries at reversal, hold a shaft root stable in comparison and evaluate tip/vane displacement. Then replay linked barb/barbule/down close views | Mostly whole-wing or large surface movement, gross overlaps or no detailed motion | Adjacent feathers can be distinguished, with weak or inaccessible finer motion | Visible shaft bend and attached local deformation. Some tract coverage, live discovery or one close view is limited | Feathers move individually while the wing holds form. Root stationarity, shaft/tip differential and attached smaller parts have clear evidence at multiple readable scales |
| B6 Voice and timing **10** | Check independent playback, real durations, switched selection, volume/silence, source license and bill alignment through three strong onsets in a song and isolated short calls | Wrong/lost provenance, incomplete clips, broken controls or unrelated gape | Several real clips play. Full sync or user control coverage has a material gap | Repertoire works and approximate jaw sync is clear with a minor timing or state limit | Every source and control verifies. Short and long examples align at sampled onsets. Attributed sound and visible motion work together at the chosen camera |
| B7 Photography and target match **8** | Match the field reference's bird frame, viewport/body ratio, eye clarity, perch and background depth. Review default and every action/focus crop on desktop and mobile | Sparse, overly artificial, clipping or weak visual hierarchy | Correct scene subject, but a major scale, light or hierarchy discrepancy | Strong visual intent, legible silhouette and only a minor composition or lighting difference | Default and inspector preserve subject prominence, realistic separation, contact, clarity and photographic quality through actions and aspect ratios |
| B8 Controls and state quality **8** | Trigger all labels, interrupt/repeat, reset, switch tabs/inspection and audio tracks. Check progress, status and error recovery | Core actions don't operate or selection disagrees with operation | Normal flows work with material state, feedback or recovery gaps | All required actions work with one minor feedback/discoverability issue | Consistent state, clear feedback, deterministic recovery, good transition continuity and reliable repeated/rapid input |
| B9 Accessibility and responsive layout **7** | Keyboard and touch, tab sequence/focus, semantics, viewport probes, zoom, contrast and motion preference | Traps, hidden actions or horizontal overflow blocks use | Primary controls work, with material accessibility gaps | Primary tasks work with one secondary issue | Core flows, focus, status, semantics, contrast, reflow and reduced-motion checks pass across scoped environments |
| B10 Performance and resilience **6** | Three cold/warm desktop starts, supported mobile real/throttled measurements, animation frame time, transfer and repeat state | Crashes, clear stall or unusable failure handling | Functionality survives with material latency in one environment | Usable on supported paths with one documented performance target miss | All agreed budgets pass with raw traces. Usable fallback and repeat/state actions show no clear leaking or stalling trend |
| B11 Traceability and integrity **5** | Asset and build hashes, manifest and licenses, current GLB validation, provenance, runtime/native mapping and rebuild commands | Broken integrity or missing assets/credits | Core files exist but reconstruction/evidence coverage is partial | Current validation and reproducible package with minor mapping or detail limit | Same build reloads, validates and replays key paths. Native, audio, image and runtime evidence are tied to one artifact version |

For B3, head motion alone caps the rating at 2. Independent lid motion without observed independent gaze caps B3 at 3. Whole-wing motion without visibly individual feather movement caps B5 at 2. Include a linked native/video macro in B5 after proving the product leads to it and it is easy to replay or cue. Static target art cannot demonstrate B3, B4, B5, B6 or B8.

For B2, zoom into the belly from the actual viewer and orbit the light before grading. At least one silhouette view and one surface view must show distinct feather tips and loose fibers at a comfortable inspection scale. Check that those details remain legible at ordinary playback and that solid vane faces do not read as scales. If those checks fail, B2 is capped at 3 even when the mesh contains individually modeled strands. A native mesh count and a static texture crop cannot establish that the detail is visible in the product.

## Benchmark and scoring protocol

1. **Freeze and inventory.** Save a revision/bundle ID, hashes of served GLB, references, audio manifest and linked studies, exact scene/clip names, source paths, buttons and build instructions. Keep the unedited originals.
2. **Pin environments.** Run 1440 × 900 desktop and 390 × 844 mobile CSS viewports with documented device pixel ratio. Add 768 × 1024 and 320 × 740 reflow and 200% zoom. Record browser/version, OS, GPU/WebGL renderer, resize conditions, pointer/keyboard, network/cache and reduced-motion. Label emulated versus real mobile evidence. Use Chromium and WebKit on desktop where supported.
3. **Record exact states.** Save the default page, side/back/top orbit, identified eye and wing focus, maximum close-ups, pose comparison, movement at normal speed and 0.25×, and operation/error traces. Use descriptive names such as eye-fixed-frame-045.png and mobile-390-alarm-seek.mp4. Show controls in final user-run evidence. Preserve the current asset hash in capture metadata.
4. **Preselect stress frames.** Perch, high and low hop, first wing unfold, downstroke/reversal, approach, first touch and settled landing. Include several blink phases, two gaze endpoints and a held-head reference. Test three adjacent feathers in the same fixed or tracked region to distinguish relative from camera motion.
5. **Measure image coordinates.** Mark crown, bill tip, tail, eye center and diameter, visible head height, shoulder, lowest attached toe and branch overlap. Bird envelope includes cap, bill, tail and lowest visible toe, excluding perch. Report viewport-normalized fractions. At comparable reference framing aim for subject height within ±8 percentage points of the supplied image while keeping the full resting envelope on screen. Foot drift should be measured in fixed object space or normalized against a stable perch in matched projections.
6. **Measure sound.** Pin each clip's actual duration, codec and source. Align rendered/video audio onsets against first jaw opening and compare at least three song onsets plus short-call peaks. Flag repeated lead or lag over 80 ms at normal speed as a correction target. Document sample cadence. Test play, pause, scrub, switch, mute and ended state. Audio begins only through intentional input.
7. **Measure runtime and standards.** Time navigation to visually ready, excluding unrelated reload waits. Suggested desktop targets are median ready ≤3 s and animation/orbit p95 frame time ≤33 ms. Suggested supported mobile targets are median ready ≤5 s under the documented throttle and p95 frame time ≤50 ms. Record bytes, parse/decoder time, cold/warm spreads and actual outcomes. Check touch target sizing, keyboard access, focus, labels, reflow and reduced motion. WCAG normal text contrast is 4.5:1, with 3:1 for qualifying large text. Target at least 24 × 24 CSS px for pointer targets or document the standard's spacing exception. Claim only checked criteria. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
8. **Score in two passes.** First use unlabeled, shuffled visual captures at fit and 1:1 for visual comparisons. Then judge motion, timing, anatomy and interaction evidence. Prefer two independent human scorers. With one reviewer, repeat on a shuffled evidence order and disclose that independence was unavailable. Recheck capture or retain both ratings when subjective scores differ by more than one anchor level.
9. **Preserve adverse cases.** Keep the worst clipping/contact/crop, longest load, and a repeated or interrupted state. A corrected capture belongs to the new candidate revision. Benchmark targets are explicit artifact acceptance thresholds, with biological claims tied independently to literature or measurement.

### Evidence manifest

| Field | Record |
| --- | --- |
| Candidate | Build/revision, baseline or candidate, artifact paths and SHA-256 values |
| Comparison reference | Original asset and declared role, dimensions/pose, projection, crop, source/synthetic designation, prompt and edit lineage where available |
| Environment | Browser/version, OS class, renderer class, viewport/DPR, zoom, cache/network, input and reduced-motion |
| Observation | Criterion, capture/log path, command, timestamp/frame, measured data, benchmark target, impact and confidence |
| Gate | Pass/fail/pending, reproduction, evidence, owning correction and retest |
| Review | Rating, exact anchor, reviewer or repeat reviewer, evidence IDs, disagreement and score delta |
| Provenance | Real organism or genuine source link, data/material license, derivative edit, source claims, and the limits of visual or biomechanical inference |
