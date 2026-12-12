import {mountStudies} from './live-studies.js';
import './style.css';
import './plumage-lab.css';
import './field-links.css';
import './explore.css';
import { createBirdScene, FLIGHT_PLAYBACK_SPEED } from './scene.js';
import { createRecordedTrack } from './recorded-track.js';
import { createVoicePlayback } from './voice-playback.js';
import { createPlumageSettings, TRACTS, SUNWING } from './plumage-settings.js';
import { mountPlumageLab } from './plumage-lab.js';

const ASSETS = import.meta.env.BASE_URL + 'assets/';
const FLIGHT_MOTIONS = new Set(['flight', 'takeoff', 'wingbeats', 'land']);
const icons = {
  perch: '<path d="M3 19c4-2 6-5 9-9 1.5-2 3-4 5-4 2.7 0 3.5 2.5 2 4.2-.4.5-.9.8-1.5 1-.8 3.4-3.1 6.2-7.5 6.2l-3 1.4H3z"/><path d="m19.7 7.9 2.4.6-2.4 1.4M13 17.4l1 3 2.4.2m-8 1 12-1.8"/><circle cx="17.1" cy="7.9" r=".45" fill="currentColor"/>',
  look: '<path d="M8 16c1.7-1 2.9-3.2 3.5-6.1C12 7 13.6 6 16 6c2.2 0 3.5 1.2 3.8 3l2.2 1-2.6 1.1c-.9 2.8-2.2 4.7-4.7 5.9M5 12a9 9 0 0 1 10-8M4 8l.6 4.3L9 12m13 4c-2 3-5 4.5-10 4.5-3 0-6-1.5-7-3.1"/><circle cx="16.7" cy="8.3" r=".5" fill="currentColor"/>',
  hop: '<path d="M3 19c.5-2 2-3 3-3 1.4 0 2.2.6 3 2m-6 3h2m4-3 3-2c2-1.4 4.7-2.7 6.2-3.3 1-1 1.2-2.8 1-4.4l2.7-1.2-2.5-1c-1.3-1.7-4.9-2.1-6.4 1.1l-3 2.4-4.3 1.2 3.5 1.9z"/><path d="m14 16 1 2.6-2 1.5m4.2-4.9 1.3 2.3-1.2 1.9"/>',
  takeoff: '<path d="M3 12h5m-3 4h4m1 4c2-2 2.8-4.8 1.6-7.4L7 8.4c3-1.8 7-.8 9 1.4 1-2.2 3.7-3.2 5-1.1l2 .9-2.1 1.2C19.6 16 16 19 10 20Z"/>',
  wingbeats: '<path d="M12 13c2.2-1.9 4-3.8 5.7-4.4L22 6.9c-.4 3.5-2.7 6.3-6.7 8.8L14 20h-4l-1.2-4.3C4.6 13.2 2.5 10.4 2 6.9l4.3 1.7c1.8.6 3.5 2.5 5.7 4.4Z"/><path d="m4 10 4 1m12-1-4 1"/>',
  land: '<path d="M3 10l6 1c2.2-.5 3.8-1.7 5.5-3.7 1.4-1.7 3.4-1.3 4.9.5l2.1.7-2.1 1.1c-.9 2.6-3.4 4.6-7 4.8L6 15l3-2.6zM14 14v6m-2-2 2 2 2-2M5 22h16"/>',
  eye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  blink: '<path d="M3 11c2.5 3.4 5.5 5 9 5s6.5-1.6 9-5M6 14l-2 3m8-1v4m6-6 2 3"/>',
  in: '<path d="M12 5v14M5 12h14"/>',
  out: '<path d="M5 12h14"/>',
  home: '<path d="M19 7a8 8 0 1 0 1 10m-1-13v4h-4"/>',
  wing: '<path d="M4 20c6-1 13-4 16-15-7 2-12 5-15 11m-1 4a37 37 0 0 1 8-8m1-2 5 1m-8 2 4 2"/>',
  play: '<path d="M8 5v14l12-7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5h3v14H8zM14 5h3v14h-3z" fill="currentColor" stroke="none"/>',
  more: '<path d="m6 9 6 6 6-6"/>',
};
function icon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

