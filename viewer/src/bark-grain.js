// Longitudinal, intermittent ridges on the silhouette. The two foot sweeps
// stay cylindrical to within 30 microns. x is in metres, a in radians.
export function barkRelief(x,a) {
  const {sin,cos,abs,min,max}=Math;
  const free=min(1,max(0,(min(abs(x),abs(x+.105))-.014)/.014));
  const twist=a+.026*sin(68*x+3*a)+.011*cos(178*x-6*a);
  const ridge=.52*sin(11*twist+26*x)+.29*cos(17*twist-37*x)+.19*sin(26*twist+82*x);
  return (.000029+.000284*free*free*(3-2*free))*ridge;
}

// Keep the willow scans for local colour and grain. The chart follows the
// loft of each timber, so fine splits stay fixed through the entire orbit.
export function weathering(material,nearPost=false){
  material.customProgramCacheKey=()=>nearPost?'willow-crown-v2':'willow-rail-v2';
  material.onBeforeCompile=shader=>{
    const vary='varying vec3 timberPoint; varying vec2 timberUV;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n timberPoint=position; timberUV=uv;');
    shader.fragmentShader=vary+`
      float willowRand(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float willowNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(willowRand(i),willowRand(i+vec2(1,0)),f.x),
                   mix(willowRand(i+vec2(0,1)),willowRand(i+1.),f.x),f.y);
      }
      // Distance between the two nearest growth centres. Each long
      // plate has an independent shade and a raised, drying edge.
      vec2 barkPlates(vec2 uv){
        vec2 cell=floor(uv),p=fract(uv);
        float first=10.,second=10.,tone=.5;
        for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
          vec2 offset=vec2(x,y),id=cell+offset;
          vec2 d=offset+.105+.79*vec2(willowRand(id),willowRand(id+27.3))-p;
          float r=dot(d,d);
          if(r<first){ second=first;first=r;tone=willowRand(id-21.); }
          else second=min(second,r);
        }
        return vec2(sqrt(second)-sqrt(first),tone);
      }
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 mm=timberUV*vec2(115.,128.);
      float footprint=max(length(dFdx(mm)),length(dFdy(mm)));
      float fine=1.-smoothstep(.047,.24,footprint);
      float med=1.-smoothstep(.28,1.35,footprint);
      vec2 flow=mm;
      float knot=willowNoise(mm*vec2(.24,.13));
      flow.x+=1.54*(willowNoise(mm*vec2(.135,.073))-.5)+.56*(knot-.5);
      flow+=.185*(willowNoise(mm*vec2(2.9,1.24))-.5)+.072*(willowNoise(mm*7.6)-.5);
      flow.y+=1.87*knot+1.1*willowNoise(mm*.49);
      vec2 plates=barkPlates(flow*vec2(.32,.057));
      float splinter=willowNoise(flow*vec2(2.6,.26));
      float line=willowNoise(flow*vec2(9.6,1.7));
      float dust=willowNoise(mm*15.81);
      float tooth=mix(.5, .53*line+.47*dust,fine);
      float pores=fine*smoothstep(.73,.91,dust);
      float width=.022+.09*splinter;
      float split=(1.-smoothstep(.002,width+.46*footprint,plates.x))*med;
      float lip=(1.-smoothstep(width,width+.104,plates.x))*med*(1.-split);
      float fibrous=med*smoothstep(.62,.87,splinter+.18*(line-.5));
      float lifted=(plates.y-.5)*med;
      vec3 aged=diffuseColor.rgb;
      #ifdef USE_MAP
        vec3 flake=texture2D(map,vMapUv*vec2(3.54,2.67)+vec2(.17,.628)).rgb;
        aged*=mix(vec3(1.),clamp(.55+flake*2.55,.59,1.8),.67*med);
      #endif
      aged*=1.03+.46*lifted+.25*lip-.29*fibrous+.84*(tooth-.5);
      aged*=1.-.64*split-.18*pores;
      float patina=${nearPost?'(.12+.35*smoothstep(.005,.019,.022-timberPoint.y))':'1.'};
      float colony=.58*willowNoise(mm*.092)+.25*knot+.17*willowNoise(mm*.93);
      float moss=patina*smoothstep(.565,.758,colony+.057*split+.125*(tooth-.5));
      vec3 mossHue=mix(vec3(.032,.039,.011),vec3(.123,.156,.039),tooth);
      aged=mix(aged,mossHue*(.48+.74*splinter),moss*.71);
      float bloom=.59*willowNoise(mm*.29+10.)+.24*willowNoise(mm*1.17)+.17*tooth;
      float lobe=med*patina*smoothstep(.703,.767,bloom);
      float frill=lobe*(1.-smoothstep(.754,.80,bloom));
      aged=mix(aged,vec3(.246,.281,.189)*(.28+tooth+.54*frill),.79*lobe);
      diffuseColor.rgb=aged;
      float barkHeight=(.059*lip-.146*split-.042*fibrous+.085*lifted
        +.074*med*(knot-.5)+.042*(tooth-.5)-.010*pores+.032*lobe+.016*frill)*.001;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+.13*moss-.18*lip+.13*(tooth-.5),.62,.99);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 woodDx=dFdx(-vViewPosition),woodDy=dFdy(-vViewPosition);
      vec3 ax=cross(woodDy,normal),ay=cross(normal,woodDx);
      float jac=dot(woodDx,ax)*faceDirection;
      vec3 slope=sign(jac)*(dFdx(barkHeight)*ax+dFdy(barkHeight)*ay);
      vec3 perturbed=max(abs(jac),1.e-13)*normal-slope;
      float slope2=dot(perturbed,perturbed);
      if(slope2>1.e-30&&slope2<1.e8)normal=perturbed*inversesqrt(slope2);
      if(any(isnan(normal))||any(isinf(normal))||dot(normal,normal)<.08)normal=nonPerturbedNormal;
    `);
  };
}
