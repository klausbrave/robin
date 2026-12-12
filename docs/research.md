# Research and acknowledgements

**Thank you to everyone who helped us see a European robin more clearly.** A bird can leave a branch in a fraction of a second. People have spent years measuring what happens in that instant. Their work gave us questions we could ask of the model, one feather and one foot at a time.

[Full author and publication list](bibliography.md) · [Field and audio credits](../CREDITS.md) · [Interactive research notebook](https://field-perch.klausbiz.chatgpt.site/notebook/#research) · [Explore the bird](https://field-perch.klausbiz.chatgpt.site/)

[![The model banking with sun coming through the wing](../viewer/publish/media/flight.webp)](https://field-perch.klausbiz.chatgpt.site/?view=backlight)

The [bibliography](bibliography.md) gathers 83 papers, talks, theses and data records from our research notes. It includes comparative work and directions we explored. Below are some of the choices those sources helped us make. The credits here do not imply review or endorsement.

## Why the orange has a grey border

**Roger Jovani, Jesús M. Avilés and Francisco Rodríguez-Sánchez** compared the orange breast, its grey frame, the back and the belly in [their study of the European robin](https://frodriguezsanchez.net/pdf/Jovanietal_Ibis_2012.pdf). The grey band matters. Blur the edge of the orange into the back and something of the bird’s identity disappears. We kept the regions distinct as individual tips cross the boundary. The two adults in the courtship scene are cast by behaviour. Their colours alone would not reliably tell us their sex.

[**C-M’s profile**](https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_profile.jpg) supplied photographic grain for the cheek, contour and shoulder. The [DK03 scan](https://doi.org/10.48370/OFD/NZ9SXX) from **Dominika Koprowska’s collection at the Mammal Research Institute, Polish Academy of Sciences**, helped locate the skull. Generated views helped us register colour. We checked the model against real references before trusting what a generated view suggested.

[See the cheek code](../viewer/src/cheek-plumage.js) · [Orbit the head](https://field-perch.klausbiz.chatgpt.site/?view=eye)

## Which feather reaches furthest?

[**Featherbase specimen 1613**](https://www.featherbase.info/en/specimen/1613) gives P6 at 64.5 mm and P10 at just 25 mm. A generic fan with its longest feather on the outside would miss the outline. Compare [12571](https://www.featherbase.info/en/specimen/12571), [12577](https://www.featherbase.info/en/specimen/12577) and [12580](https://www.featherbase.info/en/specimen/12580).

- **Anders Hedenström, Mikael Rosén and Geoffrey R. Spedding** measured [robin flight in a wind tunnel](https://doi.org/10.1098/rsif.2005.0091). Figure 6 follows one bird at 14.1–15.5 wingbeats per second. We chose 14.65 Hz for steady flight and authored the takeoff, turn and landing. The film stretches time during the bank.
- **Amanda K. Stowers, Laura Y. Matloff and David Lentink** studied how a pigeon [couples the elbow and wrist](https://doi.org/10.1098/rsif.2017.0224). **Laura Y. Matloff, Eric Chang, Teresa J. Feo, Lindsie Jeffries, Amanda K. Stowers, Cole Thomson and David Lentink** explained [how neighbouring flight feathers maintain a surface](https://doi.org/10.1126/science.aaz3358). We watched the overlap across the entire fold. The same feathers have to make it home.
- **Iván de la Hera, Irene Hernández-Téllez, José Pérez-Rigueiro, Javier Pérez-Tris, Francisco Javier Rojo and José Luis Tellería** measured [a robin’s inner primary](https://doi.org/10.1111/jeb.13630). The geometry of the shaft and barbs matters. A clamped specimen cannot supply a complete animation for the tip of a beating wing.
- **Jean Jouve, Victor Romero, Rahul Narain, Laurence Boissieux, Theodore Kim and Florence Bertails-Descoubes** showed why a vane [resists stretch differently along and across the barbs](https://doi.org/10.1145/3641519.3657503). Their [feather-shell code](https://gitlab.inria.fr/elan-public-code/feather-shell) helped us think about constraints. The viewer uses a lighter approximation.

[Watch a fold comparison](https://field-perch.klausbiz.chatgpt.site/notebook/#flight) · [Vane geometry](../viewer/src/flight-vanes.js) · [Shaft constraints](../viewer/src/shaft-constraint.js)

## From one barb to a whole coat

**Lisa Streit and Wolfgang Heidrich** describe [a feather with a small set of curves](https://vccimaging.org/Publications/Streit2002BPF/Streit2002BPF.pdf). That suggested a practical test. Can you trace the direction of a raised barb through the grain painted underneath it? [Our curve](../viewer/src/barb-chart.js) drives both.

**Péter L. Pap, Gergely Osváth, Timea Daubner, Andreas Nord and Orsolya Vincze** documented [differences in down across species](https://doi.org/10.1111/evo.14075). We treated the size and spread of the tufts as choices to check against photographs. **Nicholas Augello, David Tonnesen and Arunachalam Somasundaram** described [DreamWorks’ Hummingbird](https://history.siggraph.org/wp-content/uploads/2022/09/2019-Talks-Augello_Hummingbird.pdf). **Kiki Poh, Kris Campbell, Alan Browning and Michael Jefferies** explained [Pixar’s feather system](https://research.pixar.com/docs/2026.SiggraphTalks.PCB.pdf). The production lesson was to move a manageable surface, then let fine detail follow it.

## How the sun gets through

- **Juan Raúl Padrón-Griffe, Dario Lanza, Adrián Jarabo and Adolfo Muñoz** studied [how a feather’s structures affect light](https://doi.org/10.1111/cgf.15235). **Xiang Chen, Bin Chen, Shouyi Wang, Zahra Montazeri, Lingqi Yan, Lu Wang and Junqiu Zhu** addressed [appearance across viewing scales](https://doi.org/10.1145/3811328). We wanted a close view to reveal fine branches and a distant one to keep the same overall brightness.
- **Tom Lokovic and Eric Veach** showed how [deep shadow maps](https://graphics.stanford.edu/papers/deepshadows/) track light through successive depths. **Cem Yuksel and John Keyser** explored [deep opacity maps](https://www.cemyuksel.com/research/deepopacity/). Our sun pass samples a limited number of layers. Where one vane crosses another, less light gets through.
- **Todd Alan Harvey, Kimberly S. Bostwick and Steve Marschner** studied [directional reflectance](https://doi.org/10.1098/rsif.2013.0391). **Rosalyn M. Price-Waldman, Jarome R. Ali, Allison J. Shultz, Benedict G. Hogan and Mary Caswell Stoddard** studied [the contribution of hidden layers](https://doi.org/10.1126/sciadv.adw5857). These papers gave us reasons to inspect a lifted coat from multiple angles. They do not establish the colour of sunlight through this robin’s wing.

[Layered sunlight](../viewer/src/sunwing-light.js) · [Recount a failed experiment](https://field-perch.klausbiz.chatgpt.site/notebook/#methods-experiment)

## Catching a reflection and a branch

| [![Close view of the eye](../viewer/publish/media/glint-right-sm.webp)](https://field-perch.klausbiz.chatgpt.site/?view=eye) | [![Toes closed around the branch](../viewer/publish/media/grip-right-sm.webp)](https://field-perch.klausbiz.chatgpt.site/?view=foot) |
| --- | --- |
| [Corneal reflection](../viewer/src/eye-optics.js) | [Moving feet](../viewer/src/flight-legs.js) |

**Claudia Schütz and Christian H. Schulze** reported a [mean iris diameter of 4.79 mm in five robins](https://www.zobodat.at/pdf/Vogelwarte_57_2019_0091-0098.pdf#page=3). That is the iris alone. **Michał Polakowski, Krzysztof Stępniewski, Joanna Śliwa-Dominiak and Magdalena Remisiewicz** documented [variation in iris colour](https://doi.org/10.7717/peerj.9188). [**Francis C. Franklin’s photograph**](https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_with_cocked_head.jpg) helped us see the reflection. Our cornea samples the trees and branch from near the eye. Move the camera and the bright gap travels across the surface.

**Spencer B. Backus, Diego Sustaita, Lael U. Odhner and Aaron M. Dollar** analysed [how tendons work across toe joints](https://doi.org/10.1098/rsos.140350). **Pauline Provini, Bret W. Tobalske, Kristen E. Crandell and Anick Abourachid** studied the transfer of force at [takeoff](https://doi.org/10.1242/jeb.074484) and [landing](https://doi.org/10.1242/jeb.104588). These studies helped us break the motion into events. We watched when the toes reach forward, when they close and whether the pads slide after contact. The feet are animated, with no force sensor or tendon simulation.

## The song and the offer

[**Gail Hampshire’s film**](https://commons.wikimedia.org/wiki/File:Robin_Singing_video.webm) gave us 96 frames in which we could track the distance between bill tips. **Tobias Riede and Roderick A. Suthers** filmed [the vocal tract of a white-throated sparrow](https://doi.org/10.1007/s00359-008-0397-0). The throat can change independently of the bill. Our [recording track](../viewer/src/recorded-track.js) distinguishes visible bill movement from estimated throat motion. Thank you to [all eleven field recordists](../CREDITS.md#recorded-european-robins) for the eleven excerpts.

**Joseph A. Tobias and Nathalie Seddon** studied [female begging in European robins](https://doi.org/10.1093/beheco/13.5.637). The [Cornell Lab of Ornithology’s species account](https://www.allaboutbirds.org/guide/European_Robin/lifehistory) helped ground the pairing behaviour. [The food exchange](https://field-perch.klausbiz.chatgpt.site/?view=courtship&t=17) is a staged animation. The call labels describe separate field recordings.

## What we learned from graphics developers

[**Thomas Ricouard’s lighting studies**](https://x.com/Dimillian/status/2131676819099361417) prompted a fresh look at indirect light. We also read **Jason Mitchell, Gary McTaggart and Chris Green** on [directional ambient light](https://steamcdn-a.akamaihd.net/apps/valve/2006/SIGGRAPH06_Course_ShadingInValvesSourceEngine.pdf) and **Zander Majercik, Adam Marrs, Josef Spjut and Morgan McGuire** on [probe placement and light leaking](https://jcgt.org/published/0010/02/01/). See the [woodland field](../viewer/src/grove-field.js) and [sky visibility](../viewer/src/sky-visibility.js).

We studied [Majid Manzarpour’s wing stack](https://github.com/majidmanzarpour/threejs-procedural-animals/blob/c95ae49346aa8e140a924376cec6cf0073d99512/src/species/chicken/wingStack.js#L19-L112), [GroomLab’s feather operators](https://github.com/thekesslereffect/groomlab/blob/b6ce9412d6a6466b3dadeb0e3692172f7b8f41cd/engine/core/src/operators/feather_ops.cpp#L450-L518), [Richard Judge’s PAVO](https://github.com/richy-builds/pavo-peacock/blob/d7ccfd145e3e11b745013564e58738e42ed42ed9/src/feather/geometry.ts#L46-L76), [Creative Tools’ feather generator](https://github.com/CreativeTools/ct-feather-generator/blob/18486371f778c66dccd90af7971fc552df249ec2/ct-feather-generator.ms#L107-L144) and the [Zaragoza feather renderer](https://github.com/juanraul8/PennaceousFeathersRendering). They offer different ways to preserve structure as feathers move or the camera pulls away.

## Graduate research worth reading

- [Lisa Marie Streit](https://doi.org/10.14288/1.0051558) on feather coat growth and [Jasmin Wong](https://doi.org/10.14288/1.0413193) on coupled wing structures.
- [Amanda K. Stowers](https://purl.stanford.edu/ys553yz4788) and [Laura Y. Matloff](https://purl.stanford.edu/dz736db7415) on the mechanics of a morphing wing.
- [Christian M. Laurent](https://eprints.soton.ac.uk/480833/) on shafts and [Frida Alenius](https://www.lunduniversity.lu.se/publication/bc3f6deb-eb4a-4b3c-8b1f-ee51db7fd621) on feather aerodynamics.
- [Todd Alan Harvey](https://www.graphics.cornell.edu/~todd/pcg/PhD.html), [Jessica Baron-Lis](https://open.clemson.edu/all_dissertations/3916/), [Pascal Freyer](https://doi.org/10.33612/diss.150815549) and [Juan Raúl Padrón Griffe](https://zaguan.unizar.es/record/163976/files/TESIS-2025-324.pdf) on appearance, reflectance and rendering.

[Browse the full reading list](bibliography.md) · [Read the production notebook](https://field-perch.klausbiz.chatgpt.site/notebook/) · [Return to the project](../README.md)
