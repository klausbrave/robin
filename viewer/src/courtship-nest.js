import {
  BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute,
  Group, MathUtils, Mesh, Vector3, Vector4,
} from 'three';
import {plantMaterial,willowMaterial} from './courtship-botany.js';

// All construction here is in millimetres, then baked into metre-space. A
// single vertex-coloured batch holds each material, including the small
// leaves, rather than a draw per strand or bryophyte shoot.
const {sin,cos,PI,abs,max,min} = Math;
const {lerp,smoothstep} = MathUtils;
const V = (x,y,z)=>new Vector3(x,y,z);
const tau = PI*2;
const yAxis = V(0,1,0);
const zAxis = V(0,0,1);
const palette = colours=>colours.split(' ').map(hex=>new Color('#'+hex));
const roots = palette('42301e 765133 8c6b3e 9a7136 49331c 694f33 b39459');
const straw = palette('b79456 cda872 a77a44 957353 897353 725331 66502f e0be85');
const litter = palette('58482a 5e462c 724d2c 463727 74552e 79623b 57402c 625226');
const moss = palette('667725 545b22 737438 76822e 869130 95a438 81932f 95a849 5f7130');
const hair = palette('392519 493222 67432e 482e1b 78634f 76624c 9c8469 9d8157');
const wood = palette('d1c6b1 e5dac9 dad0bf b9b4a2 cec6af');
const lichen = palette('899068 b2b19a 9eac8c a3ae95 bdc2a5 879479');
const willowLeaves = palette('a1ad49 a2b854 85982d afbb59 94a243 829037');

class Batch {
  pos=[]; rgb=[]; idx=[]; uv=[];
  vertex(p,colour,light=1,u=0,v=0) {
    const id=this.pos.length/3;
    this.pos.push(p.x*.001,p.y*.001,p.z*.001);
    this.rgb.push(colour.r*light,colour.g*light,colour.b*light);
    this.uv.push(u,v);
    return id;
  }
  quad(a,b,c,d) { this.idx.push(a,b,d,b,c,d); }
  finish(parent,name,material,cast=true) {
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(this.pos,3));
    geometry.setAttribute('color',new Float32BufferAttribute(this.rgb,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(this.uv,2));
    geometry.setIndex(this.idx);
    geometry.computeVertexNormals();
    const mesh=new Mesh(geometry,material);
    mesh.name=name;
    mesh.castShadow=cast;
    mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }

  // A tapered curved ribbon, rolled about its own centreline. Used for
  // grass sheaths, rootlets, fine hair and the leafy sides of moss stems.
  blade(path,width,colour,normal=yAxis,twist=0,light=1) {
    const side=V(0,0,0),tangent=V(0,0,0),edge=V(0,0,0);
    const last=path.length-1;
    for(let j=0;j<=last;j++) {
      const t=j/last, half=width*(.08+.93*sin(.95*PI*(.18+.87*t))**.72);
      tangent.subVectors(path[min(last,j+1)],path[max(0,j-1)]).normalize();
      side.crossVectors(normal,tangent);
      if(side.lengthSq()<.001) side.crossVectors(abs(tangent.z)>.95?yAxis:zAxis,tangent);
      side.normalize().applyAxisAngle(tangent,t*twist);
      const shade=light*(.6+.47*smoothstep(t,0,.77));
      const a=this.vertex(edge.copy(path[j]).addScaledVector(side,-half),colour,shade);
      const b=this.vertex(edge.copy(path[j]).addScaledVector(side,half),colour,shade*.84);
      if(j>0) this.quad(a-2,a,b,b-2);
    }
  }
}

