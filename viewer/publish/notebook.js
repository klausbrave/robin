(()=>{
const dialog=document.querySelector('dialog[aria-labelledby="large-title"]');
const large=document.querySelector('#large');
let shown=null;

function split(pair,position){
  const slider=pair.querySelector('input');
  slider.value=position;
  const labels=pair.querySelectorAll('.tags span');
  slider.setAttribute('aria-valuetext',slider.value+'% '+labels[0].textContent+', '+(100-slider.value)+'% '+labels[1].textContent);
  pair.style.setProperty('--at',slider.value+'%');
  labels[0].hidden=position<20;labels[1].hidden=position>80;
}
function bind(pair){
  const slider=pair.querySelector('input');
  split(pair,slider.value);
  slider.addEventListener('input',()=>split(pair,slider.value));
  if(pair.closest('dialog'))return;
  pair.querySelector('.expand').addEventListener('click',event=>{
    if(!dialog.showModal||event.ctrlKey||event.metaKey||event.shiftKey)return;
    event.preventDefault();
    const article=pair.closest('article,.entry');
    const wide=pair.cloneNode(true);
    wide.querySelector('.tools').remove();
    wide.querySelectorAll('img').forEach(img=>{img.removeAttribute('srcset');img.loading='eager';});
    shown=pair;
    document.querySelector('#large-title').textContent=article.querySelector('h2,h3').textContent;
    large.replaceChildren(wide);
    bind(wide);
    split(wide,slider.value);
    inspect(wide);
    dialog.showModal();
    wide.querySelector('input').focus({preventScroll:true});
  });
}

// Both images move together below the fixed comparison divider. Pan offsets
// are fractions of the viewport, so rotating a phone keeps the same detail.
function inspect(pair){
  const view=pair.querySelector('.sweep');
  const slider=view.querySelector('input');
  const help=dialog.querySelector('#pan-help');
  const buttons=dialog.querySelectorAll('[data-zoom]');
  let x=0,y=0,scale=1,drag=null;
  const clamp=n=>Math.max((1-scale)/2,Math.min((scale-1)/2,n));
  function pan(a,b){
    x=clamp(a);y=clamp(b);
    view.style.setProperty('--pan','translate('+x*100+'%,'+y*100+'%) scale('+scale+')');
  }
  function magnify(next){
    const delta=next/scale;
    scale=next;
    pan(x*delta,y*delta);
    buttons.forEach(button=>button.setAttribute('aria-pressed',+button.dataset.zoom===scale));
    view.classList.toggle('zoomed',scale>1);
    help.textContent=scale>1?'Drag the picture to pan or move the divider.':'Drag the divider to compare.';
  }
  buttons.forEach(button=>button.onclick=()=>magnify(+button.dataset.zoom));
  magnify(1);
  slider.setAttribute('aria-describedby','pan-help');
  slider.addEventListener('keydown',event=>{
    const movement={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
    if(scale===1||!event.shiftKey||!movement)return;
    event.preventDefault();
    pan(x+.1*movement[0],y+.1*movement[1]);
  });
  view.addEventListener('pointerdown',event=>{
    if(scale===1||!event.isPrimary||event.button!==0)return;
    const box=view.getBoundingClientRect();
    const divider=Math.abs(event.clientX-box.left-box.width*slider.value/100)<24;
    drag={divider,box,x,y,startX:event.clientX,startY:event.clientY};
    view.setPointerCapture(event.pointerId);
    slider.focus({preventScroll:true});
  });
  view.addEventListener('pointermove',event=>{
    if(!drag||!view.hasPointerCapture(event.pointerId))return;
    const {box,startX,startY}=drag;
    if(drag.divider)split(pair,Math.round((event.clientX-box.left)/box.width*100));
    else pan(drag.x+(event.clientX-startX)/box.width,drag.y+(event.clientY-startY)/box.height);
  });
  view.addEventListener('lostpointercapture',()=>{drag=null;});
}
document.querySelectorAll('.pair').forEach(bind);
dialog.querySelector('.dismiss').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',event=>{
  const rect=dialog.getBoundingClientRect();
  if(event.target===dialog&&(event.clientX<rect.left||event.clientX>rect.right||
    event.clientY<rect.top||event.clientY>rect.bottom))dialog.close();
});
dialog.addEventListener('close',()=>{
  if(shown){split(shown,large.querySelector('input').value);shown.querySelector('.expand').focus({preventScroll:true});}
  large.replaceChildren();shown=null;
});
// The public host returns a whole file even for partial requests. A plain
// video element can play that response, but some browsers report zero
// seekable time throughout. Request just the keyframes around the playhead
// when supported. Short studies and older engines use one seekable Blob.
const players=new WeakMap();
let requestedPlayer;
function moviePlayer(video){
  const file=video.src;
  const spec=video.dataset.segments?JSON.parse(video.dataset.segments):null;
  const type=spec&&'video/mp4; codecs="avc1.'+spec.codec+', mp4a.40.2"';
  const frame=video.closest('.movie');
  const cover=frame.querySelector('.play');
  let pending=null,inFlight=false,playing=false,backend=null,local='',stream;
  const play=()=>video.play().catch(()=>{video.controls=true;});
  function setSource(value){
    if(local)URL.revokeObjectURL(local);
    local=value?URL.createObjectURL(value):'';
    // Set the source first. Changing preload on the old source would kick
    // off a second, immediately abandoned download of the entire film.
    video.src=local||file;
    video.preload='auto';
  }
  function transfer(){
    if(video.readyState<1||!Number.isFinite(video.duration)||pending===null)return;
    const t=pending;pending=null;
    if(Math.abs(video.currentTime-t)>.0005)video.currentTime=t;
  }
  video.addEventListener('loadedmetadata',transfer);
  video.addEventListener('durationchange',transfer);
  const done=()=>frame.removeAttribute('aria-busy');
  video.addEventListener('canplay',done);
  video.addEventListener('seeked',done);
  async function whole(){
    if(inFlight)return;
    stream?.stop();stream=null;backend='file';inFlight=true;
    frame.setAttribute('aria-busy','true');
    try{
      const response=await fetch(file);
      if(!response.ok)throw Error('Movie unavailable');
      const fileBlob=await response.blob();
      setSource(fileBlob.type==='video/mp4'?fileBlob:fileBlob.slice(0,fileBlob.size,'video/mp4'));
    }catch{
      // Keep a direct player even if this browser cannot fetch local files.
      backend='native';setSource(null);
    }
    inFlight=false;
    video.controls=true;cover.hidden=true;
    if(playing&&requestedPlayer===video&&!document.hidden)play();
  }
  function startStream(){
    const source=new MediaSource(),signal=new AbortController();
    const loaded=new Set(),cached=new Map();
    let buffer,reading=false,initialized=false;
    const stop=()=>signal.abort();
    function read(index){
      if(!cached.has(index)){
        const url=new URL(spec.stem+index+'.m4s',file);
        const bytes=fetch(url,{signal:signal.signal}).then(r=>{
          if(!r.ok)throw Error('Missing part');
          return r.arrayBuffer();
        });
        cached.set(index,bytes);
      }
      return cached.get(index);
    }
    function fallback(){
      if(signal.signal.aborted)return;
      if(pending===null)pending=video.currentTime;
      whole();
    }
    function first(t){
      // Audio in one fragment may begin just before its video keyframe.
      // Include the following interval even at a cut or when paused.
      return Math.max(0,spec.starts.findLastIndex(v=>v<=t+.00001));
    }
    async function pump(){
      if(!buffer||reading||buffer.updating||signal.signal.aborted||source.readyState==='closed')return;
      reading=true;
      try{
        if(!initialized){
          source.duration=spec.duration;
          const start=first(pending??video.currentTime);
          const [header,part]=await Promise.all([read(0),read(start+1)]);
          if(signal.signal.aborted)return;
          const merged=new Uint8Array(header.byteLength+part.byteLength);
          merged.set(new Uint8Array(header));merged.set(new Uint8Array(part),header.byteLength);
          buffer.appendBuffer(merged);
          initialized=true;loaded.add(start);cached.clear();
          return;
        }
        const t=pending??video.currentTime,start=first(t);
        const until=t+(video.paused?.55:4.25);
        for(let i=start;i<spec.starts.length&&(i===start||spec.starts[i]<until);i++){
          if(loaded.has(i))continue;
          const piece=await read(i+1);
          if(signal.signal.aborted)return;
          buffer.appendBuffer(piece);
          loaded.add(i);cached.delete(i+1);
          return;
        }
        if(source.readyState==='open'&&loaded.has(spec.starts.length-1)&&t>=spec.duration-4.5)
          source.endOfStream();
      }catch{fallback();}
      finally{reading=false;}
    }
    for(const ev of ['timeupdate','seeking','play','waiting'])video.addEventListener(ev,pump,{signal:signal.signal});
    video.addEventListener('error',fallback,{signal:signal.signal});
    source.addEventListener('sourceopen',()=>{
      try{
        buffer=source.addSourceBuffer(type);
        buffer.addEventListener('updateend',pump);
        buffer.addEventListener('error',fallback);
        pump();
      }catch{fallback();}
    },{once:true});
    setSource(source);
    return {stop,pump};
  }
  function request(time,run){
    if(run){
      requestedPlayer=video;
      for(const other of document.querySelectorAll('audio,video'))if(other!==video&&!other.paused)other.pause();
    }
    playing=Boolean(run);
    pending=Math.max(0,time);
    if(!run)video.pause();
    if(!backend){
      frame.setAttribute('aria-busy','true');
      if(type&&window.MediaSource?.isTypeSupported(type)){
        try{backend='parts';stream=startStream();}catch{whole();return;}
      }else{whole();return;}
    }
    if(inFlight)return;
    cover.hidden=true;video.controls=true;
    transfer();
    stream?.pump();
    if(run)play();
  }
  video.addEventListener('error',()=>{if(backend!=='parts'){done();video.controls=true;cover.hidden=true;}});
  return {request,hasTarget:()=>pending!==null};
}

document.addEventListener('notebook-song',()=>{requestedPlayer=null;});
const videos=document.querySelectorAll('.movie video');
videos.forEach(video=>{
  const button=video.parentElement.querySelector('.play');
  const player=moviePlayer(video);
  players.set(video,player);
  function start(){player.request(0,true);}
  function poster(){video.controls=false;button.hidden=false;}
  if(video.paused)poster();
  button.addEventListener('click',start);
  video.addEventListener('click',()=>{if(!button.hidden)start();});
  video.addEventListener('play',()=>{requestedPlayer=video;video.controls=true;button.hidden=true;});
  video.addEventListener('ended',poster);
});
document.addEventListener('play',event=>{
  for(const other of document.querySelectorAll('audio,video'))if(other!==event.target)other.pause();
},true);
function pauseNotebook(){
  requestedPlayer=null;
  document.querySelectorAll('audio,video').forEach(video=>video.pause());
}
window.addEventListener('pagehide',pauseNotebook);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseNotebook();});

