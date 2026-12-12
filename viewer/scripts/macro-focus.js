import {interpolate} from './sunwing-rail.js';
import {fps,lift,arrival} from './sunwing-cut.js';

// Offset from the camera target, in mm. We measured skinned surface depth
// every five frames including the iris, nostril, tips of the moving bib,
// overlapping vanes and nape. Average across the grain to avoid hunting
// for the nearest fibre. Rack through the bill as it comes into view.
const near=interpolate([
 [0,-11.83],[25,-9.64],[55,-5.32],[86,-3.38],[112,-2.85],
 [144,-2.6],[165,-2.55],[185,-2.42],[198,-1.89],[206,-1.27],
 [218,-.41],[225,-.24],[232,.41],[239,1.94],[244,2.52],[250,1.91],
 [259,.28],[273,-1.65],[286,-2.26],[305,-2.35],[320,-2.21],[334,-1.05],
 [348,-1.24],[368,-1.31],[380,-1.49],[401,-1.78],[410,-2.36],
 [423,-3.24],[435,-3.16],[449,-2.57],[462,-1.47],[479,-.95],
 [497,-1.22],[518,-.68],[540,-1.31],[555,-2.06],[571,-3.13],
 [579,-3.26],[589,-2.92],[602,-1.19],[611,-.44],[623,1.31],
 [637,1.76],[650,1.31],[665,.55],[677,.28],[695,1.26],[704,.38],
 [720,-6.45],[740,-15.01],[780,-18.35]
]);
// The higher pass goes across the exposed lip of the wrist. Favour
// the near quarter of the measured patch as the neck opens behind it.
// The correction is comfortably zero before and after this part of the arc.
const upperWeb=interpolate([
 [430,0],[448,.30],[460,.32],[475,0],[490,-.26],[506,-.30],
 [516,-.61],[530,-1.12],[542,-1.17],[554,-.67],[565,.32],
 [575,1.42],[584,2.64],[591,2.89],[601,2.25],[609,1.93],
 [617,1.17],[622,.39],[630,0]
]);
// Relative to first contact. Favour the near foot and then the face as
// both claws leave the frame and the robin answers across the clearing.
const grip=interpolate([
 [-50,0],[-20,-2.61],[-10,-.32],[4,-2.09],[17,-2.22],[32,-1.58],
 [46,-1.23],[60,-1.42],[82,-.63],[100,.38],[113,-7.04],[125,-12.75],
 [152,-17.50],[170,-20.84],[240,-21.15]
]);
export const focusOnCoat=(t,dist)=>dist+.001*(t<lift?near(fps*t)+upperWeb(fps*t):grip(fps*(t-arrival)));
