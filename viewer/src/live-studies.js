import './live-studies.css';
import {createRecordedTrack} from './recorded-track.js';
import {createWingSound} from './flight-sound.js';
import {beats,beatAt} from './courtship-stage.js';

const $=s=>document.querySelector(s);
const all=s=>[...document.querySelectorAll(s)];
function pressed(button,value){
  const next=String(value);
  if(button.getAttribute('aria-pressed')!==next)button.setAttribute('aria-pressed',next);
}
function label(element,value){
  if(element.textContent!==value)element.textContent=value;
}
const bounded=v=>Math.min(32,Math.max(0,Number(v)||0));

export function mountStudies(scene,{stopAudio,prepare,fly,bank}){
  const buttons=all('[data-world]'), lenses=all('[data-lens]');
  const play=$('#story-play'), timeline=$('#story-time'), elapsed=$('#elapsed');
  const sound=$('#story-audio'), air=$('.air-controls'), phase=$('#flight-phase');
  const wings=createWingSound();
  const airSound=$('#flight-sound');
  airSound.addEventListener('click',async()=>{
    try{pressed(airSound,await wings.toggle());}
    catch{airSound.textContent='Unavailable';airSound.disabled=true;}
  });
  const hold=$('#hold-air'), follow=$('#follow'), repeat=$('#loop-air');
  const audio=createRecordedTrack(import.meta.env.BASE_URL+'assets/repertoire/together.m4a',32);
  const stage=$('#stage'),pairStatus=$('#pair-status');
  let opening=0,preparing=false;
  function setupPair(active){
    preparing=active;
    pairStatus.hidden=!active;
    stage.toggleAttribute('data-pair-pending',active);
  }
  let world='perch', playing=false, audible=false, repeatAir=false, paused=false;
  let t=0,started=0,at=0,lastBeat=-1,raf=0,command='takeoff';
  const chapterButtons=beats.map(([start,name])=>{
    const b=document.createElement('button');
    b.type='button';
    b.innerHTML='<span>0:'+String(Math.floor(start)).padStart(2,'0')+'</span>'+name;
    b.addEventListener('click',()=>seek(start));
    $('#chapters').append(b);
    return b;
  });
  function lens(mode){
    scene.setFraming(mode);
    for(const b of lenses)pressed(b,b.dataset.lens===mode);
  }
  for(const b of lenses)b.addEventListener('click',()=>lens(b.dataset.lens));
  function paint(){
    const beat=beatAt(t);
    if(lastBeat!==beat){
      chapterButtons.forEach((b,i)=>b.setAttribute('aria-current',String(i===beat)));
      lastBeat=beat;
    }
    timeline.value=t;
    label(elapsed,t.toFixed(1)+' / 32 s');
    label(play,playing?'Pause':t>=32?'Replay':'Play');
  }
  function clock(ms){
    if(playing&&!preparing){
      t=audible?bounded(audio.currentTime):bounded(at+(ms-started)/1000);
      if(t>=32 || (audible && audio.ended)){playing=false;t=32;audio.pause();}
      paint();
    }
    return t;
  }
  function sync(){
    at=t;started=performance.now();
    if(!preparing && audible && playing){
      audio.currentTime=t;
      audio.play().catch(e=>{
        if(e.name==='AbortError'||world!=='pair')return;
        audible=false;sync();
        sound.textContent='Audio unavailable';
      });
    }else audio.pause();
    sound.textContent=audible?'Sound on':'Sound off';pressed(sound,audible);
    paint();
  }
  function seek(next){
    t=bounded(next);
    if(t>=32)playing=false;
    sync();
  }
  function toggle(){
    if(t>=32)t=0;
    playing=!playing;sync();
  }
  play.addEventListener('click',toggle);
  sound.addEventListener('click',()=>{audible=!audible;sync();});
  let dragging=false;
  timeline.addEventListener('pointerdown',()=>{
    dragging=playing;playing=false;sync();
  });
  timeline.addEventListener('input',()=>seek(timeline.value));
  function resumeDrag(){
    if(dragging&&t<32&&world==='pair'){playing=true;sync();}
    dragging=false;
  }
  timeline.addEventListener('pointerup',resumeDrag);
  timeline.addEventListener('pointercancel',resumeDrag);
  function select(name){
    if(world==='pair' && name!=='pair'){
      opening++;setupPair(false);playing=false;audio.pause();scene.setPair(null);
    }
    world=name;document.body.dataset.world=world;
    for(const b of buttons)pressed(b,world===b.dataset.world);
    const pair=world==='pair';
    $('.pair-notes').hidden=$('.story-controls').hidden=!pair;
    $('#open-plumage').disabled=pair||world==='flight';
    air.hidden=world!=='flight';
    if(air.hidden){cancelAnimationFrame(raf);wings.sample(null);}
  }
  function openPair(seconds,autoplay,withSound){
    stopAudio();prepare();
    if(world==='flight'){loop(false);scene.resetPerch();}
    const token=++opening;
    setupPair(true);
    // Fetch and decode in parallel with the second bird. Start from the first drawn frame.
    if(withSound&&autoplay)audio.prepare().catch(()=>{});
    const ready=scene.setPair(clock,bank,free=>lens(free===false?'cut':'free'));
    select('pair');lens('cut');
    t=bounded(seconds);playing=autoplay && t<32;audible=withSound;
    sync();
    Promise.resolve(ready).then(()=>{
      if(token!==opening||world!=='pair')return;
      setupPair(false);sync();
    });
  }
  function tick(){
    if(world!=='flight')return;
    const f=scene.snapshot().flight;
    wings.sample(f);
    if(f){
      const motion=f.key==='launch'?'Takeoff':f.key==='land'?'Landing':f.glide>.55?'Gliding':'Powered flight';
      const info=[f.light>.56?'Sunlit bank':motion];
      if(f.speed>0)info.push(f.speed.toFixed(1)+' m/s');
      if(f.glide<.55 && f.key==='cruise')info.push(f.hz.toFixed(1)+' Hz');
      label(phase,info.join('  ·  '));
      pressed(follow,f.tracking);
    }
    raf=requestAnimationFrame(tick);
  }
  function pause(){
    paused=!paused;
    scene.pauseFlight(paused);
    hold.textContent=paused?'Resume':'Pause';
  }
  hold.addEventListener('click',pause);
  $('#step-air').addEventListener('click',()=>{
    if(!paused)pause();
    scene.stepFlight();
  });
  follow.addEventListener('click',()=>scene.followFlight(follow.getAttribute('aria-pressed')!=='true'));
  function loop(on){repeatAir=Boolean(on);pressed(repeat,repeatAir);}
  repeat.addEventListener('click',()=>loop(!repeatAir));
  $('#speed').addEventListener('change',e=>scene.setFlightRate(e.target.value));
  function flying(name){
    if(name==='land')repeatAir=false;
    if(world!=='flight'){
      // The motion tiles can launch a flight as well as the Flight tab.
      // Stop a perched song, including a track still being decoded.
      stopAudio();
      select('flight');
      scene.followFlight(true);
      scene.setFlightRate($('#speed').value);
      $('#slow-motion').checked=false;scene.setSlowMotion(false);
      tick();
    }
    command=name;pressed(repeat,repeatAir);
    paused=false;scene.pauseFlight(false);hold.textContent='Pause';
  }
  function landed(){
    if(world!=='flight')return;
    select('perch');
    if(repeatAir && command!=='land')requestAnimationFrame(()=>{
      if(world==='perch'&&repeatAir)fly(command);
    });
  }
  function leave(){
    repeatAir=false;
    if(world==='flight')scene.resetPerch();
    select('perch');
  }
  function open(which){
    if(which==='pair'){openPair(0,true,true);return;}
    prepare();
    leave();
    if(which==='flight')fly('takeoff');
    else fly('idle');
  }
  for(const b of buttons){
    b.disabled=false;
    b.addEventListener('click',()=>open(b.dataset.world));
  }
  document.addEventListener('keydown',e=>{
    if(world==='perch'||e.altKey||e.metaKey||e.ctrlKey||$('dialog[open]'))return;
    if(e.key==='Escape'){leave();return;}
    if(e.target.closest('input,select,button,a,summary'))return;
    if(e.code==='Space'){e.preventDefault();world==='pair'?toggle():pause();}
    if(world==='pair'&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();playing=false;seek(t+(e.key==='ArrowLeft'?-1:1)/24);
    }
  },true);
  function suspend(){
    dragging=false;
    if(playing){playing=false;sync();}
    if(world==='flight'&&!paused)pause();
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();});
  select('perch');
  return {openPair,open,leave,landed,flying,loop,suspend,get active(){return world;},
    beforeCommand(name){
      if(world==='pair')leave();
      if(world==='flight'&&name!=='takeoff'){repeatAir=false;pressed(repeat,false);if(paused)pause();}
    },
    seek(next){playing=false;seek(next);},
    snapshot(){return {world,playing,audible,t,...scene.snapshot(true)};},
    dispose(){opening++;cancelAnimationFrame(raf);audio.dispose();wings.dispose();},
  };
}
