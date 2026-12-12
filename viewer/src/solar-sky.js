// The sky and vanes share one source at infinity, in live and offline views.
export function createSolarSky(scene,direction){
  const sky=scene.getObjectByName('Defocused woodland')?.material;
  // Image decode and the GLB can finish in either order on cold startup.
  if(!sky){
    let bind;
    return s=>{
      if(!bind&&scene.getObjectByName('Defocused woodland'))bind=createSolarSky(scene,direction);
      bind?.(s);
    };
  }
  const uniforms=sky.uniforms;
  uniforms.solarRay={value:direction};
  uniforms.solarGain={value:0};
  sky.fragmentShader='uniform vec3 solarRay;uniform float solarGain,airStrength;uniform sampler2D groveAir;\n'+sky.fragmentShader.replace(
    'gl_FragColor = vec4(background, 1.);',`
      // A collimated source stays at infinity while the trees move.
      float a=distance(d,solarRay);
      float openSky=smoothstep(.1,.51,dot(background,vec3(.29,.62,.09)));
      float disc=1.-smoothstep(.00465,.012,a);
      float corona=.134*exp(-a*19.)+.043*exp(-a*3.4);
      float spot=pow(openSky,2.);
      vec3 beam=vec3(1.,.694,.36)*solarGain*((.31+.69*spot)*corona+disc*.94);
      // Expose for transmitted highlights. Deep forest shade still
      // carries local colour and soft out-of-focus leaf apertures.
      vec3 shadeGrade=vec3(.0042,.0045,.0051)+pow(max(background,vec3(0.)),vec3(3.3))*vec3(.192,.090,.052);
      vec3 upper=vec3(.039,.019,.004)*pow(max(0.,d.y),4.)*spot;
      background=mix(background,shadeGrade+upper,pow(solarGain,.69));
      if(airStrength>.00001&&groveRadius>0.){
        // The occluders at the far end of a shaft are as defocused
        // as the trees themselves. Integrate them through the same iris.
        vec2 q=gl_FragCoord.xy/groveView;
        vec2 da=groveRadius*vec2(groveView.y/groveView.x,1.);
        float level=max(1.,log2(float(textureSize(groveAir,0).y)*groveRadius*.77));
        vec2 fog=textureLod(groveAir,q,level).rg*2.;
        vec2 spoke=vec2(.98,.2);
        for(int j=0;j<7;j++){
          fog+=textureLod(groveAir,q+.86*spoke*da,level).rg;
          spoke=mat2(.62349,.78183,-.78183,.62349)*spoke;
        }
        fog/=9.;
        float phase=exp(-3.36*a);
        float beamPath=pow(clamp(fog.r/max(.045,fog.g),0.,1.),2.4)*fog.g;
        vec3 airborne=vec3(1.,.625,.317)*airStrength*(.0032*fog.g+.098*phase*beamPath);
        background+=airborne;
      }
      gl_FragColor=vec4(background+beam,1.);
    `);
  sky.needsUpdate=true;
  return function setSun(s){
    uniforms.solarGain.value=s.glint;
    uniforms.airStrength.value=s.glint;
    uniforms.solarRay.value=s.direction;
  };
}
