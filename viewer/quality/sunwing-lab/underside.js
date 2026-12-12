import {Matrix4,Vector3} from 'three';
const point=()=>new Vector3();
// Project the real skinned triangle mesh onto the thorax's local XZ plane.
// Bin by 2 mm boxes for speed. A vertical probe tests the exact triangles in
// its cell and takes the first hit from below. The bins do not quantize hits.
export function underside(surface) {
  const {index,attributes:{position}}=surface.geometry;
  const low=[],triangles=[],vertices=[],grid=new Map();
  for(let i=0;i<position.count;i++) if(position.getY(i)<.050) {
    low.push(i);
    vertices[i]=point();
  }
  for(let i=0;i<index.count;i+=3) {
    const a=vertices[index.getX(i)], b=vertices[index.getX(i+1)], c=vertices[index.getX(i+2)];
    if(a&&b&&c)triangles.push({a,b,c});
  }
  const key=(x,z)=>1024*x+z;
  const matrix=new Matrix4();
  function update(frame) {
    matrix.multiplyMatrices(frame,surface.matrixWorld);
    for(const i of low)surface.getVertexPosition(i,vertices[i]).applyMatrix4(matrix).multiplyScalar(1000);
    for(const list of grid.values())list.length=0;
    for(const tri of triangles){
      const {a,b,c}=tri;
      const x1=Math.floor(Math.min(a.x,b.x,c.x)/2), x2=Math.floor(Math.max(a.x,b.x,c.x)/2);
      const z1=Math.floor(Math.min(a.z,b.z,c.z)/2), z2=Math.floor(Math.max(a.z,b.z,c.z)/2);
      for(let x=x1;x<=x2;x++)for(let z=z1;z<=z2;z++){
        const k=key(x,z);
        if(!grid.has(k))grid.set(k,[]);
        grid.get(k).push(tri);
      }
    }
  }
  function depth(p){
    let floor=Infinity;
    const cell=grid.get(key(Math.floor(p.x/2),Math.floor(p.z/2)));
    if(cell)for(const {a,b,c} of cell){
      const dx=p.x-a.x,dz=p.z-a.z;
      const bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z;
      const det=bx*cz-bz*cx;
      if(Math.abs(det)<1e-10)continue;
      const u=(dx*cz-dz*cx)/det,v=(dz*bx-dx*bz)/det;
      if(u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8)
        floor=Math.min(floor,a.y+u*(b.y-a.y)+v*(c.y-a.y));
    }
    return floor-p.y;
  }
  return {update,depth};
}