const motions = [
  ['idle', 'perch', 'Perch'], ['look', 'look', 'Look around'],
  ['hop', 'hop', 'Hop'], ['takeoff', 'takeoff', 'Take off'],
  ['wingbeats', 'wingbeats', 'Wingbeats'], ['land', 'land', 'Land'],
  ['blink', 'blink', 'Blink'], ['portrait', 'perch', 'Profile'],
];
const motionPanel = document.querySelector('#movement');
const stage = document.querySelector('#stage');
const status = document.querySelector('#stage-status');
const loading = document.querySelector('#loading');
let percent=-1;
function loadProgress(n){
  const whole=Math.floor(100*n);
  if(whole===percent||stage.dataset.failed)return;
  percent=whole;
  loading.textContent=n<1?'Loading the robin · '+whole+'%':'Preparing the feathers…';
  loading.style.setProperty('--progress',(100*n)+'%');
  loading.classList.add('has-progress');
}
const retry = document.querySelector('#retry');
retry.addEventListener('click',()=>location.reload());
const graphicsStatus=document.querySelector('#graphics-status');
let recoveryTimer,priorStatus;
function interrupted(active){
  if(stage.dataset.failed)return;
  clearTimeout(recoveryTimer);
  stage.toggleAttribute('data-interrupted',active);
  graphicsStatus.hidden=!active;
  if(active){
    priorStatus=status.textContent;
    status.textContent='Restoring';
    studies?.suspend();
    stopAudio();
    recoveryTimer=setTimeout(()=>{retry.hidden=false;},6000);
  }else{
    retry.hidden=true;
    if(status.textContent==='Restoring')status.textContent=priorStatus;
  }
}
function showUnavailable(message,error){
  if(!graphicsStatus.hidden)interrupted(false);
  stage.dataset.failed='true';
  loading.hidden=false;
  loading.textContent=message;
  retry.hidden=false;
  status.textContent=error.message;
}
const cameraButtons = [...document.querySelectorAll('[data-camera]')];
const focusButtons = [...document.querySelectorAll('[data-live-focus]')];
const focusToggles = [...cameraButtons.filter(button => button.hasAttribute('aria-pressed')), ...focusButtons];
let activeMotion='idle';
let pendingMotion=null;
const slowMotion=document.querySelector('#slow-motion');
const guideControl=document.querySelector('#feather-guides');
const clayView=document.querySelector('#clay-view');
const ruffleFeathers=document.querySelector('#ruffle-feathers');
const guideLegend=document.querySelector('#guide-legend');
const inspectWing=document.querySelector('#inspect-wing');
const wingInspection=document.querySelector('#wing-inspection');
const wingPhase=document.querySelector('#wing-phase');
const backlight=document.querySelector('#show-backlight');
const wingSides=[...wingInspection.querySelectorAll('[data-wing-side]')];
let selectedFocus='body';
let ready=false;
let scene=null,studies;
const studyBank={};
const plumage=createPlumageSettings(SUNWING);
let previousFocus='body';
let previousClay=false;
const lab=mountPlumageLab(plumage,{
  enter(){
    closeWingInspection();scene.stop();previousFocus=selectedFocus;
    previousClay=clayView.checked;
    if(previousClay)scene.setClayView(false);
  },
  leave(){
    if(previousClay)scene.setClayView(true);
    selectedFocus=previousFocus;scene.lookAt(selectedFocus);markCamera();
  },
  inspect(id,frame){
    selectedFocus=frame==='macro'?TRACTS[id].focus:'body';
    scene.inspectTract(id,frame);
    markCamera();
  },
  changed:id=>scene.plumageChanged(id),
  ruffle:()=>scene.ruffle(),
  measure:()=>scene.inspectPlumage(),
});

