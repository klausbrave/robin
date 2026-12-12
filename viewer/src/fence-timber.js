import { barkRelief } from './bark-grain.js';
import { BufferGeometry, Float32BufferAttribute, MathUtils, Mesh, ShapeUtils, Vector2 } from 'three';

const TAU = Math.PI * 2;
const { lerp, smootherstep } = MathUtils;

// The top 240 degrees are the support used by the authored toe trajectories.
// The lower section is a narrow split paling, broader at the butt and gently
// tapering along its length. There is no end cap or UV restart under the bird.
function gripSection(x) {
  const points = [];
  for (let step = -32; step <= 32; step++) {
    const theta = step * Math.PI / 48;
    const r=.010+barkRelief(x,theta);
    points.push([r * Math.sin(theta), -.010 + r * Math.cos(theta)]);
  }
  const taper = smootherstep(x, -.82, .85);
  const breadth = .0207 - .0043 * taper + .0012 * Math.sin(5.2 * x + .8);
  const depth = .055 - .0078 * taper + .0013 * Math.sin(6.2 * x + .5);
  // Points around the split stock are in z,y order, with the bark side
  // retaining more curvature than the riven face. Below the toes, narrow
  // grooves wander along the grain and fade in and out along the length.
  const lower = [
    [.0087,-.0182],[.0097,-.0218],[breadth*.68,-depth*.56],
    [breadth*.85,-depth*.66],[breadth*.93,-depth*.73],[breadth*.90,-depth*.775],
    [breadth*.96,-depth*.79],[breadth,-depth*.84],[breadth*.96,-depth*.92],
    [breadth*.79,-depth*.977],[breadth*.48,-depth],[.001,-depth*1.005],
    [-breadth*.54,-depth*.975],[-breadth*.84,-depth*.91],[-breadth*.91,-depth*.78],
    [-breadth*.83,-depth*.71],[-breadth*.89,-depth*.695],[-breadth*.89,-depth*.674],
    [-breadth*.73,-depth*.58],[-.0105,-.0223],[-.0087,-.0181],
  ];
  for (let i = 0; i < lower.length; i++) {
    const [z,y] = lower[i];
    const relief = smootherstep(-y,.018,.034);
    points.push([
      z + relief * (.00055 * Math.sin(x * 18 + i * .33) + .00024 * Math.sin(x * 46 - i * .2)),
      y + relief * (.00067 * Math.sin(x * 16 + i * .17) + .00024 * Math.sin(x * 34 - i * .31)),
    ]);
  }
  return points;
}

function braceSection(x) {
  const points = [];
  const half = .024 + .00115 * Math.sin(x * 6.4);
  const bottom = -.115 + .0017 * Math.sin(x * 7.3);
  for (let i=0; i<48; i++) {
    const theta=TAU*i/48;
    const w=1+.036*Math.sin(3*theta+.53)+.020*Math.cos(5*theta+x*3)+.012*Math.sin(9*theta+x*3.2);
    // This lower rail shows the long, flatter riven back of the stock.
    const z = Math.max(-.018, half * w * Math.sin(theta));
    const y = bottom + .026*w*Math.cos(theta);
    points.push([z,y]);
  }
  return points;
}

class TimberMesh {
  positions=[]; uvs=[]; indices=[]; groups=[];
  vertex(x,y,z,u,v) {
    const index=this.positions.length/3;
    this.positions.push(x,y,z); this.uvs.push(u,v);
    return index;
  }
  quad(a,b,c,d) { this.indices.push(a,b,d, b,c,d); }
  endGroup(material) {
    const start=this.groups.length ? this.groups.at(-1).end : 0;
    if(this.indices.length>start)this.groups.push({start,end:this.indices.length,material});
  }
  geometry() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(this.uvs,2));
    geometry.setIndex(this.indices);
    for(const {start,end,material} of this.groups) geometry.addGroup(start,end-start,material);
    geometry.computeVertexNormals();
    return geometry;
  }
}