// A rough bowl, undercut on the outer wall, pitched towards the camera.
// Loose moss on the rear rim reaches the female's bill at (1,25,12).
// A recess at the toe-side edge leaves room for the feet on the fork.
const profile = new CatmullRomCurve3([
  V(.12,-19,0),V(15,-16,0),V(26,-7,0),V(32,5,0),V(38,10,0),
  V(48,8,0),V(55,-2,0),V(56,-16,0),V(50,-30,0),V(37,-43,0),
  V(19,-49,0),V(.12,-50,0),
]);
function cup(a,t,offset=0) {
  const q=profile.getPoint(MathUtils.clamp(t,.001,.999));
  const angleNoise=.75*sin(3*a+.6)+.47*sin(7*a-.15)+.21*cos(11*a+2);
  const grain=.37*sin(12*a+31*t)+.15*sin(28*a-23*t)+.14*cos(35*a+29*t);
  const strength=smoothstep(q.x,1,45);
  const radius=q.x + strength*(1.72*angleNoise+grain);
  const inner=smoothstep(t,.04,.20)*(1-smoothstep(t,.20,.38));
  const radial=smoothstep(t,.33,.60)*(1-smoothstep(t,.91,1))-.8*inner;
  const x=cos(a)*(radius+offset*radial);
  const z=sin(a)*(.953*radius+offset*radial);
  const lip=smoothstep(t,.12,.33)*(1-smoothstep(t,.6,.89));
  const gripSpace=(1-smoothstep(abs(x+29),10,40))*smoothstep(-z,15,39)*lip;
  const y=q.y-11 - z*(.09+.032*lip)+strength*(1.14*angleNoise+grain)-9*gripSpace
    + offset*(1.-max(0,radial));
  // The rear left of the cup is moulded around the supporting bough.
  const shoulder=12*smoothstep(-x,0,15)*smoothstep(-z,3,24);
  const p=V(x-26,y,z+49+shoulder);
  const contact=1-smoothstep(Math.hypot(p.x-1,p.z-12),3,37);
  p.y=lerp(p.y,5.9+offset+grain*.45,contact*lip);
  return p;
}

// The lining, moss and dried leaves sit on a shadowed, irregular bowl.
function foundation(batch,rnd) {
  const colour=palette('443527 4b3524 535126 454323 3e321f 2c221b');
  const N=122,start=batch.pos.length/3;
  for(let i=0;i<=40;i++){
    const t=i/40, seam=.9+rnd(),closed=i===0||i===40;
    for(let j=0;j<=N;j++){
      const a=tau*j/N;
      const p=cup(a,t,closed?-1.3:(j===N||!j)?-seam:-.9-rnd());
      const c=colour[Math.min(5,Math.floor(6*t))];
      const k=batch.vertex(p,c,(.58+.4*rnd())*(.40+.60*smoothstep(t,0,.3)));
      if(i&&j)batch.quad(k-N-2,k-1,k,k-N-1);
    }
  }
  const inner=batch.vertex(V(-26,-31.3,49),colour[0],.32);
  const outer=batch.vertex(V(-26,-62.3,49),colour[5],.63);
  const end=start+40*(N+1);
  for(let j=0;j<N;j++) {
    batch.idx.push(inner,start+j+1,start+j,outer,end+j,end+j+1);
  }
}

// A foliose patch has overlapping scalloped margins that curl off the bark.
// Centre each rosette on an actual bark vertex and wrap along the limb.
function rosette(batch,p,n,tangent,radius,rnd) {
  const cross=V(0,0,0).crossVectors(n,tangent);
  const size=(.15+.3*rnd())*min(10,radius);
  const colour=lichen[Math.floor(lichen.length*rnd())];
  for(let j=0;j<10;j++) {
    const a=tau*(j+rnd()*.8)/10, length=size*(.5+rnd()*.7);
    const light=.82+rnd()*.32;
    for(let i=0;i<=4;i++)for(let k=-1;k<=1;k++) {
      const f=i*.25;
      const l=length*f*(1+(rnd()-.45)*.16);
      const w=k*length*(.08+.32*sin(f*2.38));
      const x=l*cos(a)-w*sin(a),z=l*sin(a)+w*cos(a);
      const h=.08+f*(.11+.19*rnd()+.17*k*k)-z*z/(2*radius);
      const q=p.clone().addScaledVector(tangent,x).addScaledVector(cross,z).addScaledVector(n,h);
      const id=batch.vertex(q,colour,light*(.45+.53*f)*(.82+rnd()*.32));
      if(i&&k>-1)batch.quad(id-4,id-3,id,id-1);
    }
  }
}

