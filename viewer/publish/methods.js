(() => {
  const section = document.getElementById('methods');
  if (!section) return;
  const one = query => section.querySelector(query);
  const wipe = one('.mt-wipe');
  const range = wipe.querySelector('input');
  const marks = one('[data-marks]');
  const labels = wipe.querySelectorAll('.tags span');
  function position() {
    const fraction = range.valueAsNumber;
    wipe.style.setProperty('--at', fraction + '%');
    range.setAttribute('aria-valuetext',fraction+'% original, '+(100-fraction)+'% '+labels[1].textContent.toLowerCase());
    labels[0].hidden = fraction < 20;
    labels[1].hidden = fraction > 80;
  }
  range.addEventListener('input',position);
  position();
  const area = one('[data-area]');
  function showArea() {
    wipe.querySelector('.mt-window').hidden = !area.checked;
    wipe.querySelector('.tags').hidden = area.checked;
  }
  area.addEventListener('change',showArea);
  showArea();

  function select(group,action) {
    const buttons=group.querySelectorAll('button');
    for (const button of buttons) button.addEventListener('click',()=>{
      for (const choice of buttons) choice.setAttribute('aria-pressed',String(choice===button));
      action(button.dataset);
    });
  }
  // A private, unlabelled comparison. Nothing is saved or submitted.
  const poll = one('[data-choice]');
  const pair = one('.mt-pair');
  const figures = [...pair.children];
  const verdict = one('.mt-verdict');
  const picks = poll.querySelector('.mt-options');
  // Shuffle once so that the later render isn't always on the right.
  if (Math.random() < .5) pair.prepend(figures[1]);
  const shadow = pair.children[0] === figures[1] ? 0 : 1;
  [...pair.children].forEach((figure,i)=>figure.querySelector('[data-letter]').textContent='AB'[i]);
  const answer = 'Frame '+'AB'[shadow]+' has the overlap shadows we kept.';
  const reply = one('[data-reply]');
  reply.textContent=answer;
  const reveal = ()=>{
    for(const el of pair.querySelectorAll('[data-identity]')) el.hidden = false;
  };
  verdict.addEventListener('toggle',()=>{if (verdict.open) reveal();});
  select(picks, ({pick})=>{
    const lead=Number(pick)===2?'It’s a trade-off. ':Number(pick)===shadow?'We chose the same frame. ':'You chose the brighter wing. ';
    reply.textContent=lead+answer;
    reveal();
    verdict.open=true;
  });
  reply.setAttribute('aria-live','polite');
  picks.hidden=false;

  // Replay the actual ablation on the lossless WebP stills. Use the integer
  // coefficients of Pillow RGB -> L, then subtract, in the original crop.
  const lab = one('[data-count]');
  const limit = one('#mt-cut');
  const surface = lab.querySelector('canvas');
  const alternate = one('[data-alternate]');
  const W = 356, H = 222, size = W*H;
  const draw = surface.getContext('2d');
  let layer = 'shafts', maps;
  const cropLuma = async (img)=>{
    // The unselected alternative may be hidden, so decode its own Image.
    const src = new Image();
    src.src=img.src;
    await src.decode();
    if (src.naturalWidth!==864 || src.naturalHeight!==540) throw Error('Unexpected plate dimensions');
    const work = document.createElement('canvas');
    work.width=W;work.height=H;
    const ctx=work.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(src,56,62,W,H,0,0,W,H);
    const data=ctx.getImageData(0,0,W,H).data, grey=new Uint8Array(size);
    for(let i=0,p=0;i<size;i++,p+=4) {
      grey[i]=(19595*data[p]+38470*data[p+1]+7471*data[p+2]+32768)>>16;
    }
    return grey;
  };
  function recount(){
    if(!maps)return;
    const cutoff=limit.valueAsNumber;
    const output=draw.createImageData(W,H);
    const values=maps[layer];
    let hits=0;
    for(let i=0;i<size;i++){
      const change=values[i]>cutoff;
      if(change) hits++;
      const p=i*4;
      output.data[p]=change?255:28;
      output.data[p+1]=change?211:38;
      output.data[p+2]=change?133:27;
      output.data[p+3]=255;
    }
    draw.putImageData(output,0,0);
    one('[data-cut]').textContent=cutoff;
    one('[data-share]').textContent=(100*hits/size).toFixed(2)+'%';
    one('[data-hits]').textContent=hits.toLocaleString('en-US')+' pixels changed · '+(layer==='shafts'?'shafts':'vanes')+' hidden';
    alternate.textContent=layer==='shafts'?'Hide vanes instead':'Hide shafts instead';
  }
  async function measure(){
    // A missing canvas or undecodable image still leaves the documented results.
    if(!draw)return;
    try {
      const [base,shafts,webs]=await Promise.all([
        wipe.querySelector('img:not([data-trial])'),one('[data-trial=shafts]'),one('[data-trial=webs]')
      ].map(cropLuma));
      const difference=v=>v.map((value,i)=>Math.abs(value-base[i]));
      maps={shafts:difference(shafts),webs:difference(webs)};
      recount();
      lab.hidden=false;
    } catch {
      lab.hidden=true;
    }
  }
  if ('IntersectionObserver' in window){
    const observer = new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){observer.disconnect();measure();}
    },{rootMargin:'700px'});
    observer.observe(wipe);
  }else measure();
  limit.addEventListener('input',recount);
  one('[data-default]').addEventListener('click',()=>{limit.value=12;recount();});
  alternate.addEventListener('click',()=>one('[data-layer="'+(layer==='shafts'?'webs':'shafts')+'"]').click());

  select(one('[data-layers]'), (data)=>{
    layer=data.layer;
    recount();
    for (const node of section.querySelectorAll('[data-reading],[data-trial]')) {
      node.hidden = layer !== (node.dataset.reading || node.dataset.trial);
    }
    labels[1].textContent = layer==='shafts' ? 'Shafts hidden' : 'Vanes hidden';
    // Leave some of the test visible when switching from a fully covered view.
    if (range.valueAsNumber > 85) range.value=35;
    position();
  });

  const {fixed,weight}=one('.mt-math').dataset;
  const descriptions={3:'Corrected historical score',4:'Initial historical score',5:'Hypothetical total only'};
  select(marks, ({grade})=>{
    one('[data-total]').textContent = (Number(fixed)+Number(weight)*Number(grade)/5).toFixed(1);
    one('[data-formula]').textContent = fixed+' + '+weight+' × '+grade+'/5';
    one('[data-outcome]').textContent = descriptions[grade];
  });
})();
