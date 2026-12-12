// Each membrane has its own skinned cap and a narrow strip at its free edge.
// The exported vertical UV runs *away* from the free edge (glTF flips V).
export function shadeLids(model) {
  const finished = new Set();
  model.traverse(mesh => {
    const mat = mesh.material;
    if (!mat || finished.has(mat)) return;
    finished.add(mat);
    if (mat.name === 'Eye | orbital skin') {
      mat.color.setRGB(.051, .032, .023);
      mat.roughness = .65;
    }
    if (mat.name === 'Eye | tear margin') {
      mat.color.setRGB(.052, .033, .027);
      mat.roughness = .26;
    }
    if (mat.name !== 'Eye | nictitating membrane' && mat.name !== 'Eye | nictitans leading edge') return;
    const edge = mat.name.endsWith('edge');
    const prior = mat.onBeforeCompile.bind(mat);
    const key = mat.customProgramCacheKey();
    mat.opacity = edge ? .58 : .41;
    mat.roughness = edge ? .29 : .38;
    mat.color.setRGB(.103,.111,.118);
    mat.customProgramCacheKey = () => key + '-folded-nictitans-' + edge;
    mat.onBeforeCompile = (shader, renderer) => {
      prior(shader, renderer);
      shader.vertexShader = 'varying vec2 veilUV;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nveilUV = uv;');
      shader.fragmentShader = 'varying vec2 veilUV;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>', `
          #include <color_fragment>
          float edgeDistance = max(0.,veilUV.y-1./47.);
          float marginalFold = exp(-edgeDistance*13.);
          // Subtle streaks follow the moving tissue rather than screen space.
          float line = 154.*veilUV.x + 6.*sin(13.*veilUV.y + veilUV.x*12.);
          float grain = (.023*sin(line) + .011*sin(2.71*line)) * (1.-smoothstep(.5,2.,fwidth(line)));
          float thickness = .78 + grain + .30*marginalFold
                            + .18*smoothstep(.11,.30,abs(veilUV.x-.50));
          diffuseColor.rgb *= mix(vec3(.93,.99,1.02),vec3(1.26,1.08,.89),marginalFold) * thickness;
          diffuseColor.a *= thickness;
        `);
    };
  });
}

// Retain a round pupil. The iris plane, maximum excursion, rates and light
// scale are visual parameters, separate from measured iris diameter.
export function pupilRadiusMM(radius, irradiance, elapsed) {
  const target = 1.46 - .31 * Math.min(1, Math.max(0, irradiance));
  if (radius == null || elapsed < 0) return target;
  const response = target < radius ? .085 : .23;
  return target + (radius - target)*Math.exp(-elapsed/response);
}

export const corneaUniforms = `varying vec3 eyeWorldPoint;
  uniform vec3 eyeCenter, irisAxis, irisTangent, irisUp;
  uniform mat3 socketFrame, veilFrame;
  uniform vec3 daylightDirection, rimDirection, keyColour, rimColour;
  uniform float daylightStrength, rimStrength, probeWeight, pupilRadius;
  uniform float skylightWeight;
  uniform sampler2D irisPigment, lidContour, skylight;
  uniform samplerCube corneaHabitat;

  // Convolve each circular source with the angular footprint of a pixel
  // in the reflected image. The tiny core then spans neighbouring samples
  // on distant birds, without changing its direction or the eye geometry.
  float corneaGlint(float alignment,float variance,float footprint) {
    float spread=variance+footprint;
    return sqrt(variance/spread)*exp((alignment-1.)/spread);
  }

  // Same sky chart as the near woodland layer. Start the ray at the eye
  // so that moving between perches changes the reflected branch pattern.
  vec3 reflectedCanopy(vec3 direction) {
    vec3 origin=eyeCenter/9.4;
    float p=dot(origin,direction);
    vec3 ray=normalize(origin+direction*(sqrt(max(.001,1.-dot(origin,origin)+p*p))-p));
    vec2 uv=vec2(atan(ray.z,ray.x+1.e-7)*.159154943+.388,asin(clamp(ray.y,-1.,1.))*.318309886+.495);
    vec2 du=dFdx(uv),dv=dFdy(uv);
    du.x-=round(du.x);
    dv.x-=round(dv.x);
    vec3 trees=textureGrad(skylight,uv,du,dv).rgb;
    return mix(vec3(.23,.24,.18),trees,skylightWeight);
  }
`;

