import {covertCoordinates} from './covert-chart.js';

// In the compact rig the last 16% of a vane is a fan of separate tufts.
// Zip neighbouring webs up to the first broken barb group. Reuse their
// actual vertices so loft, skinning and the light samples remain registered.
export function joinTips(geometry, patches, parent, counts, triangles) {
  const {uv} = geometry.attributes;
  const webs = new Map();
  for (const [id, p] of patches) {
    if (p.tile !== 197 && p.min < .08 && p.max > .92 && counts[id] > 200)
      webs.set(id, {tile:p.tile, row:[], tips:[], orientation:0});
  }
  for (let i=0;i<uv.count;i++) {
    const patch=webs.get(parent[i]);
    if (!patch) continue;
    const [x,t]=covertCoordinates(uv.getX(i),uv.getY(i));
    if (Math.abs(t-.84)<.00032) patch.row.push({i,x,t});
    else if (t>.841) patch.tips.push({i,x,t});
  }
  // Match the handedness of each existing mesh, including the far wing.
  for (let k=0;k<triangles.length;k+=3) {
    const i=triangles[k],p=webs.get(parent[i]);
    if (!p || p.orientation) continue;
    const j=triangles[k+1],l=triangles[k+2];
    const det=(uv.getX(j)-uv.getX(i))*(uv.getY(l)-uv.getY(i))
              -(uv.getX(l)-uv.getX(i))*(uv.getY(j)-uv.getY(i));
    if (Math.abs(det)>1e-10) p.orientation=-Math.sign(det);
  }
  const start=triangles.length;
  let count=0;
  for (const {tile,row,tips,orientation} of webs.values()) {
    const n=tips.length/7;
    if (!(n===12 || n===18) || row.length<n+1 || !orientation) continue;
    // A parted vane can carry another row almost at the same height.
    row.sort((a,b)=>b.t-a.t);
    row.length=n+1;
    const bundles=Array.from({length:n},()=>[]);
    for (const v of tips) bundles[Math.max(0,Math.min(n-1,Math.floor((v.x+1)*.5*n)))].push(v);
    if (bundles.some(b=>b.length!==7)) continue;
    row.sort((a,b)=>a.x-b.x);
    for (const b of bundles) {
      b.sort((a,c)=>a.t-c.t);
      for (let k=0;k<6;k+=2) if (b[k].x>b[k+1].x) [b[k],b[k+1]]=[b[k+1],b[k]];
    }
    count++;
    function face(a,b,c) {
      const det=(b.x-a.x)*(c.t-a.t)-(b.t-a.t)*(c.x-a.x);
      if (Math.abs(det)<1e-8) return;
      if (det*orientation>0) triangles.push(a.i,b.i,c.i);
      else triangles.push(a.i,c.i,b.i);
    }
    for (let j=1;j<n;j++) {
      const l=bundles[j-1],r=bundles[j];
      face(row[j],r[0],l[1]);
      face(l[1],r[0],r[2]); face(l[1],r[2],l[3]);
      const wear=Math.sin(tile*51.74+j*16.39)*3475.47;
      const split=wear-Math.floor(wear);
      if (split<.049) continue;
      face(l[3],r[2],r[4]); face(l[3],r[4],l[5]);
      if (split<.18) continue;
      // Keep the shorter tip's notch if its neighbour extends beyond it.
      const a=l[6].t<r[6].t?l[6]:r[6];
      face(l[5],r[4],a);
      if (split>.33) face(a===l[6]?r[4]:l[5],l[6],r[6]);
    }
  }
  return {webs:count,faces:(triangles.length-start)/3};
}
