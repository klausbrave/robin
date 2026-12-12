import {skyInputs} from './sky-visibility.js';
import {branchGLSL} from './barb-chart.js';

// The broad colour and the pile of the vane resolve at different scales.
// Integrate barbs across a pixel in their own coordinates. A supersampled
// aperture then has the same mean colour as a more distant camera.
export function finishBranches(shader,scale,visibility){
  if(visibility){
    Object.assign(shader.uniforms,visibility);
    shader.vertexShader=skyInputs+'varying vec4 vSky;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vSky=reconstructSky();');
    shader.fragmentShader='varying vec4 vSky;\n'+shader.fragmentShader;
  }else shader.fragmentShader='const vec4 vSky=vec4(1.);\n'+shader.fragmentShader;
  shader.fragmentShader=branchGLSL+shader.fragmentShader
    .replace('#include <alphatest_fragment>',`
      vec2 tractCell=vec2(shaftAddress.x,1.-shaftAddress.y)*vec2(4.,2.);
      vec2 cell=floor(tractCell);
      vec2 webPoint=fract(tractCell)*vec2(3.2,1.24)-vec2(1.6,.08);
      float sEdge=sign(webPoint.x);
      float shaftAngle=cell.x*2.11+cell.y*3.73+.44*sEdge;
      float groove=barbIndex(webPoint,shaftAngle,${scale.toFixed(1)}*featherGroom.x);
      float pitch=max(.002,fwidth(groove));
      float detail=1.-smoothstep(.26,1.14,pitch);
      float sub=1.-smoothstep(.56,2.7,pitch);
      float raw=abs(webPoint.x),arc=clamp(webPoint.y,0.,1.);
      float heightAlong=barbStation(webPoint,shaftAngle);
      float nativeWidth=pow(max(.007,sin(3.14159*pow(arc+.0001,.83))),.73);
      float widthHere=raw/(.095+nativeWidth);
      float peripheral=smoothstep(.15,.98,widthHere);
      float distal=smoothstep(.53,1.02,arc);
      float unzipped=max(peripheral,.87*distal);
      float ridge=floor(groove+.5);
      float zone=dot(vaneBind,vec3(158.1,221.,184.1));
      float salt=sin(ridge*2.724+shaftAngle+.37*zone)*sin(11.47*ridge-1.24*shaftAngle);
      float streak=sin(.67*groove+shaftAngle+zone*.43);
      float bundle=sin(.29*groove+.31*streak+zone+.64*shaftAngle);
      float distalLight=smoothstep(.09,.94,arc);
      // A barb has a cylindrical ramus and two sets of barbules.
      // They leave it at unequal angles and overlap the next barb.
      // Roughness varies at scales smaller than one station of the shaft.
      float fibreID=groove-ridge;
      float crossbar=raw*(183.+23.*sin(shaftAngle+.38*zone));
      float catchLight=.38*sin(7.42*groove+raw*51.47+zone)+.43*sin(29.*raw-3.51*groove);
      float breakOff=.52*sin(8.11*groove+19.71*raw+shaftAngle)+.31*sin(15.26*groove+26.15*raw);
      float clump=.547*sin(2.24*groove+.24*catchLight+raw*17.)+.415*cos(groove*4.77+6.32*raw);
      float skew=fibreID+.063*clump+.037*breakOff;
      float line=abs(skew)*2.;
      float vaneSide=sign(skew);
      float subPhase=crossbar+2.07*salt+.37*catchLight+.32*breakOff
                   -abs(skew)*(.98+.50*streak+1.82*step(0.,skew))+.64*vaneSide;
      float bars=cos(6.283185*subPhase);
      float isolate=1.-smoothstep(.19,.67,fwidth(crossbar));
      float detailFork=detail*isolate*smoothstep(.044,.30,line);
      float prong=smoothstep(-.64,.39,bars);
      float flank=clamp(.55*peripheral+.86*distal,0.,1.);
      float fray=clamp(featherGroom.y*(.055+.89*flank)*(.86+.21*salt+.165*bundle),0.,.94);
      float width=clamp(1.-fray*(1.+.24*clump+.21*salt+.15*breakOff),.079,1.);
      float nearWeb=1.-smoothstep(.009,.033,length(vViewPosition));
      width=mix(width,.76*width+.065,nearWeb*detail);
      width+=(.48+.13*clump+.09*streak)*detailFork*prong*(.28+.72*nearWeb);
      float strand=1.-smoothstep(width-pitch,width+pitch,line);
      float coverage=mix(min(1.,width),strand,detail);
      float tube=exp(-15.*skew*skew);
      float flaked=.61*breakOff+.35*clump+.37*sin(.48*crossbar+groove);
      float grainBarb=(.214*flaked+.22*catchLight+.28*clump+.51*(tube-.30))*detail;
      // Open the web gradually at the finest resolvable scale. Underlying
      // feathers remain visible through the slits between exposed branches.
      float clarity=max(featherMacro,sub);
      float tuftMask=clamp(.97*clarity+.03,0.,1.);
      diffuseColor.a*=mix(1.,coverage,tuftMask);
      float blade=cos(6.283185*skew);
      float gap=1.-smoothstep(.14,.9,line);
      float rachis=1.-smoothstep(.003,.025+.57*fwidth(raw),raw);
      float seam=clamp(rachis*(1.-smoothstep(.37,.96,arc)),0.,1.);
      float barbCoord=raw*(49.+6.*sin(shaftAngle))-.42*groove+1.4*line+.26*zone;
      float barbule=mix(sin(6.283185*barbCoord)*(1.-smoothstep(.19,.88,fwidth(barbCoord))),
                     bars*detailFork,nearWeb);
      float nap=texture2D(featherNap,vec2(heightAlong*4.33+.71*shaftAngle,raw*1.27+.23*arc)).b-.5;
      float sunken=(.24+.76*distalLight);
      float relief=clamp(featherGroom.z,0.,2.);
      float resolved=detail*sunken;
      float lamella=resolved*(.59*blade+.41*(gap-.45));
      float pigment= .36*lamella + .068*barbule*relief
                + sub*(.335*salt+.13*streak) + .18*bundle*(1.-smoothstep(2.,7.,pitch));
      pigment+=.074*cos(shaftAngle*3.34)+.12*sin(.58*zone+shaftAngle)+.37*seam-.33*(1.-distalLight);
      pigment+=nearWeb*(.71*grainBarb+.24*bars*detailFork-.17*detail);
      diffuseColor.rgb*=exp2(pigment+clarity*.41*nap);
      float fibreRelief=relief*(.0000046*lamella+.0000013*barbule+nearWeb*(.0000024*grainBarb+.0000015*detailFork*bars)+.0000032*nap*clarity+.000006*seam);
      vec3 branchDX=dFdx(-vViewPosition),branchDY=dFdy(-vViewPosition);
      vec3 barbDirection=normalize(dFdy(groove)*branchDX-dFdx(groove)*branchDY+vec3(1.e-12));
      vec2 rSlope=vec2(dFdx(fibreRelief),dFdy(fibreRelief));
      if(diffuseColor.a<.115)discard;
      #include <alphatest_fragment>
    `)
    .replace('#include <normal_fragment_maps>',`
      vec3 smoothWeb=normal;
      #include <normal_fragment_maps>
      // At close range the old embossed normal atlas would cross the new
      // lanes. Keep just the slowly varying support frame as the web opens.
      normal=normalize(mix(normal,smoothWeb,.76+.24*clarity));
      vec3 acrossY=cross(branchDY,normal),acrossX=cross(normal,branchDX);
      float divWeb=dot(branchDX,acrossY);
      vec3 threadGradient=(rSlope.x*acrossY+rSlope.y*acrossX);
      if(abs(divWeb)>1.e-15)normal=normalize(normal*abs(divWeb)-sign(divWeb)*threadGradient);
    `)
    .replace('#include <opaque_fragment>',`
      // A broad reflection runs along each curved shaft. Allow both sky
      // and the local key to stretch in the barb frame, including in shade.
      vec3 barbV=normalize(vViewPosition);
      #if NUM_DIR_LIGHTS > 0
        vec3 barbL=directionalLights[0].direction;
        vec3 halfB=normalize(barbV+barbL);
        float tilt=dot(halfB,barbDirection);
        float strandGlint=exp(-22.*tilt*tilt)*smoothstep(-.1,.48,dot(barbL,normal));
        float silk=pow(clamp(1.-abs(dot(normal,barbV)),0.,1.),2.6);
        float returnFlux=clamp(dot(reflectedLight.directDiffuse,vec3(.27,.54,.19))*8.,.14,1.);
        outgoingLight+=sqrt(max(diffuseColor.rgb,vec3(0.)))*vec3(.088,.083,.078)
          *(strandGlint+.43*silk)*(.32+.68*unzipped)*(.77+.23*lamella)*returnFlux;
      #endif
      // Short paths into the feather bed repeatedly encounter pigment.
      // Preserve some bounced light in occluded regions. Do not multiply
      // the directional shadow map into the ambient term a second time.
      float skylight=mix(vSky.x,vSky.y,.14+.31*peripheral);
      float resolvedFeather=smoothstep(.1,.87,featherMacro)*.71+.29*detail;
      float emergence=pow(clamp(skylight,0.,1.),mix(1.83,3.57,resolvedFeather));
      vec3 sheltered=mix(vec3(.46,.387,.364),vec3(.127,.091,.074),resolvedFeather);
      outgoingLight*=mix(sheltered,vec3(.994),emergence);
      #include <opaque_fragment>
    `);
}
