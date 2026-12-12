// Reconstruct the UV atlas from source/folded_plumage.py. The first four
// rows are double-size shafts. The final cell belongs to the support sheet.
const {min,max,abs,floor,sin,cos}=Math;
export function covertCoordinates(u,v){
  const col=u*18,row=(1-v)*11;
  const size=row<4?2:1;
  const x=col/size,y=row/size,px=3/(112*size),py=3/(336*size);
  return [2*(x-floor(x)-px)/(1-2*px)-1,(y-floor(y)-py)/(1-2*py),
    floor(x)*size+floor(y)*size*18];
}

// A barb is a contour of this function. The fitted hook angle is shallow
// because the original geometry already bends both webs toward their tip.
// Keep the inverse monotone even with the lab's lowest density setting.
export function covertFamily(tile,side,density=100){
  const theta=(tile%18)*2.83+floor(tile/18)*.947+side*.849;
  const rows=max(54,((tile<72?211:173)+19*sin(theta*2.81))*density*.01);
  const lean=.407+.148*sin(theta),turn=.088+.036*cos(theta*1.81);
  function lane(x,t){
    const w=abs(x);
    const bend=w*(lean+turn*w+.029*sin(8.41*t+theta));
    const a=t-bend*t*(1.-t)-w*(0.118-.054*w+0.037*sin(6.1*t+theta)*(1.-w));
    const flutter=w*(.24+.76*w)*(.31*sin(29*a+theta+7*w+sin(7*w+9*a))+.15*sin(69*a+2*theta-13*w));
    return rows*a+theta*.44+.287*sin(29*a+theta)+.174*sin(51*a+1.7*theta+2*w)+.136*w*sin(72*a+theta+9*w)+flutter;
  }
  function at(id,x){
    // At low density the local hook can be much steeper than the
    // average direction. Bracket the inverse so a Newton step cannot
    // jump back across the shaft or oscillate between two distant barbs.
    let low=0,high=1,t=min(1,max(0,(id-theta*.44)/rows));
    for(let i=0;i<8;i++){
      const k=lane(x,t);
      if(abs(k-id)<1e-6 || (t===0&&k>=id) || (t===1&&k<=id))return t;
      if(k<id)low=t;else high=t;
      const next=t-(k-id)*.0001/max(.0002,lane(x,t+.0001)-k);
      t=next>=low&&next<=high?next:.5*(low+high);
    }
    // A rare near-tangent sample can still require a few halvings.
    for(let i=0;i<20&&high-low>1e-7;i++){
      if(lane(x,t)<id)low=t;else high=t;
      t=.5*(low+high);
    }
    return t;
  }
  return {lane,at,rows,theta};
}
export const covertCommon=/* glsl */`
  #define REGISTERED_COVERT
  float covertRand(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float webNoise(vec2 p){
    vec2 i=floor(p),a=fract(p);a=a*a*(3.-2.*a);
    return mix(mix(covertRand(i),covertRand(i+vec2(1.,0)),a.x),
               mix(covertRand(i+vec2(0,1.)),covertRand(i+vec2(1.)),a.x),a.y);
  }
  float covertLane(vec2 point,float theta,float rows){
    float w=abs(point.x),t=point.y;
    float bend=w*(.407+.148*sin(theta)+(.088+.036*cos(theta*1.81))*w+.029*sin(8.41*t+theta));
    float a=t-bend*t*(1.-t)-w*(0.118-.054*w+0.037*sin(6.1*t+theta)*(1.-w));
    float flutter=w*(.24+.76*w)*(.31*sin(29.*a+theta+7.*w+sin(7.*w+9.*a))+.15*sin(69.*a+2.*theta-13.*w));
    return rows*a+theta*.44+.287*sin(29.*a+theta)+.174*sin(51.*a+1.7*theta+2.*w)+.136*w*sin(72.*a+theta+9.*w)+flutter;
  }
`;