function attachTimeline(video,draw){
  const player=players.get(video);
  let animation;
  const refresh=()=>{
    if(!video.seeking&&!player.hasTarget())draw(video.currentTime);
    if(!video.paused)animation=requestAnimationFrame(refresh);
  };
  video.addEventListener('playing',()=>{cancelAnimationFrame(animation);refresh();});
  video.addEventListener('timeupdate',()=>{
    if(video.paused&&!video.seeking&&!player.hasTarget())draw(video.currentTime);
  });
  return (time,play=false)=>{
    player.request(time,play);
    draw(time);
  };
}
function makingTimeline(){
  const panel=document.querySelector('.making-scenes');
  if(!panel)return;
  const video=panel.parentElement.querySelector('video');
  const cues=[...panel.querySelectorAll('button')];
  let current;
  function show(time){
    const index=video.ended?-1:cues.findLastIndex(button=>time>=Number(button.dataset.scene));
    if(current===index)return;
    cues[current]?.removeAttribute('aria-current');
    cues[index]?.setAttribute('aria-current','time');
    current=index;
  }
  const seek=attachTimeline(video,show);
  cues.forEach(button=>button.addEventListener('click',()=>{
    seek(+button.dataset.scene,true);
    const box=video.getBoundingClientRect();
    if(box.top<60||box.bottom>innerHeight)video.scrollIntoView({block:'center'});
  }));
  video.addEventListener('ended',()=>show(0));
  panel.hidden=false;
}
function soundTimeline(){
  const track=document.querySelector('.cue-track');
  const slider=track.querySelector('input');
  const cues=[...track.querySelectorAll('[data-cue]')];
  const seek=attachTimeline(document.querySelector('.preview video'),time=>{
    slider.value=String(time);
    slider.setAttribute('aria-valuetext',time.toFixed(2)+' seconds');
    track.style.setProperty('--time',time/Number(slider.max)*100+'%');
    for(let i=0;i<cues.length;i++){
      const active=time>=+cues[i].dataset.cue&&(!cues[i+1]||time<+cues[i+1].dataset.cue);
      if(active)cues[i].setAttribute('aria-current','time');
      else cues[i].removeAttribute('aria-current');
    }
  });
  cues.forEach(button=>button.addEventListener('click',()=>seek(Number(button.dataset.cue),true)));
  slider.addEventListener('input',()=>seek(Number(slider.value)));
  track.hidden=false;
}