document.querySelector('#brand-icon').innerHTML = icon('perch');
for (const [action, shape, label] of motions) {
  const button=document.createElement('button');
  button.type='button';
  button.className='motion';
  button.dataset.motion=action;
  button.disabled=true;
  button.innerHTML = icon(shape) + `<span>${label}</span>`;
  button.addEventListener('click',()=>playMotion(action));
  motionPanel.append(button);
}
for (const button of focusButtons) button.addEventListener('click',()=>{
  moveCamera(button.dataset.liveFocus);
  if(button.dataset.liveFocus==='feathers'&&selectedFocus==='feathers')scene.ruffle();
});
for (const button of cameraButtons) {
  button.innerHTML=icon(button.dataset.camera);
  button.disabled=true;
  button.addEventListener('click',()=>moveCamera(button.dataset.camera));
}
const motionButtons=[...motionPanel.querySelectorAll('button')];
// The phone controls can sit a whole screen below the bird. Reveal the
// action before its first frame, even for a blink. Keep the current scroll
// position when the stage is already visible or someone is adjusting audio.
document.addEventListener('click',event=>{
  if(!ready||!event.target.closest('[data-motion],[data-live-focus],[data-world],#inspect-wing,#ruffle-feathers,#show-backlight,#chapters button,[data-lens]'))return;
  const rect=stage.getBoundingClientRect();
  const seen=Math.min(rect.bottom,innerHeight)-Math.max(0,rect.top);
  if(seen<Math.min(rect.height,innerHeight)*.95){
    stage.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  }
});
function markMotion(name) {
  activeMotion=name;
  for(const button of motionButtons){
    button.setAttribute('aria-pressed',String(button.dataset.motion===name));
  }
}
markMotion('idle');

function motionLabel(name){
  return motions.find(([id])=>id===name)?.[2]??'Flight';
}

function playMotion(name) {
  if(!ready) return;
  studies?.beforeCommand(name);
  closeWingInspection();
  const speed = FLIGHT_MOTIONS.has(name) ? FLIGHT_PLAYBACK_SPEED : 1;
  const result=scene.play(name,{ speed });
  if(result==='queued'){
    pendingMotion=name;
    status.textContent=`Queued · ${motionLabel(name)}`;
  }
}
function markCamera() {
  for(const button of focusToggles) {
    const preset = button.dataset.camera ?? button.dataset.liveFocus;
    button.setAttribute('aria-pressed', String(preset === selectedFocus));
  }
}
function moveCamera(cmd) {
  if(!ready)return;
  if(lab.open && cmd!=='in' && cmd!=='out')return;
  if(cmd==='in'||cmd==='out') scene.zoomBy(cmd==='in'?1:-1);
  else closeWingInspection();
  if(cmd==='home'){
    selectedFocus='body';
    scene.resetView();
  }
  if(focusToggles.some(button=>(button.dataset.camera ?? button.dataset.liveFocus)===cmd)){
    selectedFocus=selectedFocus===cmd?'body':cmd;
    scene.lookAt(selectedFocus);
  }
  markCamera();
}
stage.addEventListener('keydown',(e)=>{
  if(e.target!==stage || !ready || studies?.active==='pair') return;
  const rotation={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
  if(rotation) {
    e.preventDefault();
    scene.orbitBy(...rotation);
    return;
  }
  const cmd={'+':'in','=':'in','-':'out','0':'home'}[e.key];
  if(!cmd) return;
  e.preventDefault();
  moveCamera(cmd);
});
function pinFeather(e){
  if(!ready||studies?.active!=='perch'||e.target.tagName!=='CANVAS'||!wingInspection.hidden)return;
  if(scene.inspectPoint(e.clientX,e.clientY)){
    selectedFocus='surface';markCamera();
  }else if(!lab.open)moveCamera('home');
}
let tap,contact,ignoreDouble=0;
stage.addEventListener('dblclick',e=>{if(performance.now()>ignoreDouble)pinFeather(e);});
stage.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch')return;
  if(!e.isPrimary){tap=contact=undefined;return;}
  contact={x:e.clientX,y:e.clientY,t:performance.now()};
});
stage.addEventListener('pointercancel',()=>{tap=contact=undefined;});
stage.addEventListener('pointerup',e=>{
  if(e.pointerType!=='touch'||!e.isPrimary||!contact)return;
  const now=performance.now(),d=p=>Math.hypot(e.clientX-p.x,e.clientY-p.y);
  if(d(contact)>9||now-contact.t>280){tap=contact=undefined;return;}
  if(tap&&d(tap)<26&&now-tap.t<380){
    ignoreDouble=now+650;pinFeather(e);tap=undefined;
  }else tap=contact;
  contact=undefined;
});