function willow(batch,plants,knots,rnd,{count=18,segments=66,scale=110,growth=0}={}) {
  const path=new CatmullRomCurve3(knots.map(k=>V(...k)),false,'catmullrom',.5);
  const tangent=V(0,0,0),u=V(0,1,0),v=V(0,0,0);
  const bark=wood[Math.floor(rnd()*wood.length)],phase=rnd()*tau;
  let length=0,prev;
  for(let j=0;j<=segments;j++) {
    const t=j/segments,k=min(knots.length-2,Math.floor(t*(knots.length-1)));
    const local=t*(knots.length-1)-k;
    const radius=lerp(knots[k][3],knots[k+1][3],smoothstep(local,0,1));
    const p=path.getPoint(t);
    if(prev)length+=p.distanceTo(prev);
    prev=p;
    path.getTangent(t,tangent);
    // Parallel transport keeps the growth grooves from rolling at bends.
    v.crossVectors(tangent,u).normalize();
    u.crossVectors(v,tangent).normalize();
    for(let i=0;i<=count;i++) {
      const a=tau*i/count;
      const groove=sin(3*a+phase+length*.018)+.56*sin(7*a+phase)+.29*cos(13*a+length*.065);
      const roughness=.01*(rnd()-.5)*sin(.5*a);
      const r=radius*(1+.062*groove+.021*sin(17*a+length*.13)+roughness);
      const normal=u.clone().multiplyScalar(cos(a)).addScaledVector(v,sin(a));
      const q=p.clone().addScaledVector(normal,r);
      const h=.78+.12*cos(a)+.05*groove+.12*rnd();
      const id=batch.vertex(q,bark,h,i/count+phase,.47+length/scale);
      if(i&&j)batch.quad(id-count-2,id-count-1,id,id-1);
      if(i===count||!growth||normal.z<-.35||rnd()>growth)continue;
      if(rnd()<.36)rosette(plants,q,normal,tangent,radius,rnd);
      else {
        const c=moss[Math.floor(moss.length*rnd())];
        for(let k=0;k<5;k++) {
          const root=q.clone().addScaledVector(tangent,rnd()*3-1.5).addScaledVector(normal,-.25);
          const dir=normal.clone().addScaledVector(tangent,rnd()-.5).addScaledVector(yAxis,rnd()*.5).normalize();
          shoot(plants,root,dir,(1.1+2.1*rnd())*(q.x<-67?1.59:1),c,rnd);
        }
      }
    }
  }
}

