import {Float32BufferAttribute, Uint16BufferAttribute} from 'three';

// Split the original triangle edges in material space BEFORE bending the
// surfaces. Adjacent faces share each midpoint. The denser samples allow
// curvature around the rib cage without changing any of the named joints.
export function refineFlightGrid(geometry) {
  const original=geometry.getAttribute('position').count,source=geometry.index.array;
  const mid=new Map(), first=[], second=[], faces=new Uint32Array(source.length*4);
  const joints=geometry.getAttribute('skinIndex');
  function split(a,b){
    const key=Math.min(a,b)*original+Math.max(a,b);
    const n=mid.get(key);
    if(n!==undefined)return n;
    if(joints.getX(a)!==joints.getX(b))throw Error('Adjacent webs must remain separate');
    const id=original+first.length;
    first.push(a);second.push(b);mid.set(key,id);return id;
  }
  for(let i=0;i<source.length;i+=3){
    const a=source[i],b=source[i+1],c=source[i+2],d=split(a,b),e=split(b,c),f=split(a,c);
    faces.set([a,d,f,d,b,e,f,e,c,d,e,f],i*4);
  }
  function subdivide(attr,ids=false){
    const n=original+first.length,step=attr.itemSize;
    const result=ids?new Uint16BufferAttribute(new Uint16Array(n*step),step)
      :new Float32BufferAttribute(new Float32Array(n*step),step);
    for(let i=0;i<original;i++)for(let c=0;c<step;c++)result.setComponent(i,c,attr.getComponent(i,c));
    for(let i=0;i<first.length;i++)for(let c=0;c<step;c++){
      const a=attr.getComponent(first[i],c),b=attr.getComponent(second[i],c);
      result.setComponent(original+i,c,ids?a:(a+b)*.5);
    }
    result.name=attr.name;return result;
  }
  geometry.deleteAttribute('normal');geometry.deleteAttribute('tangent');
  for(const [name,attr] of Object.entries(geometry.attributes)){
    geometry.setAttribute(name,subdivide(attr,name==='skinIndex'));
  }
  geometry.morphAttributes.position=geometry.morphAttributes.position.map(a=>subdivide(a));
  geometry.setIndex(Array.from(faces));
}