function markWingSide(side) {
  backlight.setAttribute('aria-pressed',String(side==='sun'));
  for (const button of wingSides) button.setAttribute('aria-pressed', String(button.dataset.wingSide === side));
}

function closeWingInspection() {
  if (wingInspection.hidden) return;
  scene.closeWingStudy();
  wingInspection.hidden = true;
  markWingSide(null);
  inspectWing.textContent = 'Inspect wingbeat';
  inspectWing.setAttribute('aria-expanded', 'false');
  if (activeMotion === 'portrait') {
    selectedFocus = 'body';
    markCamera();
    scene.play('portrait');
  } else {
    status.textContent = 'Perched';
  }
}

function toggleWingInspection(phase=18) {
  if (!wingInspection.hidden) {
    closeWingInspection();
    return;
  }
  wingPhase.value = phase;
  wingPhase.setAttribute('aria-valuetext', phase+'% of a wingbeat');
  if (!scene.openWingStudy(Number(wingPhase.value) / 100)) return;
  selectedFocus = 'wing';
  markCamera();
  wingInspection.hidden = false;
  inspectWing.textContent = 'Close wing inspection';
  inspectWing.setAttribute('aria-expanded', 'true');
  status.textContent = 'Wing inspection';
  markWingSide('upper');
}

function sunView(){
  if(!wingInspection.hidden&&backlight.getAttribute('aria-pressed')==='true'){
    closeWingInspection();
    moveCamera('home');
    return;
  }
  if(!wingInspection.hidden)closeWingInspection();
  if(activeMotion==='look'||activeMotion==='blink')scene.stop();
  stopAudio();
  toggleWingInspection(33);
  if(wingInspection.hidden)return;
  scene.showWingStudySide('sun');
  markWingSide('sun');
}
backlight.addEventListener('click',sunView);
inspectWing.addEventListener('click', () => toggleWingInspection());
wingPhase.addEventListener('input', () => {
  wingPhase.setAttribute('aria-valuetext', `${wingPhase.value}% of a wingbeat`);
  scene.seekWingStudy(Number(wingPhase.value) / 100);
});
for (const button of wingSides) button.addEventListener('click', () => {
  scene.showWingStudySide(button.dataset.wingSide);
  markWingSide(button.dataset.wingSide);
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || wingInspection.hidden || document.querySelector('dialog[open]')) return;
  closeWingInspection();
  inspectWing.focus();
});

