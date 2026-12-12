# Weathered fence end grain

The four cuts use the 4096 × 4096 colour, OpenGL tangent-space normal and roughness maps from **Tree End 005** by ambientCG. The original surface was measured by photogrammetry over approximately 45 × 45 cm. The two foreground cuts also use sawn growth bands from ambientCG's **Tree End 004** photogrammetry. Both scans and their maps are available under CC0 1.0 Universal. [Tree End 005](https://ambientcg.com/a/TreeEnd005) · [Tree End 004](https://ambientcg.com/a/TreeEnd004) · [ambientCG licence](https://docs.ambientcg.com/license/) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

- [Tree End 005 source archive](https://ambientcg.com/get?file=TreeEnd005_4K-JPG.zip) has SHA-256 `9c270cdf1f579ca38718c1f4893a078796ea1b357de27648120ca11fa90f5b1e`.
- [Tree End 004 source archive](https://ambientcg.com/get?file=TreeEnd004_4K-JPG.zip) has SHA-256 `370892c82346ab655a64d63785627a277ebfbd95e5ee96bbb3b0e208396c6c50`.

Each file set covers a different 7–8 cm window of the scan. The windows omit the centre of the trunk and the bark. Coordinates below use a 540 × 540 reference frame with its origin at the upper left. Scale the coordinates by 4096/540 and round to obtain the source pixel bounds.

| Cut | Left, top, right, bottom | Counterclockwise rotation | Output |
| --- | --- | --- | --- |
| 0 | 96, 338, 184, 426 | 0° | 640 × 640 |
| 1 | 125, 206, 216, 297 | 90° | 640 × 640 |
| 2 | 237, 85, 323, 171 | 270° | 384 × 384 |
| 3 | 316, 160, 405, 249 | 180° | 384 × 384 |

To match the smoother sawn face, cuts 0 and 1 composite Tree End 004's colour and normals over Tree End 005 while preserving dark fissures in the latter. The growth band windows for cuts 0 and 1 are respectively (219, 86, 336, 203), rotated 180°, and (163, 49, 281, 167), rotated 90°, in a 450 × 450 upper-left-origin reference frame.

The colour grade reduces fresh-cut ochre and introduces local grey weathering, with a lighter, broken edge on exposed fibres. Roughness retains variation from the original capture in a dry timber range. The tangent vectors in the lossless normal images were rotated with each crop. On cut 0 the primary drying check meets the lower edge at approximately U = 0.37.