// A gently rising limb with localized pads of bark worn to the diagonal
// toe arcs. Blend those short saddles into the surrounding wood in depth
// while keeping the growth lines continuous along the length of the limb.
function perchingBough(batch,plants,rnd) {
  const sections=64,colour=new Color('#d5cab7');
  let row=0;
  for(let x=-148;x<309;) {
    const dx=x-(x<0?-55:x<86?55:117), near=abs(dx);
    const pad=1-smoothstep(near,13,23);
    const radius=9+3*smoothstep(-x,54,137)-3*smoothstep(x,109,270);
    const y=-10+(1-pad)*(1.3*sin(x*.032)-17*smoothstep(-x,56,144)+23*smoothstep(x,130,305));
    const z=(1-pad)*(2.4*sin(x*.047)-19*smoothstep(-x,61,143)-22*smoothstep(x,135,300));
    for(let i=0;i<=sections;i++) {
      const a=tau*i/sections,cosA=cos(a),sinA=sin(a);
      const n=V(0,cosA,sinA);
      const grain=sin(5*a+.017*x)+.6*sin(11*a-.035*x)+.55*sin(19*a+.17*x);
      const r=radius+.29*grain+.21*(rnd()-.5)*sin(.5*a);
      const p=V(x,y+r*cosA,z+r*sinA);
      p.z=lerp(p.z,14.9*sinA,pad);
      if(pad&&cosA>0) {
        const cross=abs(.890835*dx-.45433*p.z),along=abs(.45433*dx+.890835*p.z);
        const match=pad*(1-smoothstep(cross,11.1,20))*(1-smoothstep(along,9.1,15))
          *(1-smoothstep(abs(p.z),11.7,14.9));
        const h=cross<9.5?Math.sqrt(100-cross*cross):max(.18,3.1225-3.34*(cross-9.5));
        p.y=lerp(p.y,-10+h,match);
      }
      const id=batch.vertex(p,colour,.78+.11*cosA+.051*grain+.14*rnd(),i/sections,1+x/68);
      if(i&&row)batch.quad(id-sections-2,id-sections-1,id,id-1);
      if(near<15||sinA<-.11||rnd()>.0098)continue;
      if(rnd()<.32)rosette(plants,p,n,V(1,0,0),radius,rnd);
      else for(let j=0;j<5;j++){
        const q=p.clone().add(V(rnd()*2-1,-.12,0));
        const direction=V(rnd()-.5,n.y+.41,n.z).normalize();
        shoot(plants,q,direction,1.3+rnd()*2.21,moss[Math.floor(moss.length*rnd())],rnd);
      }
    }
    row++;
    x+=near<15?.66:(abs(x)<160?1.35:3);
  }
}
function branches(bark,plants,rnd) {
  perchingBough(bark,plants,rnd);
  const limb=(knots,segments,count,growth)=>willow(bark,plants,knots,rnd,{segments,count,growth});
  // Crotch and supporting arm. Both stay behind the near lip of the cup.
  limb([[-221,-193,-60,43],[-167,-101,-27,35],[-133,-40,-23,30],[-135,7,-38,23],
    [-149,51,-45,19],[-147,85,-48,17],[-136,117,-51,15],[-103,180,-53,13],[-69,242,-65,12]],147,36,.024);
  limb([[-143,43,-46,12],[-123,69,-37,10],[-113,93,-34,9],[-94,128,-28,8],
    [-75,143,-32,7],[-52,193,-37,5.1],[-43,276,-31,2]],82,26,.012);
  limb([[-153,-68,-31,22],[-106,-48,16,18],[-68,-43,43,17],
    [-23,-62,51,15],[18,-61,59,13],[64,-56,70,9.7],[97,-44,85,7.1],
    [154,-41,99,5.3],[212,-24,91,2.5],[302,-28,114,.23]],128,26,.012);
  limb([[-109,-49,15,13],[-94,-33,4,11],[-86,-21,-12,8.3],
    [-85,-8,-29,5.8],[-105,13,-53,2.8],[-112,18,-96,.1]],56,19,.013);
  limb([[-98,-46,14,14],[-78,-44,66,12],[-58,-48,87,9],[-43,-64,136,7],
    [-28,-75,150,5],[44,-82,186,.1]],68,19,.011);
}
// Midrib and side veins sit on the rolled leaf. The older, wider litter
// leaves have warped margins and triangles torn away along the edges.
function leaf(batch,p,along,outward,colour,size,rnd,fresh=false) {
  const width=size*(fresh?.11+.045*rnd():.13+.12*rnd()),phase=tau*rnd();
  const curl=fresh?-.25:(rnd()-.35)*.46;
  const cross=V(0,0,0).crossVectors(along,outward).normalize();
  const axis=t=>p.clone().addScaledVector(along,size*(fresh?t:t-.5))
    .addScaledVector(outward,curl*size*(fresh?t:t-.38)**2+sin(t*PI)*2.1)
    .addScaledVector(cross,1.44*cos(4*t+phase)*(fresh?t:1));
  function surface(t,s) {
    const w=width*max(.01,sin(PI*t))**.69;
    const edge=s*(.92+.069*sin(t*24+phase+s*2));
    const roll=w*(.26*edge**2+.09*sin(9*t+phase)*edge) + .18*cos(43*t-abs(s)*3);
    return axis(t).addScaledVector(cross,w*edge).addScaledVector(outward,roll);
  }
  for(let j=0;j<=14;j++)for(let k=-3;k<=3;k++){
    const t=j/14,s=k/3;
    const q=surface(t,s*(abs(k)===3&&!fresh?.81+.30*rnd():1));
    const light=fresh?.82+.32*t+.08*rnd():.61+.44*rnd();
    const n=batch.vertex(q,colour,light*(k===0?1.23:1),t+.001,s);
    if(j&&k>-3&&(fresh||!(k===-2||k===3)||rnd()>.08))batch.quad(n-8,n-7,n,n-1);
  }
  const vein=colour.clone().multiplyScalar(1.47);
  batch.blade(Array.from({length:13},(_,j)=>surface(j/12,0).addScaledVector(outward,.19)),.22,vein,outward);
  for(const s of [-1,1])for(let j=0;j<5;j++){
    const t=.13+j*.145;
    batch.blade([0,.33,.66,1].map(q=>surface(t+q*.15,s*q*.8).addScaledVector(outward,.18)),
      .073,vein,outward);
  }
}