export const refractedIris = `
  vec3 incident = normalize(eyeWorldPoint-cameraPosition);
  vec3 shell = (eyeWorldPoint-eyeCenter)*1000.; // millimetres
  vec3 radial = normalize(shell);
  // Use the derivative of the shallow, aspherical corneal rise in
  // eye_detail.py. A radial normal alone treats the globe as a glass ball.
  float polarCos = clamp(dot(radial,irisAxis),-1.,1.);
  float phi = acos(polarCos)/.89;
  float slope = .224/.89*phi*phi*phi*exp(-phi*phi*phi*phi);
  vec3 away = (radial*polarCos-irisAxis)*inversesqrt(max(.0001,1.-polarCos*polarCos));
  vec3 corneaNormal = normalize(radial+away*(slope/2.74));
  vec3 inside = refract(incident,corneaNormal,1./1.336);
  float travel = max(0.,(dot(shell,irisAxis)-1.27)/max(.16,-dot(inside,irisAxis)));
  vec3 irisPoint = shell+inside*travel;
  vec2 disc = vec2(dot(irisPoint,irisTangent),dot(irisPoint,irisUp));
  float r = length(disc);
  float angle = atan(disc.y,disc.x+1.e-7)/6.2831853+.5;
  // The dark limbus stays put as the radial stroma bunches or stretches
  // around the pupil. Use seam-safe derivatives for its tiny fibrous detail.
  float outer = 2.395;
  vec2 polarUV = vec2(angle,1.-clamp((r-pupilRadius)/(outer-pupilRadius),0.,1.));
  vec2 dx = dFdx(polarUV), dy = dFdy(polarUV);
  dx.x -= round(dx.x);
  dy.x -= round(dy.x);
  vec3 pigment = textureGrad(irisPigment,polarUV,dx,dy).rgb;
  float aa = clamp(.68*fwidth(r),.021,.18);
  float annulus = smoothstep(pupilRadius-aa,pupilRadius+aa,r)
                  * (1.-smoothstep(outer-.27-aa,outer+aa,r));
  // Preserve the original radial fibre pigment through the collar and
  // fade its contrast as the fibres become smaller than a pixel.
  float collar=exp(-pow(abs((r-pupilRadius)/(outer-pupilRadius)-.31)*9.,2.));
  vec3 stroma = vec3(.009,.0038,.0017)+pigment*vec3(.625,.684,.675);
  float theta=angle*6.283185;
  float flex=polarUV.y+.066*sin(theta*14.+polarUV.y*.8);
  float filaments=cos(167.*theta-2.67*flex)+.65*cos(227.*theta+2.5*flex);
  float localFibre=.129*filaments*(1.-smoothstep(.10,1.24,abs(dx.x)+abs(dy.x)));
  float fibresHere=1.-smoothstep(.00076,.00371,abs(dx.x)+abs(dy.x));
  float grain=.072*sin(74.*flex+sin(theta*31.+5.*flex))*(1.-smoothstep(.012,.047,fwidth(flex)));
  stroma *= 1.+.164*collar+localFibre*fibresHere+grain;
  diffuseColor.rgb = mix(vec3(.0013,.0011,.00135),stroma,annulus);

  // The palpebral crease is fixed to the head, independent of gaze.
  vec3 socket = shell * socketFrame;
  float az = atan(socket.y,socket.x+1.e-7)/6.2831853;
  vec2 code = texture2D(lidContour,vec2(az+.5/float(textureSize(lidContour,0).x),.5)).rg;
  float gap = dot(code,vec2(256.,1.))*255./16384. - length(socket.xy);
  float brow = smoothstep(-.7,1.2,socket.y);
  float shade = mix(.21,1.,smoothstep(-.02,.25+.53*brow,gap));

  // Match the exported curved leading edge. The transparent cap provides
  // the veil's colour. This term softens reflections *behind* the moving cap.
  vec3 v = radial * veilFrame;
  float latitude = asin(clamp(v.y,-1.,1.));
  float edgeAngle = radians(-102. + 26.*pow(max(0.,1.-v.y*v.y),.875) + 8.*latitude/3.14159265);
  float edgeDist = v.x*cos(edgeAngle)-v.z*sin(edgeAngle);
  float covered = 1.-smoothstep(-.032,.003,edgeDist);
`;