function frameReader(panel){
  const video=panel.parentElement.querySelector('video');
  const slider=panel.querySelector('input');
  const steps=Number(panel.dataset.steps),duration=Number(panel.dataset.duration);
  const output=panel.querySelector('output');
  const seek=attachTimeline(video,time=>{
    const frame=Math.min(steps,1+Math.floor(time*steps/duration+1e-6));
    slider.value=String(frame);
    slider.setAttribute('aria-valuetext','Frame '+frame+' of '+steps);
    output.textContent=String(frame).padStart(2,'0');
  });
  const inspectFrame=()=>seek((Number(slider.value)-.75)*duration/steps);
  slider.addEventListener('input',inspectFrame);
  panel.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{
    slider.value=Number(slider.value)+Number(button.dataset.step);
    inspectFrame();
  }));
  panel.hidden=false;
}

function sunLab(){
  const lab=document.querySelector('.light-study');
  const sheet=lab.querySelector('.fan-sheet'),images=sheet.querySelectorAll('img');
  lab.addEventListener('change',()=>{
    const read=name=>Number(lab.querySelector('input[name="sun-'+name+'"]:checked').value);
    const index=read('pose');
    sheet.style.setProperty('--angle',read('angle'));
    sheet.style.setProperty('--density',read('density'));
    images.forEach((img,i)=>{img.hidden=i!==index;});
  });
}

