import {billFringe} from './bill-fringe.js';
import {MathUtils} from 'three';

const {smoothstep}=MathUtils;
const {PI,sin,cos,exp,hypot,min}=Math;

// Use the same surface chart as source/bill_detail.py. The GLB loader
// reverses V and the 0 edge lies on the animal's right. These distances
// are shared by the recessed aperture, its upper hood and the dark lumen.
function bore(t,u){
  const left=u>.5;
  const a=t-(left?.389:.382);
  const arch=min(u,1-u)-(left?.214:.208)-(left?.36:.37)*a;
  return hypot(a/(left?.049:.052),arch/(left?.048:.051));
}

function sculpt(geometry,upper,shell){
  const g=geometry.clone();
  const {uv,position:p}=g.attributes;
  for(let i=0;i<p.count;i++){
    const u=uv.getX(i),t=1-uv.getY(i),a=PI*u;
    const rim=sin(a),window=smoothstep(t,.10,.38)*(1-smoothstep(t,.45,.85));
    const curve=smoothstep(t,.27,.65)*(1-smoothstep(t,.65,.909));
    // Advance the narial saddle slightly into clear air. The palate and
    // floor share the same displacement all along their cutting margins.
    let x=p.getX(i)*1000-.66*window;
    let y=p.getY(i)*1000+.118*curve;
    let z=p.getZ(i)*1000*(1-.057*window);
    if(shell){
      const q=upper?bore(t,u):20;
      const lip=exp(-(((q-1.11)/.27)**2));
      const pit=exp(-((q/.77)**3));
      const hood=smoothstep(min(u,1-u),.19,.25);
      const ridge=exp(-(((u-.5)/.091)**2));
      const growth=.0016*sin(24*a+1.7*sin(15*t)+.43*cos(11*a))+.00078*cos(47*a+8*t);
      const radial=lip*(.041+.061*hood)-.133*pit
        +window*(upper?.088*ridge:0)+growth*smoothstep(t,.15,.42)*(1-smoothstep(t,.77,.92));
      y+=(upper?1:-1)*rim*(radial+(upper?.135:.039)*curve);
      z-=cos(a)*radial*smoothstep(rim,0,.14);
    }
    p.setXYZ(i,x*.001,y*.001,z*.001);
  }
  // The packed GLB normals are signed 16-bit. Accumulating cross products
  // over 30-micron faces there would round them all the way down to zero.
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  if(g.attributes.tangent){
    g.deleteAttribute('tangent');
    g.computeTangents();
  }
  g.computeBoundingSphere();
  return g;
}

const optics=`
  float hornHash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float hornNoise(vec2 p){
    vec2 f=fract(p),i=floor(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hornHash(i),hornHash(i+vec2(1,0)),f.x),
               mix(hornHash(i+vec2(0,1)),hornHash(i+1.),f.x),f.y);
  }
`;