export const tearFilm = `
  vec3 reflection = reflect(incident,corneaNormal);
  float cosine = clamp(dot(-incident,corneaNormal),0.,1.);
  float fresnel = .022 + .978*pow(1.-cosine,5.);
  vec3 nearby = textureCube(corneaHabitat,reflection,-.32+covered*2.7).rgb;
  vec3 habitat = mix(reflectedLight.indirectSpecular,nearby*fresnel,probeWeight);
  vec3 foliage = reflectedCanopy(reflection);
  // Reflected skylight is an image of real openings in the near crown.
  // The broad fill has no second solar disc. Let the world-space leaves
  // obscure the key and filter both lobes for the distant views.
  float canopyLight=dot(foliage,vec3(.213,.715,.072));
  float resolvedSky=dot(nearby,vec3(.213,.715,.072));
  float opening=mix(smoothstep(.035,.46,canopyLight),smoothstep(.09,1.10,resolvedSky),probeWeight);
  float sky=smoothstep(.04,.53,reflection.y+.057*(opening-.5));
  float keyCos=clamp(dot(reflection,daylightDirection),0.,1.);
  float rimCos=clamp(dot(reflection,rimDirection),0.,1.);
  vec3 rx=dFdx(reflection),ry=dFdy(reflection);
  float footprint=clamp(.091*(dot(rx,rx)+dot(ry,ry)),0.,.108);
  vec3 daylight=vec3(3.18,4.28,6.11)*sky*(.094+.84*opening)*daylightStrength;
  vec3 halfRay=daylightDirection-incident;
  float exposureCos=dot(halfRay,socketFrame[2])/max(.001,length(halfRay));
  float visibleSun=smoothstep(.52,.87,exposureCos);
  vec3 sparkle=mix(vec3(1.),keyColour,.54)*daylightStrength*corneaGlint(keyCos,.00113,footprint)*visibleSun;
  // The diffuse opening still catches the cornea at grazing incidence.
  // Its shape comes from the moving environment, including fine branches.
  vec3 clearing=normalize(vec3(.43,.68,.78));
  float clearingCos=clamp(dot(reflection,clearing),0.,1.);
  float humidity=smoothstep(.09,.96,resolvedSky);
  vec3 broad=vec3(2.54,3.13,4.16)*sky*opening;
  daylight+=broad*(.78*corneaGlint(rimCos,.046,footprint)*rimStrength
             +3.03*corneaGlint(clearingCos,.042,footprint)*daylightStrength);
  float apertureGlow=corneaGlint(clearingCos,.00322,footprint);
  daylight+=vec3(128.2,132.2,131.1)*daylightStrength*apertureGlow*(.105+.895*opening*humidity);
  float skyAccess=smoothstep(-.36,.20,dot(reflection,socketFrame[2]));
  vec3 wet=habitat*(.57+.86*sky)*(.76+.82*probeWeight)+fresnel*daylight;
  wet*=mix(.11,1.,skyAccess)*(1.-covered*.56);
  wet+=sparkle*(57.*fresnel)*mix(.09,1.,skyAccess)*(.26+.74*humidity)*(1.-.86*covered);
  // Integrate the thin lower tear meniscus over the pixel footprint.
  float widthMM = clamp(.37*fwidth(gap),.003,.33);
  float meniscus = sqrt(.034*.034+widthMM*widthMM);
  float pool = exp(-pow(abs(gap-.062)/meniscus,2.))*.033/meniscus;
  float lower = smoothstep(.60,1.95,-socket.y);
  wet += pool*lower*vec3(.139,.151,.163)*smoothstep(.12,.83,cosine)*(.68+.32*opening);
  // Grazing daylight scatters into the side of the brown iris opposite
  // the incoming light. Keep the central pupil and limbus dark.
  vec3 irisRadius=irisPoint-irisAxis*dot(irisPoint,irisAxis);
  float across = -dot(irisRadius,daylightDirection)/max(.2,r);
  float scatterLight=( .082+.39*smoothstep(-.43,.87,across))*daylightStrength;
  vec3 diffuse = (1.-fresnel)*(totalDiffuse+stroma*annulus*scatterLight);
  vec3 ambient = vec3(.0128,.0123,.012)*daylightStrength;
  // The lower lid crowds the caudal corner of the cornea. In profile
  // a sliver of moisture remains visible just inside the stationary rim.
  float rimGap=gap-.107-.015*sin(az*6.283185*14.);
  float lidWet=exp(-pow(abs(rimGap)/max(.036,meniscus),2.));
  float rear=.45+.55*smoothstep(-.7,.54,cos(6.283185*az));
  vec3 bead=vec3(.116,.141,.169)*lidWet*(.25+.75*lower)*rear*(.66+.26*sin(122.*az))*(1.-.70*covered);
  outgoingLight = shade*(diffuse+wet) + ambient + bead;
  #include <opaque_fragment>
`;