// Slender shoots at the edge of the frame. Two bending modes keep every
// petiole fixed to its stem and give the larger leaf tips more free travel.
function newGrowth(batch,rnd,pick) {
  const wind=[[],[]];
  function sprig(knots,side,count) {
    const curve=new CatmullRomCurve3(knots);
    const wood=Array.from({length:19},(_,i)=>curve.getPoint(i/18));
    const start=batch.pos.length;
    batch.blade(wood,.78,new Color('#7f6d35'),zAxis,.4);
    batch.blade(wood,.62,new Color('#71612b'),yAxis,.3);
    for(let j=0;j<2;j++)for(let i=start;i<batch.pos.length;i++)wind[j].push(0);
    for(let i=0;i<count;i++) {
      const t=.24+i*.73/count,sign=i%2?-1:1;
      const origin=curve.getPoint(t);
      const direction=V(sign*.59+side*.38,-.34+rnd()*.82,sign*rnd()*.96+.32).normalize();
      const normal=V(rnd()*.4-.2,1.,.79+rnd()*.64).normalize();
      normal.addScaledVector(direction,-direction.dot(normal)).normalize();
      const len=13+rnd()*14;
      const first=batch.pos.length;
      leaf(batch,origin,direction,normal,pick(willowLeaves),len,rnd,true);
      const phase=side*.46+i*.72;
      for(let n=first;n<batch.pos.length;n+=3) {
        const distance=Math.hypot(batch.pos[n]-.001*origin.x,batch.pos[n+1]-.001*origin.y,batch.pos[n+2]-.001*origin.z);
        const offset=.0022*(distance*1000/len)**1.72;
        wind[0].push(offset*.66,offset*sin(phase),offset*.31);
        wind[1].push(offset*.19,offset*cos(phase),-offset*.61);
      }
    }
  }
  sprig([V(-94,128,-28),V(-64,122,-53),V(-35,111,-74),V(-8,103,-84)],1,10);
  sprig([V(-120,75,-36),V(-114,85,-53),V(-107,90,-77),V(-87,98,-88)],1,5);
  sprig([V(98,-44,85),V(108,-29,75),V(117,-23,67),V(131,-15,54)],-1,7);
  return wind;
}

// A feather moss shoot with branching stems and tiny lanceolate leaves.
function shoot(batch,root,direction,length,colour,rnd,lush=false) {
  const side=V(0,0,0).crossVectors(direction,abs(direction.z)>.87?yAxis:zAxis).normalize();
  const lift=V(0,0,0).crossVectors(side,direction);
  const curve=(rnd()-.5)*.86,phase=rnd()*tau;
  const stalk=t=>root.clone().addScaledVector(direction,length*t)
    .addScaledVector(side,length*t*t*curve).addScaledVector(lift,.4*sin(t*4+phase));
  batch.blade([0,.25,.50,.75,1].map(stalk),.16,colour,side,.36,.66);
  const count=lush?15:7;
  for(let j=0;j<count;j++) {
    const t=.12+j*.84/count;
    const a=j*2.44+phase,spread=(.72+rnd()*.95)*(1.2-.64*t);
    const axis=side.clone().multiplyScalar(cos(a)).addScaledVector(lift,sin(a));
    const base=stalk(t),mid=stalk(t+.1).addScaledVector(axis,spread*.62);
    const end=stalk(t+.19).addScaledVector(axis,spread);
    const shade=(.46+.84*t)*(.76+.48*rnd());
    batch.blade([base,mid,end],.14+rnd()*.14,colour,axis,.32,shade);
    if(lush && j%3===0)batch.blade([mid,mid.clone().addScaledVector(side,.66).addScaledVector(direction,.92),
       end.clone().addScaledVector(side,.52).addScaledVector(direction,1.22)],.18,colour,lift,.72,shade*1.08);
  }
}

