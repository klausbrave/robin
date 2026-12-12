// Quiet, close-mic wing foley. Each stroke displaces air on the way down
// and has a short, higher whisper on recovery. Both follow the current rig
// phase, including a return at a different speed or an interrupted flight.
// Values are listening choices, not measurements of live birds.
export function wingEnvelope(phase, lift, glide, bank) {
  const excursion=lift*(1-glide);
  const down=Math.max(0,Math.cos(2*Math.PI*(phase-.215)));
  const up=Math.max(0,Math.cos(2*Math.PI*(phase-.71)));
  return {
    air:excursion*(.022+.36*down*down+.085*up*up),
    tips:excursion*(.046*down+.085*up**3),
    pan:.34*Math.sin(bank),
  };
}

export function createWingSound(){
  let context,source,air,tips,pan,enabled=false,quiet=true;
  function init(){
    context=new AudioContext();
    const buffer=context.createBuffer(1,context.sampleRate*3,context.sampleRate);
    const data=buffer.getChannelData(0);
    let seed=73103;
    for(let i=0;i<data.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      data[i]=seed/2147483648-1;
    }
    source=context.createBufferSource();
    source.buffer=buffer;
    source.loop=true;
    pan=context.createStereoPanner();
    pan.connect(context.destination);
    function band(hz,q){
      const filter=context.createBiquadFilter(),level=context.createGain();
      filter.type='bandpass';
      filter.frequency.value=hz;
      filter.Q.value=q;
      level.gain.value=0;
      source.connect(filter).connect(level).connect(pan);
      return level.gain;
    }
    air=band(330,.93);
    tips=band(1870,1.2);
    source.start();
  }
  function sample(f){
    if(!context)return;
    const active=enabled && f && !f.paused && !document.hidden && f.lift>0 && f.glide<1;
    if(!active && quiet)return;
    const now=context.currentTime;
    const e=active?wingEnvelope(f.phase,f.lift,f.glide,f.bank):{air:0,tips:0,pan:0};
    pan.pan.setTargetAtTime(e.pan,now,.055);
    for(const [gain,value] of [[air,e.air],[tips,e.tips]]){
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(value,now,active?.005:.014);
      // No sustained noise when a dialog or a system sleep stops animation.
      if(active)gain.setTargetAtTime(0,now+.055,.018);
    }
    quiet=!active;
  }
  return {
    async toggle(){
      if(!context)init();
      enabled=!enabled;
      if(enabled)await context.resume();
      else sample(null);
      return enabled;
    },
    sample,
    dispose(){source?.stop();context?.close();},
  };
}