try {
  scene=createBirdScene(stage,{
    plumage,onLoadProgress:loadProgress,onInterruption:interrupted,
    onPrepare:()=>{loading.textContent='Lighting the perch…';},
    onReady:({canRuffle})=>{
      scene.setSlowMotion(slowMotion.checked);
      ready=true; stage.dataset.ready='true'; loading.hidden=true;status.textContent='Perched';
      for(const button of [...motionButtons,...cameraButtons,...focusButtons,slowMotion,guideControl,clayView,inspectWing,backlight]) button.disabled=false;
      ruffleFeathers.disabled=!canRuffle;
      const options = new URLSearchParams(location.search);
      const initialView = options.get('view')??'perch';
      if (['feathers', 'crown', 'eye', 'foot', 'bill', 'breath','breast','shoulder','cheek','ruffle'].includes(initialView)) moveCamera(initialView);
      if (options.get('material') === 'clay') {
        clayView.checked=true;
        scene.setClayView(true);
      }
      if (initialView === 'wing'||initialView==='backlight') {
        toggleWingInspection(initialView==='backlight'?33:18);
        if(initialView==='backlight'){
          scene.showWingStudySide('sun');
          markWingSide('sun');
        }
      }
      if (initialView === 'portrait') {
        playMotion('portrait');
        const detail=options.get('detail');
        if(['cheek','shoulder','ruffle','eye','foot','feathers','crown','breast'].includes(detail))moveCamera(detail);
      }
      lab.ready(options.get('lab'));
      studies=mountStudies(scene,{
        bank:studyBank,fly:playMotion,stopAudio,
        prepare:()=>{
          closeWingInspection();
          if(lab.open)document.querySelector('.lab-close').click();
          if(clayView.checked){clayView.checked=false;scene.setClayView(false);}
          if(guideControl.checked){guideControl.checked=false;guideControl.dispatchEvent(new Event('change'));}
        },
      });
      if(options.has('inspect'))window.fieldPerch={inspect:()=>studies.snapshot(),seek:t=>studies.seek(t)};
      if(initialView==='courtship'||initialView==='pair')
        studies.openPair(options.get('t')??0,!options.has('t')&&!matchMedia('(prefers-reduced-motion: reduce)').matches,false);
      if(initialView==='flight'){
        studies.open('flight');
        studies.loop(options.get('repeat')==='1');
      }
    },
    onError:(error)=>{
      showUnavailable('The 3D view could not load.',error);
    },
    onAnimationStart:(name)=>{
      inspectWing.disabled = name !== 'idle' && name !== 'portrait';
      backlight.disabled=FLIGHT_MOTIONS.has(name)||name==='hop';
      pendingMotion=null;
      markMotion(name);
      if(FLIGHT_MOTIONS.has(name))studies?.flying(name);
      status.textContent=name==='idle'?'Perched':motionLabel(name);
    },
    onAnimationEnd:(name)=>{
      if(FLIGHT_MOTIONS.has(name))studies?.landed();
      if(name===activeMotion){
        inspectWing.disabled = backlight.disabled = false;
        markMotion('idle');
        status.textContent=pendingMotion?`Queued · ${motionLabel(pendingMotion)}`:'Perched';
      }
    },
  });
} catch(error) {
  showUnavailable('This browser could not create a 3D view.',error);
}

slowMotion.addEventListener('change',()=>scene.setSlowMotion(slowMotion.checked));
clayView.addEventListener('change',()=>scene.setClayView(clayView.checked));
ruffleFeathers.addEventListener('click',()=>scene.ruffle());
guideControl.addEventListener('change',()=>{
  scene?.setFeatherGuides(guideControl.checked);
  guideLegend.hidden=!guideControl.checked;
  if(guideControl.checked&&selectedFocus!=='wing')moveCamera('wing');
});

const voiceList=document.querySelector('#voice-list');
const audioStatus=document.querySelector('#audio-status');
const player=createRecordedTrack(null, 0);
const volume=document.querySelector('#audio-volume');
const mute=document.querySelector('#audio-mute');
const stop=document.createElement('button');
stop.type='button';
stop.id='audio-stop';
stop.textContent='Stop';
stop.setAttribute('aria-label','Stop recording');
stop.disabled=true;
mute.after(stop);

player.volume=Number(volume.value);
volume.addEventListener('input',()=>{player.volume=Number(volume.value);});
mute.addEventListener('click',()=>{
  player.muted=!player.muted;
  mute.setAttribute('aria-pressed',String(player.muted));
  mute.setAttribute('aria-label',player.muted?'Unmute recordings':'Mute recordings');
  mute.textContent=player.muted?'Sound off':'Sound on';
});

const voiceRows=new Map();
const listening=new Set(['playing','loading','buffering']);
let announced=null;
let motionAvailable=true;
const repertoireURL=new URL(ASSETS+'repertoire/',location.href);

function formatTime(seconds){
  const tenths=Math.round(seconds*10);
  return `${Math.floor(tenths/600)}:${((tenths%600)/10).toFixed(1).padStart(4,'0')}`;
}

function drawRange(row, seconds) {
  const now=Math.min(row.rec.duration,seconds);
  row.range.value=now;
  row.range.style.setProperty('--progress',`${100*now/row.rec.duration}%`);
  row.range.setAttribute('aria-valuetext',`${now.toFixed(1)} seconds of ${row.rec.duration.toFixed(1)}`);
  row.time.textContent=`${formatTime(now)} / ${formatTime(row.rec.duration)}`;
}