function keratin(original,upper){
  const m=original.clone();
  m.normalScale.setScalar(.33);
  m.customProgramCacheKey=()=>upper?'bill-dorsal-v1':'bill-ventral-v1';
  m.onBeforeCompile=s=>{
    s.fragmentShader=optics+s.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 bill=vec2(vMapUv.x,1.-vMapUv.y);
        float upperHorn=${upper?'1.':'0.'};
        float other=step(.5,bill.x);
        float arch=min(bill.x,1.-bill.x);
        float axial=bill.y;
        float start=axial-mix(.382,.389,other);
        float q=length(vec2(start/mix(.052,.049,other),
           (arch-mix(.208,.214,other)-mix(.37,.36,other)*start)/mix(.051,.048,other)));
        float nostril=upperHorn*(1.-smoothstep(.45,1.01,q));
        float nostrilRim=upperHorn*exp(-pow(abs(q-1.08)*4.4,2.));
        float wear=smoothstep(.57,.95,axial);
        float crown=smoothstep(.23,.48,arch);
        vec2 run=vec2(bill.x*7.1,axial*14.86);
        float footprint=max(length(dFdx(run)),length(dFdy(run)));
        float resolved=1.-smoothstep(.084,.31,footprint);
        float grain=hornNoise(run*vec2(13.,.86))-.5;
        float ripple=hornNoise(run*vec2(25.,2.6)+.29*grain)-.5;
        float pits=hornNoise(run*vec2(15.7,12.9));
        float frost=hornNoise(run*vec2(2.,1.05)+.12*grain);
        float molt=hornNoise(run*vec2(2.9,5.7)+.26*frost);
        float scuff=smoothstep(.57,.81,frost*.57+.38*molt+.29*grain+.12*ripple+.11*(pits-.5));
        float point=smoothstep(.87,.993,axial);
        float rimWidth=(.026+.007*grain)*(1.+wear*.75);
        float edgeWidth=max(.006,.63*fwidth(arch));
        float blade=(1.-smoothstep(rimWidth*.38,rimWidth+edgeWidth,arch))*
                    min(1.,rimWidth/max(edgeWidth,.003));
        float furrow=resolved*(.63*grain+.47*ripple+.26*(pits-.5));
        float spot=resolved*smoothstep(.77,.92,pits+.07*grain);
        vec3 dry=vec3(.026,.023,.020)+upperHorn*vec3(.001,.004,.010);
        vec3 base=mix(dry,diffuseColor.rgb,.45);
        base*=.77+.25*crown+.24*frost+.61*furrow-.24*spot;
        base+=vec3(.057,.048,.030)*(.54*scuff+.21*point+.51*nostrilRim);
        base=mix(base,vec3(.121,.081,.046)*(.51+.57*molt+.29*furrow),blade*.79);
        diffuseColor.rgb=base*(1.-.957*nostril);
        float finishHorn=clamp(.424+.089*molt-.066*crown+.117*furrow
                         -.092*scuff-.073*blade+.39*nostril+.08*spot,.29,.89);
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=finishHorn;
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        // Tangents travel round the arch, bitangents along the growth axis.
        #ifdef USE_TANGENT
          normal=normalize(normal+resolved*(normalize(vTangent)*(.142*ripple+.093*grain)
                     +normalize(vBitangent)*(.058*(pits-.5)+.036*(molt-.5))));
        #endif
      `).replace('#include <lights_physical_fragment>',`
        #include <lights_physical_fragment>
        material.specularColor*=(.74+.27*wear-.13*spot)*(1.-.95*nostril);
      `).replace('#include <opaque_fragment>',`
        outgoingLight*=1.-.77*nostril;
        #include <opaque_fragment>
      `);
  };
  return m;
}

export function finishBill(model){
  const restore=[];
  model.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    const fringe=m.name==='Face_|_rictal_bristles';
    if(!fringe&&!/^Bill_\|_(upper|lower)_rhamphotheca/.test(m.name))return;
    const upper=m.name.includes('upper'), shell=m.material.name.endsWith('keratin');
    const {geometry,material}=m;
    if(fringe)billFringe(m);
    else{
      m.geometry=sculpt(geometry,upper,shell);
      if(shell)m.material=keratin(material,upper);
      else{
        m.material=material.clone();
        m.material.color.set(upper?'#492a22':'#522f26');
        m.material.roughness=.41;
        m.material.customProgramCacheKey=()=>'oral-floor-v1';
        m.material.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec2 oralUV;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\n oralUV=uv;');
          shader.fragmentShader='varying vec2 oralUV;\n'+optics+shader.fragmentShader.replace(
            '#include <color_fragment>',`
            #include <color_fragment>
            float s=abs(oralUV.x*2.-1.);
            float folds=hornNoise(oralUV*vec2(32.,7.));
            float saliva=hornNoise(oralUV*vec2(86.,115.));
            float lining=smoothstep(.49,.65,1.-oralUV.y);
            diffuseColor.rgb*=.39+.4*lining+.26*folds+.19*saliva+.13*s;
            diffuseColor.rgb+=vec3(.038,.014,.009)*smoothstep(.63,.87,folds)*saliva;
          `);
        };
      }
    }
    restore.push(()=>{
      m.geometry.dispose();m.material.dispose();
      Object.assign(m,{geometry,material});
    });
  });
  return ()=>restore.forEach(reset=>reset());
}
