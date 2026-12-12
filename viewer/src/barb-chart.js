// A branch is a level set, indexed by the station where it leaves the
// shaft. The UV of the body pigment is deliberately independent of this
// local coordinate. Density is a groom control, not a species measurement.
const {sin,cos,floor,abs}=Math;
export const chartScale=name=>name.startsWith('Orbital_')?34:name.includes('crown')?57:78;
export const tileCode=(u,v)=>floor(u*4)+4*floor((1-v)*2);

function rowShift(t,x,theta){
  return .202*sin(17*t+theta)+.097*sin(41*t+theta*2.33)+.19*x*sin(13*t+5*x+theta);
}
export function branchFamily(tile,side,scale,density=100){
  const theta=(tile%4)*2.11+floor(tile/4)*3.73+side*.44;
  const d=Math.max(16,scale*density/100*(1+.071*sin(theta+1)));
  const slew=.278+.049*sin(theta*.93), curl=.111+.038*cos(theta), slope=.174+.043*sin(2.25*theta);
  const offset=x=>x*(slew+x*curl+.012*sin(x*7+theta));
  const stretch=x=>1+slope*x;
  const lane=(u,s)=>{
    const x=abs(u),t=(s-offset(x))/stretch(x);
    return d*t+rowShift(t,x,theta)+theta*.39;
  };
  function at(n,u){
    // Monotone under every slider setting. Three Newton steps give a
    // residual well below the precision of the float32 shaft coordinates.
    const x=abs(u),b=n-theta*.39;
    let t=b/d;
    for(let i=0;i<3;i++){
      const error=t*d+rowShift(t,x,theta)-b;
      const grad=d+3.434*cos(17*t+theta)+3.977*cos(41*t+theta*2.33)+2.47*x*cos(13*t+5*x+theta);
      t-=error/grad;
    }
    return offset(x)+t*stretch(x);
  }
  return {lane,at,tile,side,theta,d};
}

// Keep the shader evaluation independent of the host's inverse solve, so the
// registration test can check both implementations against one another.
export const branchGLSL=`
float barbStation(vec2 vane,float angle){
  float x=abs(vane.x);
  float shift=x*(.278+.049*sin(angle*.93)+x*(.111+.038*cos(angle))+.012*sin(x*7.+angle));
  return (vane.y-shift)/(1.+x*(.174+.043*sin(2.25*angle)));
}
float barbIndex(vec2 vane,float theta,float rows){
  float d=max(16.,rows*(1.+.071*sin(theta+1.)));
  float t=barbStation(vane,theta),x=abs(vane.x);
  float offset=.202*sin(17.*t+theta)+.097*sin(41.*t+theta*2.33)+.19*x*sin(13.*t+5.*x+theta);
  return d*t+offset+theta*.39;
}
`;