function paintAudio(id, phase='idle', seconds=0){
  const row=voiceRows.get(id);
  if(!row)return;
  const live=listening.has(phase);
  if(live!==row.live){
    row.live=live;
    row.play.innerHTML=icon(live?'pause':'play');
    row.play.setAttribute('aria-label',`${live?'Pause':'Play'} ${row.rec.name}`);
    row.element.classList.toggle('playing',live);
  }
  if(!row.scrubbing) drawRange(row, seconds);
}

const voicePlayback=createVoicePlayback(player,repertoireURL,({recording,previous,phase,error,time})=>{
  if(previous) paintAudio(previous.id);
  if(recording) paintAudio(recording.id,phase,time);
  stop.disabled=!recording || phase==='idle' || phase==='stopped';
  const state=`${recording?.id}:${phase}${phase==='paused'?`:${formatTime(time)}`:''}`;
  if(state===announced)return;
  announced=state;
  const title=recording?.name || 'recording';
  const messages={
    loading:`Loading ${title}`,
    buffering:`Buffering ${title}`,
    playing:`Playing ${title}${motionAvailable?'':' · motion unavailable'}`,
    paused:`Paused ${title} at ${formatTime(time)}`,
    ended:`${title} ended`,
    stopped:`Stopped ${title}`,
    error:`Could not play ${title}${error?.message?`: ${error.message}`:''}`,
  };
  audioStatus.textContent=messages[phase]||'';
  audioStatus.classList.toggle('visually-hidden',phase!=='error');
});
scene?.setVoiceClock?.(voicePlayback.sample);

function stopAudio(){
  voicePlayback.stop();
}
stop.addEventListener('click',stopAudio);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!player.paused)stopAudio();});
window.addEventListener('pagehide',stopAudio);

function startRecording(rec) {
  void voicePlayback.toggle(rec);
}

function recordingRow(rec) {
  const element=document.createElement('div');
  element.className='voice-row';
  element.dataset.recording=rec.id;
  const play=document.createElement('button');
  play.type='button';
  play.className='voice-play';
  play.addEventListener('click',()=>startRecording(rec));
  const label=document.createElement('div');label.className='voice-recording';
  const title=document.createElement('div');title.className='voice-title';title.textContent=rec.name;
  const range=document.createElement('input');
  range.type='range';range.min=0;range.max=rec.duration;range.value=0;range.step=.01;
  range.setAttribute('aria-label',`Seek ${rec.name}`);
  range.addEventListener('pointerdown',()=>{voiceRows.get(rec.id).scrubbing=true;});
  range.addEventListener('pointerup',()=>{voiceRows.get(rec.id).scrubbing=false;});
  range.addEventListener('pointercancel',()=>{voiceRows.get(rec.id).scrubbing=false;});
  range.addEventListener('input',()=>drawRange(voiceRows.get(rec.id),Number(range.value)));
  range.addEventListener('change',()=>{
    const row=voiceRows.get(rec.id);
    row.scrubbing=false;
    voicePlayback.seek(rec,Number(range.value));
  });
  const timeLabel=document.createElement('span');timeLabel.className='voice-time';
  const timeline=document.createElement('div');timeline.className='voice-timeline';
  timeline.append(range,timeLabel);
  label.append(title,timeline);
  label.title=rec.notes;
  const source=document.createElement('a');
  source.className='audio-credit';
  source.href=rec.source;
  source.target='_blank';source.rel='noopener noreferrer';
  source.title=[rec.author,rec.license,rec.id==='profile_song'?'Bill opening tracked from film. Other movements inferred.':''].filter(Boolean).join(' · ');
  source.textContent='↗';
  source.setAttribute('aria-label',`Recording source for ${rec.name}`);
  element.append(play,label,source);
  voiceRows.set(rec.id,{rec,element,play,range,time:timeLabel});
  paintAudio(rec.id);
  return element;
}
async function loadRepertoire(){
  try{
    const [manifest, motion]=await Promise.allSettled([
      fetch(new URL('manifest.json',repertoireURL)),
      fetch(new URL('motion.json',repertoireURL)),
    ]);
    if(manifest.status!=='fulfilled'||!manifest.value.ok)throw new Error('Recordings unavailable');
    const records=await manifest.value.json();
    if(motion.status==='fulfilled'&&motion.value.ok) {
      try {
        const bank=await motion.value.json();
        const complete=bank.rate>0&&bank.scale>0&&records.every(record=>(
          bank.tracks?.[record.id]?.samples?.length>=4
          &&Math.abs(bank.tracks[record.id].duration-record.duration)<0.011
        ));
        if(complete){voicePlayback.useBank(bank);Object.assign(studyBank,bank);}
        else motionAvailable=false;
      }catch{
        motionAvailable=false;
      }
    }else{
      motionAvailable=false;
    }
    const labels={breeding_song:'Spring song',tick:'Tick calls',contact:'Thin whistle',juvenile:'Juvenile peeps',subsong:'Quiet song'};
    for(const record of records)record.name=labels[record.id]||record.name;
    voiceList.replaceChildren();
    const core=['profile_song','breeding_song','tick'];
    core.map(id=>records.find(r=>r.id===id)).filter(Boolean).forEach(rec=>voiceList.append(recordingRow(rec)));
    const details=document.createElement('details');details.className='voice-more';
    const summary=document.createElement('summary');summary.innerHTML='More recordings'+icon('more');
    details.append(summary,...records.filter(r=>!core.includes(r.id)).map(recordingRow));
    const credits=document.createElement('a');credits.className='all-credits';credits.textContent='Recording credits and behaviour notes';
    credits.href=ASSETS+'repertoire/Recording%20provenance.md';credits.target='_blank';credits.rel='noopener noreferrer';
    details.append(credits);
    voiceList.append(details);
  }catch(error){
    voiceList.textContent=error.message;
  }
}
void loadRepertoire();