function weave(batch,rnd,pick) {
  // A mass of leaves in the base, then exposed curling rims and broken tips.
  for(let j=0;j<89;j++){
    const a=tau*rnd(),t=.421+.406*rnd(),flat=t<.52;
    const p=cup(a,t,.3+rnd()*.85),u=V(-sin(a),rnd()*.85-.52,cos(a)).normalize();
    const n=V(cos(a),flat?2.75:.52,sin(a)).normalize();
    leaf(batch,p,u,n,pick(litter),13+18*rnd(),rnd);
  }
  for(let j=0;j<2250;j++){
    const lining=j<1310,small=j<327;
    const a=tau*rnd(),t=lining?(small?.085+.26*rnd():.15+.27*rnd()):.30+.49*rnd();
    const waviness=(lining?.048:.115)*(rnd()-.5)*2;
    const span=(.31+1.65*rnd())*(rnd()>.5?1:-1);
    const offset=.12+2.52*rnd(),phase=rnd()*tau;
    const points=[];
    for(let i=0;i<=22;i++) {
      const f=i/22;
      const angle=a+f*span;
      const layer=t+waviness*(f-.5)+.018*sin(4.5*f+phase)+.005*cos(13*f+phase);
      const q=cup(angle,layer,offset+.52*sin(f*14+phase));
      const ragged=smoothstep(f,.79,1)*max(0,offset-1.25);
      q.y+=ragged*3.4*sin(phase)+.21*sin(f*13+phase);
      q.x+=ragged*cos(phase)*5;
      q.z+=ragged*sin(phase)*5;
      points.push(q);
    }
    const width=(small?.062:lining?.213:.279)*(.43+1.21*rnd());
    const normal=V(cos(a),t<.50?1.77:.28,sin(a)).normalize();
    const pigment=pick(small?hair:(rnd()>.48?straw:roots));
    batch.blade(points,width,pigment,normal,(rnd()-.5)*3.6,lining?.85:1);
  }
  // Clustered tufts leave windows onto the previous layers. The inner
  // hair lining stays distinct from the thick and loosely packed sides.
  for(let j=0;j<216;j++){
    const a=tau*rnd(),t=.332+.403*rnd();
    const c=pick(moss);
    const density=6+Math.floor(rnd()*13);
    for(let k=0;k<density;k++){
      const b=a+(rnd()-.5)*.26,f=t+(rnd()-.5)*.068;
      const out=smoothstep(f,.42,.58);
      const p=cup(b,f,.23+rnd()*1.4);
      const growth=V(cos(b)*out+rnd()-.48,1.23-out+rnd()-.6,sin(b)*out+rnd()-.49).normalize();
      shoot(batch,p,growth,2.4+rnd()*4.6,k%5===0?pick(moss):c,rnd);
    }
  }
}

function carriedMoss(batch,rnd,pick) {
  const bright=palette('63802d 90a12c 789128 8a9630 728336 7f8d2a');
  for(let i=0;i<37;i++){
    const side=rnd()<.40?-1:1;
    const p=V(.36*rnd(),-.55*rnd(),.7*rnd());
    const q=V(side*(.22+.66*rnd()),-.44-rnd(),rnd()*.79-.34).normalize();
    shoot(batch,p,q,3.1+7.1*rnd(),pick(bright),rnd,true);
  }
  for(let i=0;i<15;i++){
    const span=8+rnd()*11,phase=tau*rnd();
    const path=Array.from({length:12},(_,k)=>{
      const t=k/11;
      return V(t*span*(sin(phase)+.33),-span*t*(.36+.47*t)+t*1.4*sin(t*8+phase),
        t*(span*.51*cos(phase)+1.6*sin(4*t+phase)));
    });
    batch.blade(path,.057+.225*rnd(),pick(roots),zAxis,.6);
  }
}

function morph(mesh,targets) {
  mesh.geometry.morphTargetsRelative=true;
  mesh.geometry.morphAttributes.position=targets.map(values=>new Float32BufferAttribute(values,3));
  mesh.updateMorphTargets();
  return mesh;
}

// A few springy stems at the point of contact respond to the same brush,
// press and scratch events as the soundtrack. The roots never move.
function lipMoss(root,material,rnd,pick) {
  const batch=new Batch(), bend=[];
  for(let j=0;j<57;j++) {
    const a=rnd()*tau,d=8*Math.sqrt(rnd());
    const p=V(1+d*cos(a),4.0+rnd()*.66,12+d*sin(a));
    const n=V(.24*cos(a),1,.4*sin(a)).normalize();
    shoot(batch,p,n,6+rnd()*5.6,pick(moss),rnd,true);
  }
  // A loose wisp projects above the low rim, held by the shorter moss.
  for(let j=0;j<8;j++) {
    const p=V(1+1.6*(rnd()-.5),5.7,12+1.8*(rnd()-.5));
    shoot(batch,p,V(.08*(rnd()-.5),1,.18*(rnd()-.5)),13.7+rnd()*3,pick(moss),rnd,true);
  }
  for(let i=0;i<batch.pos.length;i+=3) {
    const x=batch.pos[i]-.001,y=batch.pos[i+1],z=batch.pos[i+2]-.012;
    const weight=smoothstep(y,.007,.023)*(1-smoothstep(Math.hypot(x,z),.0028,.009));
    bend.push(weight*(x*.14+.0008),-.0024*weight,weight*(.0009+z*.13));
  }
  return morph(batch.finish(root,'Springy moss under the bill',material),[bend]);
}

