// measurements.json contains 839 consecutive foot samples in thousandths of a
// millimetre, phase indices and 212 normalised buckets of the film soundtrack.
export function soundStrip(waveform){
  const path=waveform.map((a,i)=>'M'+(i*3+1.5)+' '+(17-a)+'v'+a*2).join('');
  return `<div class="cue-track" hidden>
   <div class="audio-line">
     <svg viewBox="0 0 ${waveform.length*3} 34" preserveAspectRatio="none" aria-hidden="true">
       <defs><path id="pulse" d="${path}"/></defs>
       <use href="#pulse"/><use href="#pulse" class="played"/>
     </svg>
     <input type="range" min="0" max="30" step="0.01" value="0" aria-label="Seek in Sunwing by sound level" />
   </div>
   <div class="cues" aria-label="Moments in Sunwing">
    <button type="button" data-cue="3.31">Song <time>0:03</time></button>
    <button type="button" data-cue="6.35">Ruffle <time>0:06</time></button>
    <button type="button" data-cue="15.45">Backlight <time>0:15</time></button>
    <button type="button" data-cue="25.72">Landing <time>0:26</time></button>
   </div></div>`;
}

export function sweep(){
  return `<div class="light-study" id="sun">
    <div class="lab-intro"><span class="label">Lighting experiment</span>
    <h3>Move the sun across the wing</h3>
    <p>Hold the bird still and move the light. See how the diagonal shadows slide between the tips? Now hold the sun still and change how much light a feather admits.</p></div>
    <div class="contact-strip">
      <figure>
       <div class="fan-sheet" style="--angle:1;--density:1">
         <img loading="lazy" decoding="async" src="media/sun-return.webp" alt="The sun shines through the robin’s wings on approach." width="1440" height="810">
         <img loading="lazy" decoding="async" hidden src="media/sun-bank.webp" alt="Light passes through the long primary feathers as the robin banks." width="1440" height="810">
       </div>
       <figcaption>Two poses, three angles and three densities. These 18 early renders use a simplified body to isolate the shadows between feathers.</figcaption>
      </figure>
      <div class="light-settings">
       <fieldset><legend>Pose</legend><div class="choices">
         <label><input type="radio" name="sun-pose" value="0" checked><span>Approach</span></label>
         <label><input type="radio" name="sun-pose" value="1"><span>Bank</span></label>
        </div></fieldset>
       <fieldset><legend>Sun angle</legend><div class="choices">
         ${['−14°','0°','+14°'].map((x,i)=>`<label><input name="sun-angle" type="radio" value="${i}" ${i===1?'checked':''}><span>${x}</span></label>`).join('')}
        </div></fieldset>
       <fieldset><legend>Optical density</legend><div class="choices">
         ${['0.59','0.81','1.00'].map((x,i)=>`<label><input name="sun-density" type="radio" value="${i}" ${i===1?'checked':''}><span>${x}</span></label>`).join('')}
        </div></fieldset>
       <p>Higher density lets less light through. The values are settings in this model.</p>
      </div>
    </div>
   </div>`;
}

export function legPlot(heights,{start,tuck,reach,cruise,land}){
  const low=heights.indexOf(Math.min(...heights));
  return `<figure class="clearance" id="clearance">
   <div class="lab-intro"><span class="label">Motion check</span>
    <h3>How close can the feet tuck?</h3>
    <p>As the robin takes off, the legs draw up and the toes curl under its belly. If a toe passes through the body surface, the line below drops past zero.</p>
   </div>
   <div class="chart" data-track="${[start,tuck,reach,cruise,land].join(',')}" data-heights="${heights.join(',')}">
    <div class="chart-header">
     <div><strong id="mm">${(heights[low]/1000).toFixed(3)} mm</strong><span id="frame">Frame ${start+low} · Cruise</span></div>
     <fieldset><legend class="offscreen">Flight interval</legend>
       <div class="choices">
        <label><input type="radio" name="foot-scale" value="all" checked><span>All poses</span></label>
        <label><input type="radio" name="foot-scale" value="tuck"><span>Feet tucked</span></label>
       </div>
     </fieldset>
    </div>
    <div class="spline">
     <span class="y-high">30 mm</span><span class="y-half">15</span><span class="y-zero">0</span>
     <svg viewBox="0 0 900 190" preserveAspectRatio="none" aria-hidden="true">
       <path d="M0 0H900M0 95H900M0 190H900" stroke="var(--line)" vector-effect="non-scaling-stroke"/>
       <path class="fill"/><path class="curve" fill="none" vector-effect="non-scaling-stroke"/>
     </svg>
     <span class="cursor-dot"></span>
     <input type="range" aria-label="Inspect foot clearance by film frame" min="0" max="${heights.length-1}" value="${low}" step="1">
    </div>
    <div class="chart-footer"><span>Lift-off</span><button type="button" class="minimum">Find smallest gap</button><span>Landing</span></div>
   </div>
   <figcaption>We checked 21,840 points on the feet at each of ${heights.length} poses for the new film. The line shows the smallest gap between a point on either foot and the model’s torso. At the closest point a toe still clears the belly by ${(heights[low]/1000).toFixed(3)} mm. The loose ends of feathers can brush the feet.</figcaption>
  </figure>`;
}
