import {DoubleSide,MeshStandardMaterial} from 'three';
import {guideStations,curveStride} from './feather-traces.js';
const end=guideStations-1;

const declarations=`
uniform highp sampler2D strandPositions,strandNormals,strandAnchors,strandOcclusion;
uniform float drawingHeight;
attribute vec4 brush;
varying vec3 fibreVector;
varying float fibreSky;
varying vec4 fibreTone;
varying vec3 fibreShape;
vec4 controlAt(int k){
  return texelFetch(strandAnchors,ivec2((gl_InstanceID&255)*${curveStride/4}+k,gl_InstanceID>>8),0);
}
ivec2 bedLocation(float i){
  int at=int(i)+int(brush.x);
  return ivec2(at&2047,at>>11);
}
vec3 coordsAt(vec4 c){
  float b=floor(c.w/4096.)/4095.,d=mod(c.w,4096.)/4095.;
  return vec3(1.-b-d,b,d);
}
vec4 fibrePoint(vec4 c, highp sampler2D bed){
  vec3 w=coordsAt(c);
  return texelFetch(bed,bedLocation(c.x),0)*w.x
    +texelFetch(bed,bedLocation(c.y),0)*w.y+texelFetch(bed,bedLocation(c.z),0)*w.z;
}
vec3 branchAt(int k){return fibrePoint(controlAt(k),strandPositions).xyz;}
vec3 usable(vec3 n){return n*inversesqrt(max(1.e-20,dot(n,n)));}
`;
const growth=`
  int section=int(position.x);
  float rim=position.y;
  float twig=sign(position.z),fan=abs(twig),prong=fract(abs(position.z))*2.;
  float offsetID=floor(abs(position.z));
  int node=min(${end},section);
  vec4 mark=controlAt(${guideStations});
  vec4 address=controlAt(node);
  vec4 tip=fibrePoint(address,strandPositions);
  vec4 face=fibrePoint(address,strandNormals);
  vec4 unblocked=fibrePoint(address,strandOcclusion);
  vec2 pigment=vec2(tip.w,face.w);
  vec3 baseNormal=usable(face.xyz);
  float root=mark.y,across=abs(mark.z);
  float phase=mark.x*2.647+brush.y+sign(mark.z)*1.841;
  vec4 rnd=fract(sin(phase*vec4(1.1,2.37,1.31,4.8)+vec4(5.5,3.,7.1,2.7))*931.2);
  float plume=.22*mark.x+brush.y+sign(mark.z);
  float tuft=.7*sin(plume)+.3*sin(plume*2.47+1.432);
  float part=sin(brush.y*2.79+sign(mark.z)*.696+root*4.7);
  float free=smoothstep(.32,.96,mark.w);
  float size=abs(brush.w);
  float t=float(node)/${end.toFixed(1)};
  float release=max(0.,float(section-${end}))/5.;
  vec3 start=branchAt(0);
  vec3 a=branchAt(max(0,node-1)),b=branchAt(min(${end},node+1));
  vec3 shaft=tip.xyz-start;
  vec3 axis=usable(b-a);
  vec3 tangent=usable(axis+.26*usable(shaft));
  vec3 lateral=usable(cross(baseNormal,tangent));
  float scale=size*.001;
  float broad=smoothstep(.045,.54,across);
  float lift=scale*(.012+.021*rnd.z+.049*t*t+(.067+.056*tuft)*free*t*t)*(.23+.77*t);
  float roll=scale*(free*(.042*(rnd.w-.5)+.067*tuft)+.026*part)*sin(3.14159*t)*t;
  roll+=scale*(.0028+.0047*free)*sin(t*14.3+plume*.84)*sin(3.14159*t);
  vec3 spine=tip.xyz+baseNormal*lift+lateral*roll;
  // A projecting filament follows the posed tangent at the edge. The
  // motion of its free end remains a continuation of its own web.
  if(node==${end}){
    tangent=usable(.37*axis+.83*usable(shaft));
    lateral=usable(cross(baseNormal,tangent));
    float extent=clamp(length(shaft)/scale,.05,1.75);
    float span=scale*(.19+.32*rnd.x+.48*rnd.w*rnd.w+.29*tuft)*(.49+.65*free)*min(1.,.35+.95*extent);
    span=max(.065*scale,span);
    float pitch=.28*(rnd.z-.36)+.25*tuft;
    float turn=.26*(rnd.y-.5)+.47*part+.35*tuft;
    vec3 bend=pitch*baseNormal+turn*lateral;
    vec3 curl=(.24*part-.14)*baseNormal-.19*tuft*lateral;
    spine+=span*release*(tangent+release*(bend+release*curl));
    tangent=usable(tangent+release*(2.*bend+3.*release*curl));
    lift+=span*release*release*(pitch+release*(.24*part-.14));
  }
  if(fan>.5){
    // Branching barbules grow from an actual station of their parent,
    // including its free curl. The base coordinates coincide precisely.
    float seed=fract(sin(phase*5.23+offsetID)*271.2);
    float span=scale*(.046+.117*seed+.042*free)*(.64+.67*free);
    vec3 turn=lateral*twig*(.51+.31*seed)+baseNormal*(.3*rnd.z-.108);
    spine+=span*prong*(tangent*(.86+.18*prong)+turn*(1.-.26*prong));
    tangent=usable(tangent*(.86+.36*prong)+turn*(1.-.52*prong));
    lift+=span*prong*(.3*rnd.z-.108);
  }
  float heightMM=max(.018,lift*1000.)+.11*release;
  fibreSky=mix(mix(unblocked.x,unblocked.y,smoothstep(.018,.11,heightMM)),
             mix(unblocked.z,unblocked.w,smoothstep(.37,.97,heightMM)),smoothstep(.11,.37,heightMM));
  vec3 toward=normalize((vec4(normalize(-(modelViewMatrix*vec4(spine,1.)).xyz),0.)*modelViewMatrix).xyz);
  vec3 facing=usable(cross(tangent,toward));
  float axialScale=length((modelViewMatrix*vec4(facing,0.)).xyz);
  float cameraZ=-(modelViewMatrix*vec4(spine,1.)).z;
  float px=max(1.e-8,2.*cameraZ/(drawingHeight*projectionMatrix[1][1]*max(.001,axialScale)));
  float taper=(.53+.51*sin(2.32*t))*(1.-.971*pow(release,1.48));
  float width=scale*mix((.0043+.0067*rnd.y)*taper,(.0024+.0021*rnd.z)*(1.-.99*prong),fan);
  float broadPx=max(.61*px,width);
  vec3 strandP=spine+facing*(rim*broadPx);
  // Elliptical cross section with its broader side in the feather plane.
  vec3 strandN=usable(baseNormal-.43*tangent*dot(tangent,baseNormal));
  if(dot(strandN,toward)<0.)strandN=-strandN;
  strandN=usable(strandN+.15*toward+.596*rim*facing);
  fibreVector=normalize(mat3(modelViewMatrix)*tangent);
  fibreTone=vec4(brush.z*min(1.,width/broadPx),rnd.x,rnd.z,tuft);
  fibreShape=vec3(rim,release,mix(root,mark.w,t));
`;

