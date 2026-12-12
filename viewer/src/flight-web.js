// Vane coordinates stay fixed to individual long feathers. Use the same
// shaft taper, barb angle and optical path in the light pass and beauty pass.
// x = transverse -1..1, y = distance down the shaft, z = stable feather ID,
// w = transverse signed toward the long, trailing web on both sides.
export const vaneFunctions=/*glsl*/`
float fwPhase(vec4 v) {
  float index=mod(v.z-1.,25.)+1.;
  float count=128.+5.*sin(v.z*2.1)-32.*smoothstep(7.7,10.,index)*(1.-step(10.1,index));
  count-=step(10.1,index)*(1.-step(19.1,index))*(10.+41.*smoothstep(14.,19.,index));
  float spread=(v.w>=0.?8.56:6.47)+1.17*sin(v.z*4.82);
  float arc=abs(v.x)*(.79+.21*abs(v.x));
  return count*v.y - spread*arc + .25*sin(19.*v.y+v.z) + .36*sin(v.z*3.52)
         + .23*sin(10.73*v.y+7.*v.z)*v.w;
}
float fwBarbs(vec4 v){
  float lane=fwPhase(v);
  float keep=1.-smoothstep(.22,.52,fwidth(lane));
  return sin(6.2831853*lane)*keep;
}
float fwShaft(vec4 v){
  float r=mix(.054,.012,v.y), px=max(.001,fwidth(v.x));
  return (1.-smoothstep(.0,r+.52*px,abs(v.x)))*min(1.,2.2*r/px)*(1.-smoothstep(.82,.995,v.y));
}
float fwMargin(vec4 v) {
  float p=abs(v.x),s=v.y,seed=v.z;
  float wear=.84+.085*sin(seed+18.2*s)+.046*sin(39.*s-1.75*seed);
  float tip=smoothstep(.76,.996,s);
  return clamp(smoothstep(.54,.99,p)*wear+.41*tip,0.,1.);
}
float fwOpticalDepth(vec4 v,float shaft,float margin) {
  float age=.022*sin(v.z*1.85);
  return clamp(.865-.212*smoothstep(.14,.64,v.y)-.104*smoothstep(.76,.995,v.y)
    -.296*margin+.46*shaft+age,.12,1.);
}
float fwSheet(vec4 v,float shaft,float margin,float mu){
  float d=fwOpticalDepth(v,shaft,margin);
  float soft=(1.-.46*margin)*(.115*sin(v.z*1.75+v.y*4.7)+.15*(1.-mu));
  return .50+3.32*d*d+3.41*shaft+soft;
}
`;

const pigment=/*glsl*/`
  vec4 fw=fwCoord;
  float fwEdge=abs(fw.x), fwLine=fwShaft(fw), fwRim=fwMargin(fw);
  float fwGrain=fwBarbs(fw);
  float fwID=mod(fw.z-1.,25.)+1.;
  float fwP=1.-step(10.1,fwID);
  float fwS=step(10.1,fwID)*(1.-step(19.1,fwID));
  float fwT=step(19.1,fwID);
  float fwOuter=smoothstep(1.,6.,fwID)*fwP;
  float fwPatina=.53+.25*sin(fw.z*3.496+17.*fw.y)+.14*sin(fw.z*.797-56.*fw.y);
  float fwAA=clamp(.47*fwidth(fw.w),.003,.28);
  float fwWidth=(.084+.068*fwPatina+.019*sin(fw.z*3.89))*(.91+.21*fwP);
  float fwEnd=smoothstep(.86,.997,fw.y);
  float fwFray=1.-smoothstep(.58,.998,fw.y);
  float fwRibbon=smoothstep(1.-fwWidth-fwAA,1.-.19*fwWidth+fwAA,fw.w);
  float fwLip=fwRibbon*(.76+.24*fwFray)+.46*fwEnd;
  float fwTint=dot(diffuseColor.rgb,vec3(.30,.53,.17));
  vec3 fwGround=mix(diffuseColor.rgb,vec3(fwTint)*vec3(1.166,1.074,.921),.68);
  float fwPhaseAt=fwPhase(fw);
  float fwPixel=fwidth(fwPhaseAt);
  float fwClose=1.-smoothstep(.30,.95,fwPixel);
  float fwLock=floor(fwPhaseAt+.5);
  float fwSet=fract(52.982*fract(.06711*fwLock+.005837*fw.z));
  float fwNap=.60*sin(fwPhaseAt*1.47+fw.w*1.68+fw.z)+.40*sin(fwPhaseAt*.63+fw.w*5.98-fw.z);
  float fwSub=fwPhaseAt*3.19+fw.w*(4.13+sin(fw.z));
  float fwHook=cos(fwSub*6.283185)*(1.-smoothstep(.10,.57,fwidth(fwSub)));
  float fwFibres=fwClose*(.084*fwGrain+.098*(fwSet-.5)+.067*fwNap+.055*fwHook);
  float fwScuff=.47+.21*sin(12.1*fw.y+fw.z)+.17*cos(30.*fw.y-fw.w*5.1+fw.z*2.22)+.12*fwNap*fwClose;
  fwGround*=vec3(1.045,1.029,.963)*(.973+.085*sin(fw.z*3.87)+fwFibres);
  float fwPale=fwLip*(.47+.53*fwP)*(.32+.49*fwPatina+.21*fwScuff);
  fwGround*=1.-.35*fwLine-.114*fwRim;
  fwGround+=vec3(.123,.092,.055)*fwPale;
  diffuseColor.rgb=fwGround;
`;