function railGeometry(section) {
  const start=-1.175,end=1.175,segments=section===gripSection?720:144;
  const wood=new TimberMesh();
  const count=section(0).length, row=count+1;
  const reference=section(0), distance=[0];
  for(let i=1;i<=count;i++)distance.push(distance[i-1]+Math.hypot(reference[i%count][0]-reference[i-1][0],reference[i%count][1]-reference[i-1][1]));
  for(let j=0;j<=segments;j++){
    const t=2*j/segments-1,x=.32*t+(end-.32)*t**3,profile=section(x);
    for(let i=0;i<=count;i++){
      const [z,y]=profile[i%count];
      const n=wood.vertex(x,y,z,.42+distance[i]/.122,.44+x/.128);
      if(i<count && j<segments)wood.quad(n,n+1,n+row+1,n+row);
    }
  }
  wood.endGroup(0);
  // Triangulate the concave split section across its width. A centre fan
  // across the undercut of the crest would project through the outside wall.
  for(const x of [start,end]) {
    const points=section(x);
    const triangulation=triangulateProfile(points);
    const minY=Math.min(...points.map(p=>p[1])), maxY=Math.max(...points.map(p=>p[1]));
    const first=wood.positions.length/3;
    for(const [z,y] of points)wood.vertex(x,y,z,.5+z/.054,(y-minY)/(maxY-minY));
    for(const [a,b,c] of triangulation){
      if(x===start)wood.indices.push(first+a,first+c,first+b);
      else wood.indices.push(first+a,first+b,first+c);
    }
  }
  wood.endGroup(1);
  return wood.geometry();
}

function triangulateProfile(points) {
  return ShapeUtils.triangulateShape(points.map(([z,y])=>new Vector2(y,z)),[]);
}

// The strongest drying check in the registered end-grain scan, in cap UVs.
// Its mouth continues down the bark flank past the worn cut edge.
const checkPath=[[.345,-.025],[.37,0],[.48,.11],[.62,.26],[.80,.47],[1,.70],[1.025,.73]];
function checkAt(u,v){
  let nearest=1;
  for(let i=1;i<checkPath.length;i++){
    const [x,y]=checkPath[i-1],[endX,endY]=checkPath[i],dx=endX-x,dy=endY-y;
    const t=MathUtils.clamp(((u-x)*dx+(v-y)*dy)/(dx*dx+dy*dy),0,1);
    nearest=Math.min(nearest,Math.hypot(u-x-t*dx,v-y-t*dy));
  }
  return 1-smootherstep(nearest,.0015,.013);
}

function behindRail(profile,y){
  let outer=-Infinity;
  for(let i=0;i<profile.length;i++){
    const [z0,y0]=profile[i],[z1,y1]=profile[(i+1)%profile.length];
    if((y0>y)===(y1>y))continue;
    outer=Math.max(outer,lerp(z0,z1,(y-y0)/(y1-y0)));
  }
  return outer;
}