export function fibreMaterial(map,bed,chart){
  const m=new MeshStandardMaterial({map,side:DoubleSide,roughness:.78,metalness:0,
    depthTest:true,depthWrite:true,alphaToCoverage:true});
  m.name='Fine barb and loose tip | curved keratin';
  const u={
    strandOcclusion:{value:bed.textures[2]},strandPositions:{value:bed.textures[0]},strandNormals:{value:bed.textures[1]},
    strandAnchors:{value:chart},drawingHeight:{value:1080},fibreClay:{value:0},
  };
  m.customProgramCacheKey=()=> 'feather-stroke-2';
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,u);
    shader.vertexShader=declarations+shader.vertexShader
      .replace('#include <uv_vertex>',growth+`
        #ifdef USE_MAP
          vMapUv=(mapTransform*vec3(pigment,1.)).xy;
        #endif`)
      .replace('#include <beginnormal_vertex>','vec3 objectNormal=strandN;')
      .replace('#include <begin_vertex>','vec3 transformed=strandP;');
    shader.fragmentShader=`
      varying vec3 fibreVector;
      varying float fibreSky;
      varying vec4 fibreTone;
      varying vec3 fibreShape;
      uniform float fibreClay;
    `+shader.fragmentShader
      .replace('#include <alphatest_fragment>',`
        float rimF=abs(fibreShape.x);
        float closeF=1.-smoothstep(.011,.041,length(vViewPosition));
        float coreF=sqrt(max(0.,1.-rimF*rimF));
        float softEdge=1.-.72*smoothstep(.56,1.,rimF);
        diffuseColor.a=fibreTone.x*softEdge;
        float airy=fibreShape.y;
        float ripe=smoothstep(.03,1.,fibreShape.z);
        float colourPower=exp2((fibreTone.y-.5)*.83+(fibreTone.z-.5)*.39+.19*fibreTone.w);
        float stain=.94+.22*coreF-.44*rimF*rimF;
        diffuseColor.rgb*=mix(1.,stain,closeF)*colourPower*(.52+.446*ripe+.22*airy);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.47,.432,.364),fibreClay);
        if(diffuseColor.a<.085)discard;
        #include <alphatest_fragment>
      `)
      // The tapered strip faces the viewer on either half of the vane.
      .replace('#include <normal_fragment_maps>',`
        normal*=faceDirection;
        vec3 acrossF=normalize(cross(fibreVector,normalize(vViewPosition))+vec3(1.e-8));
        normal=normalize(normal+acrossF*fibreShape.x*(.28+.61*(1.-coreF))*closeF);
      `)
      .replace('#include <opaque_fragment>',`
        vec3 strandT=normalize(fibreVector);
        vec3 viewF=normalize(vViewPosition);
        float fuzz=pow(max(0.,1.-abs(dot(normal,viewF))),2.);
        vec3 fBasis=sqrt(max(vec3(.0001),diffuseColor.rgb));
        #if NUM_DIR_LIGHTS > 0
          vec3 strandL=directionalLights[0].direction;
          float TdotH=dot(strandT,normalize(strandL+viewF));
          float LdotT=dot(strandL,strandT);
          float scatter=sqrt(max(0.,1.-LdotT*LdotT));
          float gloss=exp(-19.*pow(abs(TdotH-.06),2.));
          float beam=max(.08,dot(strandL,normal));
          float amount=.045+.113*gloss+.11*fuzz+.12*airy;
          outgoingLight+=fBasis*(amount*mix(scatter,gloss,.4)*(.43+.57*beam))*vec3(1.,.911,.80);
        #endif
        float close=1.-smoothstep(.031,.079,length(vViewPosition));
        vec3 tint=mix(vec3(.446,.372,.335),vec3(.125,.092,.069),close);
        outgoingLight*=mix(tint,vec3(1.008,1.001,.96),pow(clamp(fibreSky,0.,1.),1.86+1.34*close));
        #include <opaque_fragment>
      `);
  };
  return {material:m,uniforms:u};
}
