import {
  BufferAttribute, BufferGeometry, Color, Group, LineBasicMaterial, LineSegments,
  Points, PointsMaterial, Vector3,
} from 'three';

const colours = [0xffce73, 0xff9e78, 0xbaeece];
const primaries = ['P07', 'P08', 'P09'];

export function createFeatherGuides(model, world) {
  const mesh = model.getObjectByName('Primaries');
  if (!mesh?.isSkinnedMesh) return null;

  const geometry = mesh.geometry;
  const { position, skinIndex, skinWeight, flightChart } = geometry.attributes;
  const samples = new Map();
  const trackedBones = new Map();
  mesh.skeleton.bones.forEach((bone, index) => {
    const name = bone.name.replace(/([Pp]\d\d)[_.]?([LR])$/, '$1.$2');
    if (!primaries.some(id => name.startsWith(id+'.'))) return;
    trackedBones.set(index, {
      name,
      local: mesh.skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix),
      lo: Infinity, hi: -Infinity, root: 0, tip: 0,
    });
  });

  const vertex = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if (skinWeight.getX(i) < .95) continue;
    const choice = trackedBones.get(skinIndex.getX(i));
    if (!choice) continue;
    // At a rolled tip the farthest corner of a web can lie beyond its
    // shaft. Prefer the actual centre row when a registered chart exists.
    if (flightChart && Math.abs(flightChart.getX(i)) > .006) continue;
    const at = flightChart ? flightChart.getY(i)
      : vertex.fromBufferAttribute(position, i).applyMatrix4(choice.local).y;
    if (at < choice.lo) { choice.lo = at; choice.root = i; }
    if (at > choice.hi) { choice.hi = at; choice.tip = i; }
  }
  for (const choice of trackedBones.values()) {
    if (choice.hi > choice.lo) samples.set(choice.name, choice);
  }

  if (samples.size !== 6) return null;
  const group = new Group();
  group.visible = false;
  const guides = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(18), 3);
  const vertexColours = new Float32Array(18);
  colours.forEach((hex, i) => {
    const color = new Color(hex);
    color.toArray(vertexColours, 6*i);
    color.toArray(vertexColours, 6*i+3);
  });
  guides.setAttribute('position',positions);
  guides.setAttribute('color',new BufferAttribute(vertexColours,3));
  const lines = new LineSegments(guides,new LineBasicMaterial({
    vertexColors:true, depthTest:false, transparent:true, opacity:.83, toneMapped:false,
  }));
  const endpoints = new Points(guides,new PointsMaterial({
    size:6, sizeAttenuation:false, vertexColors:true, depthTest:false, toneMapped:false,
  }));
  for (const object of [lines,endpoints]) {
    object.frustumCulled=false;
    object.renderOrder=15;
    group.add(object);
  }
  world.add(group);

  return {
    get active() { return group.visible; },
    set active(show) { group.visible=Boolean(show); },
    // Explicit QA sampling only. Follow both sets of primary tips after
    // morphing and skinning rather than extrapolating a bone endpoint.
    boundsInView(camera){
      let x=0,y=0;
      for(const {tip} of samples.values()){
        mesh.getVertexPosition(tip,vertex);
        mesh.localToWorld(vertex).project(camera);
        x=Math.max(x,Math.abs(vertex.x));
        y=Math.max(y,Math.abs(vertex.y));
      }
      return {x,y};
    },
    update(side) {
      if (!group.visible) return;
      model.updateMatrixWorld(true);
      primaries.forEach((id, i)=>{
        const pair=samples.get(id+'.'+side);
        if(!pair)return;
        [pair.root,pair.tip].forEach((index,j)=>{
          mesh.getVertexPosition(index,vertex);
          mesh.localToWorld(vertex);
          positions.setXYZ(i*2+j, vertex.x,vertex.y,vertex.z);
        });
      });
      positions.needsUpdate=true;
    },
    dispose() {
      group.removeFromParent();
      guides.dispose();
      lines.material.dispose();
      endpoints.material.dispose();
    },
  };
}