function footLab(){
  const chart=document.querySelector('.chart');
  const values=chart.dataset.heights.split(',').map(Number);
  const [start,tucked,reach,cruise,land]=chart.dataset.track.split(',').map(Number);
  const plot=chart.querySelector('.spline');
  const slider=plot.querySelector('input'),minimum=values.indexOf(Math.min(...values));
  let first=0,last=values.length-1,scale=30000;
  const x=i=>900*(i-first)/(last-first);
  function show(){
    const i=Number(slider.value),h=values[i];
    const phase=i<cruise?'Launch':i<land?'Cruise':'Landing';
    plot.style.setProperty('--cursor',x(i)/9+'%');
    plot.style.setProperty('--height',h/scale*100+'%');
    const label='Frame '+(i+start)+' · '+phase;
    const reading=(h/1000).toFixed(3)+' mm';
    chart.querySelector('#mm').textContent=reading;
    chart.querySelector('#frame').textContent=label;
    slider.setAttribute('aria-valuetext',label+', '+reading);
  }
  function redraw(){
    const tuck=chart.querySelector('[value="tuck"]').checked;
    [first,last,scale]=tuck?[tucked,reach,1000]:[0,values.length-1,30000];
    plot.querySelector('.y-high').textContent=scale/1000+' mm';
    plot.querySelector('.y-half').textContent=scale/2000;
    chart.querySelector('.chart-footer span:first-child').textContent=tuck?'Tuck':'Lift-off';
    chart.querySelector('.chart-footer span:last-child').textContent=tuck?'Reach':'Landing';
    const path=values.slice(first,last+1).map((v,i)=>
      (i?'L':'M')+x(i+first).toFixed(2)+' '+(190-190*v/scale).toFixed(2)).join('');
    plot.querySelector('.curve').setAttribute('d',path);
    plot.querySelector('.fill').setAttribute('d',path+'L900 190H0Z');
    const before=+slider.value;
    slider.min=first;slider.max=last;
    slider.value=before<first||before>last?minimum:before;
    show();
  }
  chart.querySelectorAll('input[type=radio]').forEach(input=>input.addEventListener('change',redraw));
  chart.querySelector('.minimum').addEventListener('click',()=>{slider.value=minimum;show();});
  slider.addEventListener('input',show);
  redraw();
}
function contents(){
  const toggle=document.querySelector('#contents-toggle');
  const links=[...document.querySelectorAll('#contents a')];
  const targets=links.map(a=>document.getElementById(a.hash.slice(1)));
  const close=()=>toggle.setAttribute('aria-expanded','false');
  toggle.hidden=false;
  toggle.addEventListener('click',()=>toggle.setAttribute('aria-expanded',toggle.getAttribute('aria-expanded')!=='true'));
  document.addEventListener('click',e=>{if(!toggle.contains(e.target))close();});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){
      close();toggle.focus({preventScroll:true});
    }
  });
  let active=-2,waiting=false;
  const update=()=>{
    waiting=false;
    const top=Math.max(105,Math.min(220,innerHeight*.28));
    const current=targets.findLastIndex(t=>t&&t.getBoundingClientRect().top<top);
    if(current===active)return;
    active=current;
    toggle.querySelector('b').textContent=current<0?'Choose a chapter':links[current].lastChild.textContent;
    links.forEach((a,i)=>{
      if(i===active)a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    });
  };
  const schedule=()=>{if(!waiting){waiting=true;requestAnimationFrame(update);}};
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  update();
}
// The local production log contains private diagnostics. The public feed
// contains only reviewed copy, links into this notebook and UTC labels.
// Keep an open notebook current without restarting its film or sliders.
function followJournal(){
  const shelf=document.querySelector('#journal');
  if(!shelf||location.protocol==='file:')return;
  const notes=shelf.querySelector('.notes');
  let busy=false;
  const element=(parent,tag,copy='',cls='')=>{
    const node=document.createElement(tag);
    node.textContent=copy;
    if(cls)node.className=cls;
    parent.append(node);
    return node;
  };
  async function check(){
    if(busy||document.hidden||notes.contains(document.activeElement))return;
    const rect=shelf.getBoundingClientRect();
    if(rect.top>innerHeight||rect.bottom<0)return;
    busy=true;
    try{
      const res=await fetch('journal.json',{cache:'no-store'});
      if(!res.ok)return;
      const {revision,entries}=await res.json();
      if(!Number.isSafeInteger(revision)||revision<=Number(shelf.dataset.revision)||
        !Array.isArray(entries)||!entries.length||entries.some(x=>!/^[a-z][\w-]+$/.test(x.link)))return;
      const fresh=document.createDocumentFragment();
      function group(parent,rows){
        const ol=element(parent,'ol');
        for(const [i,note] of rows.entries()){
          if(!i||note.date!==rows[i-1].date)element(ol,'li',note.date,'day');
          const li=element(ol,'li');
          element(li,'span',note.time,'seq');
          const a=element(element(li,'h3'),'a',note.title);
          a.href=(document.getElementById(note.link)?'':'?edition='+revision)+'#'+note.link;
          element(li,'p',note.copy);
        }
      }
      group(fresh,entries.slice(0,4));
      if(entries.length>4){
        const more=element(fresh,'details');
        more.open=!!notes.querySelector('details[open]');
        element(more,'summary','Earlier notes ('+(entries.length-4)+')');
        group(more,entries.slice(4));
      }
      notes.replaceChildren(fresh);
      shelf.dataset.revision=revision;
      const message=shelf.querySelector('[aria-live]');
      message.textContent=entries[0].time+' UTC · ';
      element(message,'a','Open updated edition').href='?edition='+revision+'#journal';
    }catch{
      // The original dated entries also work if a connection drops.
    }finally{busy=false;}
  }
  addEventListener('pageshow',check);
  addEventListener('focus',check);
  addEventListener('hashchange',check);
  document.addEventListener('visibilitychange',check);
  if('IntersectionObserver' in window)new IntersectionObserver(check).observe(shelf);
  setInterval(check,45000);
}
followJournal();
soundTimeline();
makingTimeline();
document.querySelectorAll('.frame-scan').forEach(frameReader);
sunLab();
footLab();
contents();
})();
