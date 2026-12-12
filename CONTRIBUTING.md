# Contributing to Robin

A useful issue can start with a single observation. For example, hold the camera level with the branch, play the landing at quarter speed and watch the rear toe. Say when it slips, which side you are on and how to repeat it.

## Report a problem

- Link the Git revision or public view, describe the steps, and give a timestamp or pose. State whether this is the viewer, the notebook or a film.
- Include a crop or short recording where useful. Remove location metadata and identifying details. Describe browser, input and viewport. Label simulations and emulated devices.
- For a biological correction, include the species, behaviour, evidence and limitations. Link a paper, recording or original photograph where possible.
- Keep examples self-contained. Never attach credentials, browser profiles, machine logs or a photographer’s file without permission.

## Change the code

1. [Build the viewer](docs/build.md). Reproduce the failure and record the current view.
2. Change one cause. Add a small test under [viewer/scripts](viewer/scripts/) for an invariant, such as a gripping toe remaining on the branch.
3. Run `npm test` and `npm run build`. For a visible change run `npm run check:browser`. For notebook work run `npm run check:notebook`. State which checks you actually ran.
4. Compare pose, framing, time and light against the original. Try the opposite side, another scale, an interruption and reduced motion. Include the hardest remaining example in the pull request. The [scorecards](docs/quality.md) can help you describe a trade-off.
5. Credit assets and describe edits and licensing in [CREDITS.md](CREDITS.md). State which references are observed, measured or generated.

Keep changes focused. Generated builds, local evidence and Blender working files stay out of Git. For a deliberate model update, include the builder changes, measurements and compatibility checks for dependent lighting tables. When editing the viewer, keep the source and the film camera in agreement.

Original code contributions follow the [MIT licence](LICENSE). Include only material you have the right to contribute under the [applicable asset terms](CREDITS.md).