function postGeometry(post) {
  const {x:cx,z:cz,top,rx,rz,seed,hero}=post;
  const wood=new TimberMesh(), count=hero?160:48;
  // Capture the support profile across the width of the post. The housing
  // seats against the actual changing rail flank and follows its underside.
  const sides=Array.from({length:count},(_,i)=>{
    const a=TAU*i/count;
    const radius=1+.045*Math.sin(3*a+seed)+.034*Math.sin(5*a+seed*.73)+.018*Math.cos(9*a-seed)+.012*Math.cos(15*a+seed*.4);
    const dx=rx*radius*Math.sin(a),dz=rz*radius*Math.cos(a);
    const u=.5+dz/(2.1*rz),v=.5-dx/(2.1*rx);
    const crack=hero?checkAt(u,v):0;
    const notch=Math.pow(.5+.5*Math.cos(a*9.0+seed),9)*(.4+.6*Math.pow(Math.cos(a*2.5),2));
    const edgeWear=.00055+.0012*notch+.0017*crack;
    const crown=top+.022*dx-.036*dz+.00036*Math.sin(6*a+seed)+.00022*Math.sin(14*a-seed);
    return {a,dx,dz,crack,notch,edgeWear,crown,grip:gripSection(cx+dx),brace:braceSection(cx+dx)};
  });
  function rimPoint(i,y,erosion=0){
    const s=sides[i%count],under=Math.max(0,s.crown-y);
    const ripple=.00048*Math.sin(s.a*8+y*24+seed)+.00026*Math.sin(s.a*17+y*18-seed);
    const barkSplit=s.crack*.0017*(1-smootherstep(under,.002,.030));
    const radiusDelta=ripple-erosion-barkSplit;
    const x=cx+s.dx+Math.sin(s.a)*radiusDelta-.018*(y-top);
    let z=cz+s.dz+Math.cos(s.a)*radiusDelta+.008*(y-top);
    if(z<cz){
      const upper=behindRail(s.grip,y);
      const lower=behindRail(s.brace,y);
      // The dressed face leaves the calibrated toe sweep above the housing clear.
      const cheek=.0225*smootherstep(y,-.026,-.013);
      z=Math.max(z,cheek,upper+.00007,lower+.00007);
    }
    return [x,y,z];
  }
  const regular=[-.59,-.47,-.32,-.23,-.17,-.15];
  // Millimetre-spaced sections through each housing give its horizontal seat
  // and shoulders real walls. A nearly vertical span would bridge the notch.
  for(let y=-.148;y<-.082;y+=.0030)regular.push(y);
  regular.push(-.076,-.068,-.061);
  for(let y=-.059;y<-.009;y+=.0020)regular.push(y);
  for(const y of [-.006,.000,.006])if(y<top-.005)regular.push(y);
  const rows=regular.map(y=>i=>rimPoint(i,y));
  rows.push(i=>{const s=sides[i%count];return rimPoint(i,s.crown-s.edgeWear-.0025);});
  rows.push(i=>{const s=sides[i%count];return rimPoint(i,s.crown-s.edgeWear-.00072,.00014);});
  rows.push(i=>{const s=sides[i%count];return rimPoint(i,s.crown-s.edgeWear*.48,.00051+s.notch*.00043);});
  // A real chamfer between the long grain and the first exposed end fibres.
  rows.push(i=>{const s=sides[i%count];return rimPoint(i,s.crown-s.edgeWear*.18,.00120+s.notch*.00067);});
  const rim=[], collar=[];
  for(let j=0;j<rows.length;j++){
    for(let i=0;i<=count;i++){
      const point=rows[j](i);
      if(j===rows.length-2)collar.push(point);
      if(j===rows.length-1)rim.push(point);
      if(j===rows.length-1)continue;
      const n=wood.vertex(...point,.16*seed+i/count*(TAU*Math.sqrt(rx*rz)/.121),point[1]/.151+seed*.17);
      if(i<count && j<rows.length-2)wood.quad(n,n+1,n+count+2,n+count+1);
    }
  }
  wood.endGroup(0);
  const rings=hero?52:15;
  const cap=[collar.slice(0,count).map(([x,y,z])=>wood.vertex(x,y,z,.5+(z-cz)/(2.1*rz),.5-(x-cx)/(2.1*rx)))];
  for(let j=0;j<rings;j++){
    const r=1-j/rings;
    const row=[];
    for(let i=0;i<count;i++){
      const [ox,oy,oz]=rim[i],x=lerp(cx,ox,r),z=lerp(cz,oz,r);
      const u=.5+(z-cz)/(2.1*rz),v=.5-(x-cx)/(2.1*rx);
      let y=lerp(top,oy,r)+.00032*Math.sin(r*10.2+.5)*Math.sin(Math.PI*r);
      // Both banks of the open check catch light while the bottom is recessed.
      if(hero)y-=.00115*checkAt(u,v)*Math.min(1,(1-r)*24)*smootherstep(r,.12,.52);
      row.push(wood.vertex(x,y,z,u,v));
    }
    cap.push(row);
  }
  for(let j=0;j<cap.length-1;j++){
    for(let i=0;i<count;i++){
      const next=(i+1)%count;
      wood.quad(cap[j][i],cap[j][next],cap[j+1][next],cap[j+1][i]);
    }
  }
  const centre=wood.vertex(cx,top,cz,.5,.5),inner=cap.at(-1);
  for(let i=0;i<count;i++)wood.indices.push(inner[i],inner[(i+1)%count],centre);
  wood.endGroup(1);
  // Close the buried butt too, so orbiting below the scene sees solid timber.
  const butt=wood.vertex(cx,-.59,cz,.5,.5);
  for(let i=0;i<count;i++)wood.indices.push(i+1,i,butt);
  wood.endGroup(0);
  const geometry=wood.geometry();
  if(hero){
    // A broken band of sapwood and dark remaining bark at the worn lip.
    // Preserve the photographed cut colour just inside the first millimetre.
    const colours=new Float32Array(geometry.attributes.position.count*3).fill(1);
    for(let j=0;j<4;j++)for(let i=0;i<count;i++){
      const amount=(1-smootherstep(j,0,3))*(.55+.45*sides[i].notch);
      const at=cap[j][i]*3;
      colours[at]=1-.36*amount;colours[at+1]=1-.49*amount;colours[at+2]=1-.62*amount;
    }
    geometry.setAttribute('color',new Float32BufferAttribute(colours,3));
  }
  return geometry;
}