export function createCourtshipNest(scene) {
  let state=742091;
  const rnd=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  const pick=list=>list[Math.floor(list.length*rnd())];
  const root=new Group();
  root.name='Low willow fork and European robin nest';
  scene.add(root);
  const woodBatch=new Batch(), base=new Batch(), strands=new Batch(), wisp=new Batch(), leaves=new Batch();
  branches(woodBatch,base,rnd);
  foundation(base,rnd);
  weave(strands,rnd,pick);
  carriedMoss(wisp,rnd,pick);
  const contacts=new Vector4();
  const bark=willowMaterial(contacts),fibres=plantMaterial();
  woodBatch.finish(root,'Willow · continuous perching bough and fork',bark);
  base.finish(root,'Lichen, bark moss and leaf mould',fibres);
  strands.finish(root,'Folded leaves, roots, moss and cup lining',fibres);
  const spring=lipMoss(root,fibres,rnd,pick);
  const wind=newGrowth(leaves,rnd,pick);
  const shoots=morph(leaves.finish(root,'Young willow leaves',fibres),wind);
  const tuft=wisp.finish(root,'Loose moss · tucked into the back rim',fibres);
  // A live bending target lets the trailing fibres fold against the cup
  // while the point gripped between the mandibles stays in place.
  const pos=tuft.geometry.attributes.position;
  const compression=[];
  for(let i=0;i<pos.count;i++){
    const down=max(0,-pos.getY(i));
    const amount=smoothstep(down,.001,.008);
    compression.push(amount*(pos.getX(i)*.23+.00052),down*.36*amount,down*amount*.46);
  }
  morph(tuft,[compression]);
  const dropPoint=V(.001,.025,.012);
  const press=(t,start,end)=>smoothstep(t,start-.15,start)*(1-smoothstep(t,end,end+.22));
  const ring=(t,frequency,decay)=>t>0?sin(t*frequency)*Math.exp(-decay*t):0;
  function sample(t,actors) {
    // Relative displacements, evaluated from film time even when seeking.
    // Keep a soft contact term under each pad and fade it on release.
    const pads=actors?.pads;
    contacts.set(pads?.left??0,pads?.right??0,pads?.left==null?0:1,
      pads?.right==null?0:1-smoothstep(pads.height,.1,8));
    const rustle=press(t,10.60,11.02);
    const landing=ring(t-14.53,32,9)+ring(t-14.74,32,7);
    shoots.morphTargetInfluences[0]=.23*sin(t*2.3)+.44*sin(t*15)*rustle+.51*landing;
    shoots.morphTargetInfluences[1]=.24*cos(t*3.12)+.36*cos(t*19)*rustle+.24*landing;
    const release=t-9.94;
    const settling=smoothstep(release,0,.18);
    const finalPress=press(t,29.39,29.83);
    const tucked=smoothstep(t,29.83,30.07);
    const scratch=ring(t-30.42,51,16);
    spring.morphTargetInfluences[0]=.8*press(t,7.32,7.63)+press(t,9.67,10.13)
      +.9*finalPress+.27*tucked+.14*scratch;
    tuft.visible=t>=6;
    if(release<0&&actors?.leftBill) {
      tuft.position.copy(actors.leftBill);
      root.worldToLocal(tuft.position);
    } else {
      // The free end springs up only as the bill lifts clear. The third
      // visit puts it at the same contact point, then beds it down.
      const free=smoothstep(t,10.13,10.34)*(1-finalPress)*(1-tucked);
      tuft.position.copy(dropPoint);
      tuft.position.y+=free*(.00125+.00065*ring(t-10.14,33,11))-.002*tucked+.00057*scratch;
      tuft.position.z+=.0011*tucked;
    }
    const fold=1-smoothstep(tuft.position.y,.025,.041);
    tuft.morphTargetInfluences[0]=fold*(.74+.16*settling+.10*finalPress);
    const sway=(1-settling)*(.13*sin(9*t)+.045*sin(14*t+.1)+.21*ring(t-8.14,39,10));
    tuft.rotation.set(.13*fold+sway,.08+.28*settling,.16+sway-.39*settling-.23*finalPress+.05*scratch);
  }
  function dispose() {
    root.removeFromParent();
    root.traverse(part=>part.geometry?.dispose());
    bark.dispose();
    fibres.dispose();
  }
  sample(0);
  return {sample,dispose};
}