const finished=/*glsl*/`
  // The narrow uncovered edge catches sky. The groove under the next
  // shingle is darkest just inboard of the lip, where the gap is smallest.
  float fwExposed=smoothstep(.17,.56,fw.y);
  float fwShelter=fwClosed*(1.-fwT);
  float fwGroove=1.-smoothstep(.085,.32,abs(fw.w-(.81-.049*fwPatina)));
  float fwVary=.90+.102*sin(fw.z*4.18)+.057*fwGrain;
  float fwShade=.78-.39*fwGroove+.16*fwExposed+.14*fwRim;
  vec3 fwOlive=vec3(1.059,1.005,.856);
  float fwLuma=dot(outgoingLight,vec3(.29,.55,.16));
  outgoingLight=mix(outgoingLight,vec3(fwLuma)*vec3(1.111,1.036,.962),.37+.23*fwShelter);
  outgoingLight*=mix(vec3(1.015,1.006,.95),fwOlive*fwShade*fwVary,fwShelter);
  outgoingLight+=vec3(.172,.139,.092)*fwPale*fwShelter*(.32+.68*fwExposed);
  outgoingLight*=mix(vec3(1.),vec3(.877,.879,.769)*(.817+.23*fwLip+.11*fwFibres),fwT);
`;

// This is per-material work. One drawn surface contains all of the feathers
// in the tract. Capture deployment in the vertex shader so cloned actors
// inherit the right local fold without sharing a mutable JS uniform.
export function registerFlightWeb(mesh){
  if(!mesh.geometry.getAttribute('flightChart'))return false;
  const material=mesh.material;
  const prior=material.onBeforeCompile.bind(material), key=material.customProgramCacheKey();
  const idx=mesh.morphTargetDictionary?.['Folded remiges unfurl'];
  const shaft=mesh.name.startsWith('Flight_feather_shafts');
  const fold=Number.isInteger(idx)?'1.-morphTargetInfluences['+idx+']':'0.';
  const common='varying vec4 fwCoord; varying float fwClosed;\n';
  material.customProgramCacheKey=()=>key+'-wing-web-'+fold+Number(shaft);
  material.onBeforeCompile=(shader,renderer)=>{
    prior(shader,renderer);
    shader.vertexShader=common+'attribute vec4 flightChart;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nfwCoord=flightChart;fwClosed='+fold+';\n');
    shader.fragmentShader=common+vaneFunctions+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+pigment)
      .replace('#include <opaque_fragment>',finished+(shaft?'outgoingLight*=vec3(.61,.62,.72);\n':'')+'#include <opaque_fragment>');
  };
  return true;
}