function pegGeometry(x,y,z0,z1,radius,seed) {
  const mesh=new TimberMesh(), count=18;
  // The slight taper and worn edge leave the dowel visible at both cheeks.
  for(const [z,r] of [[z0, .89],[z0+.00048,1],[z1-.0006,1],[z1,.85]]){
    for(let i=0;i<=count;i++){
      const a=TAU*i/count,rr=radius*r*(1+.045*Math.sin(a*5+seed));
      mesh.vertex(x+rr*Math.cos(a),y+rr*Math.sin(a),z,i/count,z/.08);
    }
  }
  for(let j=0;j<3;j++)for(let i=0;i<count;i++){
    const n=j*(count+1)+i;mesh.quad(n,n+1,n+count+2,n+count+1);
  }
  mesh.endGroup(0);
  for(const [j,z] of [[0,z0],[3,z1]]){
    const centre=mesh.vertex(x,y,z,.43,.57),row=[];
    for(let i=0;i<count;i++){
      const k=3*(j*(count+1)+i);
      const px=mesh.positions[k],py=mesh.positions[k+1];
      row.push(mesh.vertex(px,py,z,.43+(px-x)/(.038),.57+(py-y)/(.038)));
    }
    for(let i=0;i<count;i++){
      const next=(i+1)%count;
      if(j===0)mesh.indices.push(centre,row[next],row[i]);
      else mesh.indices.push(centre,row[i],row[next]);
    }
  }
  mesh.endGroup(1);
  return mesh.geometry();
}

export function addFenceTimbers(fence, wood, shadowWood, cuts, postWood=shadowWood) {
  function mount(geometry,materials,name){
    const mesh=new Mesh(geometry,materials);
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;fence.add(mesh);
  }
  mount(railGeometry(gripSection),[wood,cuts[1]],'Fence | split grip rail');
  mount(railGeometry(braceSection),[shadowWood,cuts[1]],'Fence | lower rail');
  for(const [i,x] of [.34,-.52,-1.04,1.03].entries()){
    const hero=i===0,top=hero?.0205:-.001,rx=hero?.034:.026,rz=hero?.036:.029,seed=[7,12,24,19][i];
    const z=hero?.040:.0325;
    mount(postGeometry({x,z,top,rx,rz,seed,hero}),[hero?postWood:shadowWood,cuts[hero?0:2+i%2]],hero?'Fence | near post':'Fence | post '+i);
    for(const y of [-.034,-.116]){
      const rail=y>-.08?gripSection(x):braceSection(x);
      const z0=-behindRail(rail.map(([p,h])=>[-p,h]),y)-.0007;
      const z1=z+rz*(1+.045*Math.sin(seed)+.034*Math.sin(seed*.73)+.018*Math.cos(seed)+.012*Math.cos(seed*.4))+.0014;
      mount(pegGeometry(x,y,z0,z1,hero?.0030:.00265,seed),[shadowWood,cuts[2]],'Fence | joint peg');
    }
  }
}