// Keep low-frequency, registered pigment. Replace the old pre-lit barb
// texture and normal field together. Two competing grids create crosshatch
// artefacts as the camera approaches a single web.
export const broadPigment=/* glsl */`
  #ifdef USE_MAP
    vec2 unit=vMapUv*vec2(textureSize(map,0));
    float footprint=max(length(dFdx(unit)),length(dFdy(unit)));
    vec4 baseWeb=textureLod(map,vMapUv,clamp(log2(max(footprint,1.))+1.0,3.03,4.47));
    diffuseColor*=baseWeb;
  #endif
`;
export function finishCoverts(shader){
  shader.fragmentShader=covertCommon+shader.fragmentShader
    .replace('#include <map_fragment>',broadPigment)
    .replace('#include <alphatest_fragment>',`
      vec2 cells=vec2(shaftAddress.x,1.-shaftAddress.y)*vec2(18.,11.);
      float sideLength=cells.y<4.?2.:1.;
      vec2 uvCell=cells/sideLength,pad=3./(sideLength*vec2(112.,336.));
      vec2 localWeb=(fract(uvCell)-pad)/(1.-2.*pad)*vec2(2.,1.)-vec2(1.,0.);
      vec2 tileID=floor(uvCell)*sideLength;
      float exposed=1.-step(17.,cells.x)*step(10.,cells.y);
      float x=abs(localWeb.x),t=clamp(localWeb.y,0.,1.);
      float hand=localWeb.x<0.?-1.:1.;
      float key=dot(tileID,vec2(2.83,.947));
      float theta=key+hand*.849;
      float rows=max(54.,((tileID.y<4.?211.:173.)+19.*sin(theta*2.81))*featherGroom.x);
      float fl=covertLane(localWeb,theta,rows);
      // The projected distance between shafts sets the filtering scale.
      // The narrow distal and proximal branches carry different angles.
      float nearBarb=floor(fl+.5);
      float id=nearBarb;
      float salt=covertRand(vec2(id,theta));
      float seed=covertRand(vec2(key,floor(nearBarb*.25)));
      float fw=max(.0001,fwidth(fl));
      float detail=1.-smoothstep(.34,1.08,fw);
      float diffuseFibre=1.-smoothstep(.78,3.6,fw);
      float covertTip=smoothstep(.61,.98,t);
      float fringe=smoothstep(.42,1.,x);
      float wear=clamp(.86*fringe+.71*covertTip,0.,1.);
      float basal=.63+.37*smoothstep(.07,.78,t);
      float group=webNoise(vec2(.132*fl+.36*sin(x*5.+theta),x*1.61+key));
      float fibers=webNoise(vec2(.738*fl+theta,3.94*x+.08*fl));
      float stain=webNoise(vec2(t*5.6+theta,x*1.98+6.*t));
      float shade=webNoise(vec2(t*2.86+3.*key,x*2.27-.5*t));
      float vaneTone=covertRand(tileID+vec2(.21,.51));
      float mottle=webNoise(vec2(fl*.041,x*.77+key+sin(t*8.)*.42));
      float paired=webNoise(vec2(fl*.35+key,14.*x+.46*sin(14.*t)));
      float crackle=webNoise(vec2(fl*1.86+key,x*47.3+fl*.45));
      float fuzz=webNoise(vec2(fl*4.5+1.7*theta,x*83.15+.65*fl));
      float ridge=fract(fl+.5+.211*(paired-.5)+.083*(crackle-.5))-.5;
      float width=mix(.16,.39,salt)*(.71+.29*fibers);
      float barb=1.-smoothstep(.024,.038+width+.22*fw,abs(ridge));
      float lift=smoothstep(.09,.96,.37*paired+.52*fibers+.25*salt);
      float crest=barb*(.13+.51*lift+.39*salt);
      float minor=webNoise(vec2(fl*4.18,21.*x+salt*.44+2.*t));
      float branch=x*(266.+57.*sin(theta))+.42*crackle-.17*cos(12.*x+key);
      float shear=mix(.80,2.18,salt)*(.92+.29*paired);
      float direction=sign(ridge);
      float hookPhase=branch-shear*abs(ridge)*hand+salt*2.26+direction*.38-.25*fuzz;
      float filterHook=1.-smoothstep(.19,.57,fwidth(branch));
      float hook=cos(6.283185*hookPhase)*filterHook*smoothstep(.0,.27,abs(ridge));
      float root=1.-smoothstep(.005,.012+.040*(1.-t)+.5*fwidth(x),x);
      float shaft=root*(1.-smoothstep(.69,.96,t));
      float leading=1.-smoothstep(.004,.033+.48*fwidth(x),abs(x-.96));
      float rim=exposed*smoothstep(.775-.083*stain,.98, x+.030*(group-.5));
      float paleFringe=exposed*smoothstep(.775+.12*shade,.985,t+.045*(group-.5));
      float edge=(.48*leading+.74*rim)*exposed;
      float load=featherGroom.z*(.45+.55*featherMacro);
      float peeled=smoothstep(.22,.92,wear)*(.12+.76*smoothstep(.73,.99,x)+.25*covertTip);
      float rare=1.-smoothstep(.004,.18,seed);
      float gap=clamp((.08+.17*salt+.47*rare)*peeled*featherGroom.y,0.,.73);
      float breakup=mix(1.-gap,1.-smoothstep(.49-.53*gap-fw,.49-.34*gap+fw,abs(ridge)),detail);
      float frayed=clamp(1.-smoothstep(.86,.99,t)*smoothstep(.43,1.,x)*(.31+.39*group),.31,1.);
      diffuseColor.a*=mix(1.,frayed*breakup,exposed*(.32+.68*featherMacro));
      float pluck=exposed*detail;
      float core=.21*(group-.5)+.35*(mottle-.5)+.29*(stain-.5)+.35*(shade-.5)+.36*(vaneTone-.5);
      float thread=.28*(fibers-.5)+.27*(paired-.5)+.32*(crackle-.5)+.43*(minor-.5)+.21*(fuzz-.5)*filterHook
                   +.14*(crest-.15)+.21*(salt-.5)+.119*hook;
      float relief=exposed*load*(detail*(.0000037*crest+.00000010*hook+.00000083*crackle+.00000058*minor+.00000028*fuzz*filterHook)+.0000041*group+.000018*shaft);
      float glossWeb=(.425+.55*fringe)*exposed*(.14+.55*wear+.31*stain);
      float powerK=exposed*1.030*featherMacro;
      float bundle=webNoise(vec2(fl*.066+theta,x*1.23));
      float velvet=webNoise(vec2(fl*.28+theta,x*4.73));
      float cradle=webNoise(vec2(fl*.094,x*1.3+key));
      float patina=webNoise(vec2(fl*.232+4.*t,3.74*x+key+2.73*cradle));
      float terminal=pow(smoothstep(.714,.988,t),1.72);
      float margin=smoothstep(.809,.993,x);
      float breakage=smoothstep(.09,.86,.37*salt+.55*seed+.6*paired-.23*fibers);
      float openEnd=exposed*clamp(powerK*(terminal*.84+.58*margin),0.,1.);
      // A few barbs fall away from each group. The notch runs with the
      // barb rather than following a line across the whole feather.
      float lace=smoothstep(.10,.59,abs(ridge)+.21*breakage-.1*crest);
      diffuseColor.a*=1.-openEnd*min(.96, (.25+.9*breakage)*mix(.55,lace,detail));
      float depth=(basal+.027)*(.63+.13*group+.105*covertTip+.13*stain+.062*shade);
      float grey=dot(diffuseColor.rgb,vec3(.29,.54,.17));
      vec3 olive=mix(diffuseColor.rgb,grey*vec3(.99,.996,1.025),.44+.24*shade);
      vec3 pale=vec3(1.15,1.041,.884);
      diffuseColor.rgb=olive*depth*exp2(core*(.46+.53*diffuseFibre)+pluck*thread*load);
      diffuseColor.rgb+=pale*(.039*shaft+.063*edge+.037*paleFringe)*(.23+.5*stain+.55*group+.24*salt);
      float felt=(.33*(bundle-.5)+.45*(velvet-.5)+.43*(cradle-.5)+.26*(patina-.5));
      float shadowBarb=(.71*thread+.27*(salt-.5)+.37*(crest-.23))*detail;
      vec3 tint=mix(vec3(.894,.948,1.04),vec3(1.12,1.008,.87),stain);
      diffuseColor.rgb*=mix(vec3(1.),tint,clamp(powerK*.87,0.,1.))*exp2(powerK*(felt+shadowBarb-.125));
      diffuseColor.rgb+=powerK*exposed*pale*(.018*shaft+.017*wear*breakage*detail);
      float burnish=shaft*(.22+.78*stain)*smoothstep(.32,.81,mottle);
      vec3 ex=dFdx(-vViewPosition),ey=dFdy(-vViewPosition);
      vec3 tangentWeb=normalize(dFdy(fl)*ex-dFdx(fl)*ey+vec3(1.e-12));
      #include <alphatest_fragment>
    `)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 gu=cross(ey,normal),gv=cross(normal,ex);
      float jacobian=dot(ex,gu);
      vec3 dd=sign(jacobian)*(dFdx(relief)*gu+dFdy(relief)*gv);
      normal=normalize(max(1.e-16,abs(jacobian))*normal-dd);
    `)
    .replace('#include <opaque_fragment>',`
      vec3 eyeWeb=normalize(vViewPosition);
      #if NUM_DIR_LIGHTS > 0
        vec3 halfWeb=normalize(eyeWeb+directionalLights[0].direction);
      #else
        vec3 halfWeb=eyeWeb;
      #endif
      float aniso=pow(max(0.,1.-pow(abs(dot(tangentWeb,halfWeb)),2.)),8.);
      float sweep=pow(max(0.,1.-abs(dot(eyeWeb,normal))),2.);
      outgoingLight+=vec3(.072,.065,.056)*clamp(dot(reflectedLight.directDiffuse,vec3(1.4,2.9,.6)),.12,1.)*glossWeb*(.19+.74*aniso+.29*sweep+.78*burnish);
      #include <opaque_fragment>
    `);
}
