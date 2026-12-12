import {Float32BufferAttribute} from 'three';

// Labels 1–50 identify the individual remiges and rectrices, 61–75 the
// other tracts and 241+ opaque anatomy. In the layered depth field the
// coverts above and below a single remex are three separate occluders.
// The two underwing rows share pigment coordinates with the remiges. Do
// not group them by UV or by joint. Their connected components are distinct.
const rows=[
  ['Greater_coverts',76,38],
  ['Open_wing_|_ventral_greater_and_median_coverts',114,76]
];
export function registerCoverts(model){
  for(const [name,start,expected] of rows){
    const g=model.getObjectByName(name)?.geometry;
    if(!g?.index||g.attributes.covertChart)continue;
    const uv=g.attributes.uv,I=g.index.array;
    const parent=Int32Array.from({length:uv.count},(_,i)=>i);
    function root(i){
      while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}
      return i;
    }
    for(let k=0;k<I.length;k+=3){
      const a=root(I[k]);
      parent[root(I[k+1])]=a;parent[root(I[k+2])]=a;
    }
    const parts=new Map();
    for(let i=0;i<uv.count;i++){
      const id=root(i);
      if(!parts.has(id))parts.set(id,[]);
      parts.get(id).push(i);
    }
    if(parts.size!==expected)continue; // Older rigs retain per-tract IDs.
    const chart=new Float32BufferAttribute(new Float32Array(uv.count*4),4);
    let id=start;
    for(const group of parts.values()){
      let u0=1,u1=0,v0=1,v1=0;
      for(const i of group){
        const u=uv.getX(i),v=uv.getY(i);
        u0=Math.min(u,u0);u1=Math.max(u,u1);v0=Math.min(v,v0);v1=Math.max(v,v1);
      }
      if(u1-u0<.00001||v1-v0<.00001)break;
      // Along is root to tip. Positive rank marks the shorter, denser
      // underwing row. Span alone disambiguates the two attached charts.
      const rank=start===76?0:(v1-v0<.116?2:1);
      for(const i of group)chart.setXYZW(i,2*(uv.getX(i)-u0)/(u1-u0)-1,(v1-uv.getY(i))/(v1-v0),id,rank);
      id++;
    }
    if(id===start+expected)g.setAttribute('covertChart',chart);
  }
}

// Shared across the light's view and the camera. A high-density proximal
// body gives way to thinner interlocked barbs. The broken tips and edges
// pass more light than the shaft. These are fitted optical coefficients,
// not biological measurements.
export const covertExtinction=/* glsl */`
  varying vec4 swCovert;
  float ccAxis(vec4 p){
    float px=max(.001,fwidth(p.x));
    float width=.047-.025*p.y;
    return (1.-smoothstep(0.,width+.44*px,abs(p.x)))*min(1.,1.9*width/px)*(1.-smoothstep(.79,1.,p.y));
  }
  float ccEdge(vec4 p){
    return clamp(smoothstep(.54,1.,abs(p.x))+.64*smoothstep(.74,1.,p.y),0.,1.);
  }
  float ccFeatherDepth(vec4 p,float shaft,float margin){
    float root=1.-smoothstep(.16+.055*sin(p.z*4.11),.94,p.y);
    float scatter=.86+.093*sin(p.z*24.3)+.069*cos(6.3*p.y+p.z*2.17);
    float thickness=.36+1.54*root+.16*step(1.5,p.w);
    return thickness*(1.-.53*margin)*scatter+1.84*shaft;
  }
`;