const detailDialog=document.querySelector('#detail-dialog');
const studyVideo=detailDialog.querySelector('video');
const studyTitle=detailDialog.querySelector('h2');
const studyStatus=detailDialog.querySelector('p');
const studyError=studyStatus.textContent;
let studyRequest=null, studyURL=null;
function studyMessage(message){
  studyStatus.textContent=message;
  studyStatus.hidden=!message;
}
studyVideo.addEventListener('error',()=>{
  if(studyVideo.hasAttribute('src'))studyMessage(studyError);
});
function releaseStudy(){
  studyRequest?.abort();
  studyRequest=null;
  studyVideo.pause();
  studyVideo.removeAttribute('src');
  studyVideo.load();
  if(studyURL)URL.revokeObjectURL(studyURL);
  studyURL=null;
  studyVideo.removeAttribute('aria-busy');
}
async function fetchStudy(name){
  // Only requested on opening a specific clip. Blob URLs support normal
  // seeking even when the file server ignores a Range header.
  const request=studyRequest=new AbortController();
  studyMessage('Loading the study…');
  studyVideo.setAttribute('aria-busy','true');
  try{
    const r=await fetch(ASSETS+'studies/'+name+'.mp4',{signal:request.signal});
    if(!r.ok)throw Error('Study '+r.status);
    const file=await r.blob();
    if(request!==studyRequest||!detailDialog.open)return;
    studyURL=URL.createObjectURL(file);
    studyVideo.src=studyURL;
    studyMessage('');
  }catch{
    if(request===studyRequest)studyMessage(studyError);
  }finally{
    if(request===studyRequest)studyVideo.removeAttribute('aria-busy');
  }
}
let returnFocus=null;
const studyNames={feather:'Feather motion',eye:'Eye motion',voice:'Breathing and song'};
for(const button of document.querySelectorAll('[data-study]')){
  button.addEventListener('click',()=>{
    returnFocus=button;
    stopAudio();
    studyTitle.textContent=studyNames[button.dataset.study];
    releaseStudy();
    detailDialog.showModal();
    void fetchStudy(button.dataset.study);
    scene?.setStudyOpen(true);
  });
}
detailDialog.addEventListener('close',()=>{
  if (detailDialog.open) return;
  releaseStudy();
  scene?.setStudyOpen(false);
  returnFocus?.focus();
});
