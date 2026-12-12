import {CanvasTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, Vector3} from 'three';
import {registerFlightWeb} from './flight-web.js';
import optical from './feather-light.json' with {type:'json'};

export function makeTransportTable(){
  const {width,height,rgba16}=optical;
  const data=Uint16Array.from(rgba16,u=>DataUtils.toHalfFloat(u/65535));
  const texture=new DataTexture(data,width,height,RGBAFormat,HalfFloatType);
  texture.name='Keratin · angular transmission and straight-through energy';
  texture.magFilter=texture.minFilter=LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Cylindrical layers of defocused foliage at two depths. Coordinates wrap at
// +/- pi. The projected blur circles stay in world space as the lens moves.
export function woodlandTexture() {
  let state = 9032026;
  const random = () => ((state = Math.imul(state,1664525)+1013904223 >>> 0) / 4294967296);
  const canvas=document.createElement('canvas');
  const w=canvas.width=3072, h=canvas.height=w/2;
  const ctx=canvas.getContext('2d',{alpha:false});
  const wash=ctx.createLinearGradient(0,0,0,h);
  for(const [stop,col] of [[0,'#fff1bd'],[.32,'#999963'],[.53,'#626036'],[.71,'#69633c'],[1,'#302c1e']])
    wash.addColorStop(stop,col);
  ctx.fillStyle=wash; ctx.fillRect(0,0,w,h);
  function blur(x,y,r,color,alpha,soft=.65) {
    if(y+r<0 || y-r>h)return;
    x=((x%w)+w)%w;
    ctx.globalAlpha=alpha;
    function dab(x){
      const g=ctx.createRadialGradient(x,y,r*(1-soft),x,y,r);
      g.addColorStop(0,color);g.addColorStop(.9,color+'12');g.addColorStop(1,color+'00');
      ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    dab(x); if(x<r)dab(x+w); if(x+r>w)dab(x-w);
  }
  const palette=['#89933a','#423828','#b2ad53','#3a461f','#82623e','#4b5726','#9d9d4e','#676440','#483521'];
  for(let i=0;i<385;i++)blur(random()*w,random()*h,90+random()*225,palette[Math.floor(random()*palette.length)],.24+random()*.45,.94);
  // Sun-softened trunks and fine tangles. Each limb tapers towards the canopy.
  for(let i=0;i<17;i++){
    const base=w*random(), lean=(random()-.5)*450, phase=random()*6.28, width=22+66*random();
    for(let j=0;j<100;j++){
      let y=h*(.87-.0077*j),x=base+lean*j*.01+Math.sin(phase+j*.05)*35;
      blur(x,y,width*(1.4-.006*j),'#35261b',.18,.85);
      if(j%25===0){
        const angle=(random()<.5?1:-1)*(.4+random()*.7);
        for(let k=0;k<40;k++)blur(x+k*6*angle,y-k*5,42-k*.51,'#201f15',.125,.92);
      }
    }
  }
  for(let i=0;i<145;i++){
    const x=random()*w,y=(.22+random()*.52)*h,r=14+random()*36;
    const warm=random()>.42;
    blur(x,y,r*3.4,warm?'#ffcf7c':'#ccd262',.09+random()*.34,.99);
    for(let k=0;k<8;k++) {
      const dx=(random()+random()-1)*r*4,dy=(random()+random()-1)*r*4;
      const bright=random()>.74;
      const col=bright ? (warm?'#fff4c6':'#fffac5') : palette[Math.floor(random()*palette.length)];
      blur(x+dx,y+dy,r*(.6+random()*.56),col,bright?.11+random()*.43:.25+random()*.35,.21+random()*.47);
    }
  }
  const texture=new CanvasTexture(canvas);
  texture.name='Sunlit canopy • generated aperture discs';
  texture.colorSpace=SRGBColorSpace; texture.wrapS=RepeatWrapping;
  return texture;
}

// Same chart as source/remex_finish.py. Recover the local rachis, web
// and tip on each remex. Taper the grain above the pixel Nyquist limit.
// The pale edge still responds to angle when its fibres are subpixel.
const remexWeb = `
  #ifdef USE_MAP
    vec2 webGrid=vec2(vMapUv.x,1.-vMapUv.y)*vec2(8.,5.);
    vec2 localWeb=clamp((fract(webGrid)*vec2(112.,160.)-3.)/vec2(106.,154.),0.,1.);
    float alongWeb=localWeb.y;
    float vaneX=localWeb.x*2.-1.;
    float edge=abs(vaneX);
    float featherSeed=dot(floor(webGrid),vec2(41.81,13.69));
    float wear=sin(featherSeed+alongWeb*26.)*.5+.5;
    float cleft=55.*alongWeb-2.65*pow(edge,1.29)+.17*vaneX+.15*wear;
    float strands=sin(6.283185*cleft+featherSeed)*(1.-smoothstep(.21,.5,fwidth(cleft)));
    float tip=smoothstep(.72,.998,alongWeb);
    float rim=smoothstep(.58,1.,edge)*(.61+.39*wear);
    float shaft=1.-smoothstep(.008,.044+.46*fwidth(vaneX),edge);
    float margin=clamp(.18+rim*.85+tip*.56,0.,1.);
    outgoingLight*=vec3(.99,1.045,1.10) * (.89+.22*rim+.15*shaft*(1.-tip)+.064*strands);
    // Recover unscattered holes separately from the softer, redder
    // multiple-scatter component. Thin worn edges lose optical depth.
    float thickness=clamp(.89+.19*shaft-.42*margin-.16*tip+.024*strands,.08,1.);
    vec4 energy=texture2D(remexTransmission,vec2(veil,thickness));
    vec3 broad=max(vec3(0.),energy.rgb-energy.aaa);
    vec3 fibres=broad*(.44+.56*veil)+energy.aaa*(.12+.78*forwardScatter);
    transmission=transmission*.26 + vec3(1.,.85,.57)*fibres*(.58*veil+.14*litEdge);
    transmission+=vec3(.048,.031,.015)*margin*(.21+.79*veil);
    outgoingLight*=.96+.09*rim;
  #endif
`;

// A second lobe of forward-scattered light along thin pennaceous edges.
// Use the skinned normals and the key's world direction to avoid painted-on
// highlights when a wing turns over. Micro-relief is already in the vane atlas.
export function lightFeathers(model){
  const selected=new Set();
  const lightTable=makeTransportTable();
  const globe=model.getObjectByName('GlobeL');
  const socket=new Vector3();
  if(globe)model.worldToLocal(globe.getWorldPosition(socket)).multiplyScalar(1000);
  socket.z=Math.abs(socket.z);
  model.traverse(mesh=>{
    if(!mesh.isMesh || !/^(Contour_|Ventral_|Facial_|Continuous_|Lores_|Orbital_|Folded_|Leg_plumage|Tail_junction|Alulae|Greater_|Median_|Flight_feather|Open_wing|Primaries|Secondaries|Rectrices|Scapular_|Wing_junction)/.test(mesh.name))return;
    const m=mesh.material;
    if(!m?.isMeshStandardMaterial || selected.has(m))return;
    selected.add(m);
    const charted=registerFlightWeb(mesh);
    const underfold=mesh.name==='Folded_scapulars_|_mantle_fringe';
    const upper=/^(Greater_|Median_|Open_wing|Alulae|Scapular_|Wing_junction)/.test(mesh.name);
    const remex=/^(Greater_|Median_|Primaries|Secondaries|Rectrices|Open_wing|Alulae)/.test(mesh.name);
    const individual=m.name==='Remiges | individual adult vane pigment';
    if(individual){
      for(const texture of [m.map,m.normalMap])if(texture)texture.anisotropy=8;
    }
    const prior=m.onBeforeCompile.bind(m), cache=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>cache+'-field-sun-'+Number(remex)+'-'+Number(individual)+'-'+Number(upper)+'-'+Number(charted)+'-'+Number(underfold);
    m.onBeforeCompile=(shader,renderer)=>{
      prior(shader,renderer);
      if(individual||charted){
        shader.uniforms.remexTransmission={value:lightTable};
        shader.fragmentShader='uniform sampler2D remexTransmission;\n'+shader.fragmentShader;
      }
      shader.uniforms.socketCentre={value:socket};
      shader.vertexShader='varying vec3 restFeather;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrestFeather=position*1000.;');
      shader.fragmentShader='varying vec3 restFeather; uniform vec3 socketCentre;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 skyVec = normalize(mat3(viewMatrix)*vec3(-0.63,0.82,-1.0));
        vec3 viewDir = normalize(vViewPosition);
        float forwardScatter = pow(max(0.,dot(-viewDir,skyVec)),2.);
        float litEdge = pow(1.-clamp(abs(dot(normal,viewDir)),0.,1.),2.6);
        float veil = max(0.,dot(-normal,skyVec));
        float softSun = ${remex?'0.29':'0.032'}*veil*veil + litEdge * ${remex?'0.28':'0.24'};
        vec3 transmission = vec3(1.,.70,.34) * (0.09+sqrt(max(diffuseColor.rgb,vec3(0.)))) * softSun;
        ${charted?`
        float webShaft=fwShaft(fwCoord),webRim=fwMargin(fwCoord);
        float webDepth=fwOpticalDepth(fwCoord,webShaft,webRim);
        float webBack=veil*(1.-.98*fwClosed);
        ${individual?`
        vec4 webTransmission=texture2D(remexTransmission,vec2(webBack,webDepth));
        transmission=webTransmission.rgb*vec3(.96,.83,.67)*webBack*(1.-.82*webShaft);
        `:'transmission*=.32;'}
        `:individual?remexWeb:''}

        // Feather occlusion stays registered to the lid in the rest mesh.
        vec3 fromSocket=vec3(restFeather.xy,abs(restFeather.z))-socketCentre;
        float socketDistance=length(fromSocket*vec3(.89,1.,.86));
        float nearEye=1.-smoothstep(2.91,5.45,socketDistance);
        // Phase the narrow warm edge out on the shaded belly where fine
        // barb normal changes otherwise appear as sparkling grains.
        float crownHeight=smoothstep(28.,73.,restFeather.y);
        float warmRim=.28+.72*crownHeight;
        outgoingLight+=transmission*(.30+1.32*forwardScatter)*
          ${remex?'1.':'warmRim'};
        float russet=smoothstep(.09,.34,(outgoingLight.r-outgoingLight.g)/max(.045,outgoingLight.r+outgoingLight.g));
        outgoingLight*=mix(vec3(1.082,1.,.905),vec3(1.12,.92,.85),russet);
        outgoingLight*=1.-.39*nearEye;
        // A grazed rim of lit tips across the crown and back. Occlude
        // the underside by measuring elevation in the original tract.
        float dorsal=smoothstep(41.,83.,restFeather.y);
        float rimSun=smoothstep(-.12,.72,dot(normal,skyVec));
        outgoingLight+=vec3(1.,.74,.36)*litEdge*rimSun*dorsal*
          (.25+1.42*forwardScatter)*(.32+sqrt(max(diffuseColor.rgb,vec3(0.))));
        ${underfold?`outgoingLight*=mix(vec3(.176,.17,.17),vec3(.54,.54,.55),vMantle.y*(.64+.36*abs(vMantle.x)));`:''}
        ${upper?`
        float supportY=dot(outgoingLight,vec3(.3,.51,.19));
        outgoingLight=mix(outgoingLight,vec3(supportY)*vec3(1.082,1.01,.936),.50);
        outgoingLight*=vec3(.948,.956,.946);
        `:''}
        #include <opaque_fragment>
      `);
    };
  });
  return ()=>lightTable.dispose();
}

// Tracking stays in a moving, bird-relative frame, with no discontinuity
// when heading crosses -pi. Free orbit takes over on user input.
export function trailCamera() {
  const arm=new Vector3();
  let yaw=0,roll=0;
  return function frame(camera,controls,actor,state,flight,dt){
    if (!flight || !state || flight.manualDolly || flight.manualOrbit || flight.prep>0)return;
    const powered=state.key==='cruise' && !state.compact;
    const t=powered?state.elapsed/state.duration:0;
    const heading=actor.rotation.y;
    const delta=heading-yaw;
    yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*12));
    // Allow an oblique view over the shoulders on the bank, then settle
    // back into side profile for the foot reach.
    const arc=Math.sin(Math.PI*t);
    const angle=yaw-.48+1.07*arc*Math.sin(2*Math.PI*t-1.68);
    const targetRoll=powered?.28*(actor.children[0]?.rotation.x||0):0;
    roll+=(targetRoll-roll)*(1-Math.exp(-dt*9));
    const elevation=.18+.23*arc*arc+roll;
    arm.set(Math.sin(angle),elevation,Math.cos(angle)).normalize();
    const radius=flight.distance*(1+.035*arc);
    const follow = flight.locked ? 1 : 1-Math.exp(-dt*11);
    camera.position.lerp(arm.multiplyScalar(radius).add(controls.target),follow);
    if(camera.position.distanceToSquared(arm)<.000002) flight.locked=true;
  };
}
