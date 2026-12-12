import { FIELD_LIGHT, SUNWING, PRESETS, TRACTS } from './plumage-settings.js';

const sliders = [
  ['posture','loft','Resting lift',0,200,'How far the feather tips lift away from the perched body.'],
  ['posture','response','Ruffle strength',0,140,'Use Preview ruffle to see the response of this tract.'],
  ['structure','density','Barb density',50,150,'Relative number of barbs along each side of the shaft.'],
  ['structure','separation','Fringe opening',0,100,'Separate the outer branches while keeping the central web joined.'],
  ['structure','relief','Barbule relief',0,160,'Height and prominence of the smaller branches on a barb.'],
  ['lighting','power','Key intensity',20,180,'Brightness of the main light, relative to field daylight.'],
  ['lighting','angle','Light rotation',-180,180,'Rotate the main light around the bird from its usual direction.'],
];

export function mountPlumageLab(settings, {inspect, changed, ruffle, measure, enter, leave}) {
  const panel=document.querySelector('#plumage-lab'), launch=document.querySelector('#open-plumage');
  const select=panel.querySelector('#lab-tract'), presets=panel.querySelector('.lab-presets');
  const caption=document.querySelector('#lab-caption'), scale=caption.querySelector('.lab-scale');
  const count=panel.querySelector('#lab-count'), ranges=[];
  let tract='belly', frame='macro', timer;
  for(const [id,{label}] of Object.entries(TRACTS))select.add(new Option(label,id));

  for(const [group,key,title,min,max,hint] of sliders){
    const row=document.createElement('div'), label=document.createElement('label');
    const input=document.createElement('input'), output=document.createElement('output');
    row.className='lab-range';input.type='range';input.id='lab-'+key;
    input.min=min;input.max=max;input.step=1;label.htmlFor=input.id;label.textContent=title;
    output.htmlFor=input.id;row.title=hint;
    const unit=key==='angle'?'\u00b0':'%';
    const data=()=>group==='lighting'?settings.light:settings.tracts[tract];
    function show(){
      const value=data()[key];
      input.value=value;output.value=value+unit;
      input.setAttribute('aria-valuetext',value+unit);
      row.style.setProperty('--fill',100*(value-min)/(max-min)+'%');
    }
    input.addEventListener('input',()=>{
      data()[key]=input.valueAsNumber;
      if(group!=='lighting')changed(tract);
      show();markPreset();
    });
    row.append(label,output,input);panel.querySelector('#lab-'+group).append(row);ranges.push(show);
  }
  const samples={...PRESETS,Sunwing:null};
  const preset=name=>samples[name]??SUNWING[tract];
  for(const name of Object.keys(samples)){
    const button=document.createElement('button');button.type='button';button.textContent=name;
    button.addEventListener('click',()=>{Object.assign(settings.tracts[tract],preset(name));changed(tract);sync();});
    presets.append(button);
  }
  function markPreset(){
    for(const button of presets.children){
      const matches=Object.entries(preset(button.textContent)).every(([k,v])=>settings.tracts[tract][k]===v);
      button.setAttribute('aria-pressed',String(matches));
    }
  }
  function sync(){
    select.value=tract;panel.querySelector('#lab-tract-note').textContent=TRACTS[tract].note;
    caption.querySelector('#lab-tract-label').textContent=frame==='macro'?TRACTS[tract].label:'Whole bird';
    for(const button of panel.querySelectorAll('[data-frame]'))button.setAttribute('aria-pressed',String(button.dataset.frame===frame));
    ranges.forEach(show=>show());markPreset();
  }
  function readout(){
    if(document.hidden)return;
    const data=measure();if(!data)return;
    const mm=[.2,.5,1,2,5,10,20,50,100].findLast(n=>n*data.pixelsPerMM<=86)??.2;
    scale.firstElementChild.style.width=mm*data.pixelsPerMM+'px';
    scale.lastElementChild.textContent=mm+' mm';
    const active=data.feathers?.active??0;
    count.textContent=active?`${data.feathers.barbs.toLocaleString()} barbs \u00b7 ${data.feathers.barbules.toLocaleString()} fine branches`:'Macro detail follows zoom';
  }
  function setOpen(open,id=tract){
    if(open===!panel.hidden)return;
    if(open)enter();
    panel.hidden=!open;caption.hidden=!open;
    panel.closest('.layout').classList.toggle('lab-open',open);
    launch.setAttribute('aria-expanded',String(open));
    if(open){
      tract=Object.hasOwn(TRACTS,id)?id:'belly';frame='macro';sync();inspect(tract,frame);
      readout();timer=window.setInterval(readout,300);
      panel.querySelector('h2').focus({preventScroll:true});
    }else{
      clearInterval(timer);leave();launch.focus({preventScroll:true});
    }
  }
  select.addEventListener('change',()=>{tract=select.value;sync();inspect(tract,frame);});
  for(const button of panel.querySelectorAll('[data-frame]'))button.addEventListener('click',()=>{
    frame=button.dataset.frame;sync();inspect(tract,frame);
  });
  panel.querySelector('.lab-ruffle').addEventListener('click',ruffle);
  panel.querySelector('#lab-reset').addEventListener('click',()=>{
    for(const id of Object.keys(TRACTS)){Object.assign(settings.tracts[id],SUNWING[id]);changed(id);}
    Object.assign(settings.light,FIELD_LIGHT);sync();
  });
  launch.addEventListener('click',()=>setOpen(panel.hidden));
  panel.querySelector('.lab-close').addEventListener('click',()=>setOpen(false));
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!panel.hidden&&!document.querySelector('dialog[open]'))setOpen(false);
  });
  return {get open(){return !panel.hidden;},ready(id){launch.disabled=false;if(id!==null)setOpen(true,id);}};
}
