import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils,
  MeshStandardMaterial, SkinnedMesh, Uint16BufferAttribute,
} from 'three';

const {smoothstep, lerp} = MathUtils;
const tau = Math.PI*2;
const NAME = 'Wing_junction_|_humeral_mantle';

// In the deployed rig, the shoulder is at (-9,64,±11.5) mm. The proximal
// covert lattice at span 32 mm occupies x=-15..12 and y=60..68 mm in the
// shoulder frame. Nest the distal end of the pad *inside* that lattice.
// From each side of the keel to the leading edge, a closed cambered volume
// and overlying rows share the same skinning field and recovery sweep.
function mantleGeometry(chest, left, right) {
  const xyz=[], tucked=[], swept=[], weights=[], joints=[], colours=[], uv=[], faces=[];
  let seed=14833;
  function random(){ seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296; }
  const brown=new Color(0x725130), buff=new Color(0x8c6034), distal=new Color(0x69401f);
  const pigment=new Color();
  function vertex(side,u,angle,loft,shade,web=0,shaft=-1){
    const wing=side>0?left:right;
    const reach=smoothstep(u,.04,.88);
    const sweep=smoothstep(u,.12,1);
    const taper=1-.16*u-.82*smoothstep(u,.72,1);
    const thickness=(7.15-3.1*u)*(1-.72*smoothstep(u,.24,.82));
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const x=-1.4+1.35*u+cos*(13.8*taper+loft);
    const y=62.25+1.60*u+sin*(thickness*taper+loft);
    const z=side*(8.3+29*u);
    xyz.push(.001*x,.001*y,.001*z);
    // Pull the axillary pocket back with the folded wrist. Keep the inner
    // humerus filled when the distal hand folds on the return stroke.
    swept.push(.001*sweep*(12.8-2.2*cos),-.001*sweep*(8.1+.7*sin),-.001*side*7.1*sweep);
    tucked.push(.001*(-.48*x-3),.001*(.45*(61-y)),.001*(side*(7+3*u)-z));
    if(reach<.5){
      joints.push(chest,wing,0,0);
      weights.push(1-reach,reach,0,0);
    }else{
      joints.push(wing,chest,0,0);
      weights.push(reach,1-reach,0,0);
    }
    pigment.copy(brown).lerp(buff,.72*smoothstep(-sin,.08,.94)).lerp(distal,.84*sweep);
    colours.push(pigment.r*shade,pigment.g*shade,pigment.b*shade);
    uv.push(web,shaft);
  }
  function join(a,b,c,d,side){
    if(side>0)faces.push(a,b,c,c,b,d);
    else faces.push(a,c,b,c,d,b);
  }
  for(const side of [1,-1]){
    const base=xyz.length/3,sections=16,ribs=32;
    for(let i=0;i<=sections;i++){
      for(let j=0;j<ribs;j++){
        vertex(side,i/sections,j*tau/ribs,0,.73);
        if(!i)continue;
        const a=base+(i-1)*ribs+j,b=base+(i-1)*ribs+(j+1)%ribs;
        join(a,b,a+ribs,b+ribs,side);
      }
    }
    for(let j=1;j<ribs-1;j++){
      const end=base+sections*ribs;
      if(side>0)faces.push(base,base+j+1,base+j,end,end+j,end+j+1);
      else faces.push(base,base+j,base+j+1,end,end+j+1,end+j);
    }
    // Ranks overlap from the back, around the leading edge and into the
    // underwing. Stagger the rounded ends and vary camber along the shaft.
    // The short outer rank sits above the roots of the longer distal rank.
    const across=[-1,-.65,-.13,0,.13,.65,1];
    for(const [rank,count,root,length] of [[0,24,.33,.52],[1,23,.17,.52],[2,21,.025,.49]]){
      for(let j=0;j<count;j++){
        const course=tau*(j+.48*(rank%2)+.19*(random()-.5))/count;
        const start=root+.045*(random()-.5);
        const reach=length+.16*(random()-.5);
        const tint=.80+.33*random();
        const drift=-.38*Math.sin(course)+.23*(random()-.5);
        const width=tau/count*(.74+.15*random());
        const height=.57+.18*rank+.21*random();
        for(let row=0;row<=9;row++){
          const t=row/9,shape=Math.sin(Math.PI*(.16+.84*t))**.55;
          for(let col=0;col<across.length;col++){
            const v=across[col], edge=Math.abs(v);
            const angle=course+drift*t+v*width*(.02+.98*shape);
            const u=start+reach*(t-.043*edge*shape);
            const keel=col===3?.085:0;
            const crown=(height-.34*edge**1.6+keel)*(.33+.67*shape);
            const loft=lerp(-.52,crown,smoothstep(t,0,.4));
            const glow=.95+.10*edge+.08*smoothstep(t,.74,1)+(col===3?.08:0);
            vertex(side,u,angle,loft,tint*glow,v,t);
            if(!row||!col)continue;
            const d=xyz.length/3-1;
            join(d-across.length-1,d-across.length,d-1,d,side);
          }
        }
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setIndex(faces);
  geometry.setAttribute('position',new Float32BufferAttribute(xyz,3));
  geometry.setAttribute('skinIndex',new Uint16BufferAttribute(joints,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  geometry.setAttribute('color',new Float32BufferAttribute(colours,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  geometry.morphTargetsRelative=true;
  geometry.morphAttributes.position=[swept,tucked].map((values,i)=>{
    const delta=new Float32BufferAttribute(values,3);
    delta.name=i?'Stow shoulder':'Shoulder sweep';
    return delta;
  });
  // Preserve the crown as the root sweeps aft. Three blends relative normals
  // before skinning, so the geometry and lighting continue to turn together.
  geometry.morphAttributes.normal=geometry.morphAttributes.position.map(delta=>{
    const warped=new BufferGeometry();
    warped.setIndex(geometry.index);
    const position=geometry.attributes.position.clone();
    for(let i=0;i<position.array.length;i++)position.array[i]+=delta.array[i];
    warped.setAttribute('position',position);
    warped.computeVertexNormals();
    const n=warped.attributes.normal;
    for(let i=0;i<n.array.length;i++)n.array[i]-=geometry.attributes.normal.array[i];
    return n;
  });
  return geometry;
}

export function createWingJunction(model) {
  const chest=model.getObjectByName('Continuous_contour_surface');
  const fold=model.getObjectByName('Folded_scapularsL');
  const bridge=model.getObjectByName('Wing_junction_|_scapular_bridge_feathers');
  const slot=bridge?.morphTargetDictionary?.['Wing root opens and releases'];
  if(!chest?.isSkinnedMesh||!fold||slot==null)return null;
  const ids=['Thorax','WingL','WingR'].map(name=>chest.skeleton.bones.findIndex(b=>b.name===name));
  if(ids.includes(-1))return null;
  let mesh=model.getObjectByName(NAME);
  if(!mesh){
    const material=new MeshStandardMaterial({vertexColors:true,roughness:.88,side:DoubleSide});
    material.name='Shoulder | scapular and axillary margins';
    // Fine radial grain is expressed in the local vane coordinates so it
    // stays registered. Fade the pattern out below the pixel footprint.
    material.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec2 vaneUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vaneUV=uv;');
      shader.fragmentShader='varying vec2 vaneUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float grain=(vaneUV.y-.15*abs(vaneUV.x))*41.;
        float visibleBarb=1.-smoothstep(.12,.48,fwidth(grain));
        float down=sin(.82*grain+2.45*sin(3.*vaneUV.x));
        diffuseColor.rgb*=1.+step(0.,vaneUV.y)*(.097*visibleBarb*sin(6.2831853*grain)+.065*down);
      `);
    };
    mesh=new SkinnedMesh(mantleGeometry(...ids),material);
    mesh.name=NAME;
    mesh.bind(chest.skeleton,chest.bindMatrix);
    mesh.frustumCulled=false;
    mesh.castShadow=mesh.receiveShadow=true;
    chest.parent.add(mesh);
  }
  function update(glideWeight=0){
    const deploy=MathUtils.smoothstep(1-fold.scale.x,.015,.94);
    const extension=bridge.morphTargetInfluences[slot];
    const sweep=lerp(1-MathUtils.smoothstep(extension,.26,.995),.28,glideWeight);
    mesh.morphTargetInfluences[0]=deploy*sweep;
    mesh.morphTargetInfluences[1]=1-deploy;
    mesh.visible=deploy>.008;
  }
  update();
  return {mesh,update};
}
