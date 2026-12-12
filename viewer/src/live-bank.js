import {Vector3,MathUtils} from 'three';
import {clock,cameraRail} from '../scripts/sunwing-rail.js';
import {direction,touchdown} from '../scripts/sunwing-portrait.js';
import {lift,approach} from '../scripts/sunwing-cut.js';

const {smootherstep:ease}=MathUtils;
// Animation time is monotone through the hold on the sun. Reconstruct the
// presentation time after stepping or changing speed without quantizing a pose.
export function screenTime(seconds){
  if(seconds<=0)return 0;
  if(seconds>=clock(14))return 14+seconds-clock(14);
  let a=0,b=14;
  for(let i=0;i<30;i++){
    const m=(a+b)/2;
    if(clock(m)<seconds)a=m;else b=m;
  }
  return (a+b)/2;
}

export function makeBank(){
  const axisX=new Vector3(1,0,0),axisY=new Vector3(0,1,0),axisZ=new Vector3(0,0,1);
  const up=new Vector3(),eye=new Vector3(),point=new Vector3(),arm=new Vector3();
  const offset=new Vector3(),start=new Vector3(),startArm=new Vector3();
  let joining=0,locked=false,initialRoll=0;
  const bank={seconds:0,roll:0,light:0,display:0,rate:1,
    // Return the requested change in animation time. The mixer still splits
    // it at the real takeoff, cruise and landing boundaries.
    step(dt){
      const delta=clock(bank.display+dt)-bank.seconds;
      bank.rate=dt>0?Math.max(0,delta/dt):bank.rate;
      return Math.max(0,delta);
    },
    advance(dt){
      bank.seconds+=dt;
      bank.display=screenTime(bank.seconds);
    },
    release(dt){
      bank.composing=false;
      locked=false;
      bank.roll*=Math.exp(-dt*6);
      bank.light*=Math.exp(-dt*7);
    },
    follow(camera,focus,pos,eyes,feet,dt){
      bank.composing=true;
      const t=bank.display,rail=cameraRail(t);
      if(!locked){
        start.subVectors(focus,pos);
        startArm.subVectors(camera.position,focus);
        initialRoll=bank.roll;
        joining=0;locked=true;
      }
      joining=Math.min(1,joining+dt/.54);
      const join=ease(joining,0,1);
      const narrow=Math.max(1,1.23/camera.aspect);
      point.copy(pos).add(offset.set(rail.x,59+rail.y,rail.z).multiplyScalar(.001));
      up.set(0,1,0).applyAxisAngle(axisZ,rail.roll)
        .applyAxisAngle(axisX,-rail.el).applyAxisAngle(axisY,rail.az);
      point.addScaledVector(up,-.009*rail.room);
      const shot=t+lift<approach?
        {arm:direction(rail.az,rail.el),dist:rail.dist,roll:rail.roll}:
        touchdown(t+lift,{target:point,feet,eye:eyes.L.getWorldPosition(eye),pos,rail});
      const reserve=1+.055*ease(t,.1,1.2)*(1-ease(t,11.5,12.7));
      const aspect=1+(narrow-1)*(1-.32*ease(t,11.5,12.92));
      const dist=shot.dist*reserve*aspect;
      arm.copy(shot.arm);
      // Blend relative to the flying body, so resuming Follow after an
      // orbit never leaves the target behind in the clearing.
      if(join<1){
        const r=startArm.length();
        const delta=startArm.clone().normalize();
        const angle=delta.angleTo(arm);
        if(angle>.0001){
          const axis=new Vector3().crossVectors(delta,arm);
          if(axis.lengthSq()<1e-10)axis.crossVectors(delta,Math.abs(delta.y)<.98?axisY:axisZ);
          arm.copy(delta).applyAxisAngle(axis.normalize(),angle*join);
        }
        arm.multiplyScalar(MathUtils.lerp(r,dist,join));
        focus.copy(pos).add(start).lerp(point,join);
      }else{
        arm.multiplyScalar(dist);
        focus.copy(point);
      }
      camera.position.copy(focus).add(arm);
      bank.roll=MathUtils.lerp(initialRoll,shot.roll,join);
      bank.light=rail.glint*join;
    }
  };
  return bank;
}
