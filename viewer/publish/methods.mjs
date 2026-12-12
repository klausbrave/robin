const file = (key, ext='webp') => 'media/methods-'+key+'.'+ext;
const targets = [
  ['eye','Eye','Watch branches break up the reflection.','The glossy eye of a robin in extreme close-up, with a bright gap in the canopy.'],
  ['feathers','Breast','Follow one fine barb back to its base.','Overlapping orange and cream feather tips with darker roots.'],
  ['feet','Grip','Look for a shadow beneath each pad.','Two slender feet curl over a mossy branch.'],
  ['wings','Wing','Trace the wedges of transmitted light.','Warm sunlight passing through overlapping flight feathers.'],
];
function example(key,label,seconds,text) {
  return `<figure>
    <div class="movie" style="aspect-ratio:16/9">
      <video loading="lazy" playsinline controls preload="none" width="1280" height="720" aria-label="${label}, silent AI video" aria-describedby="methods-${key}-desc" poster="${file(key)}" src="${file(key,'mp4')}">
        <a href="${file(key,'mp4')}">Open ${label}</a>
      </video>
      <button hidden class="play" type="button" aria-label="Play ${label}">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 4.5 20 12 7 19.5Z"/></svg>
        <span>Play excerpt</span><small>${seconds} s</small>
      </button>
    </div>
    <figcaption id="methods-${key}-desc"><b>${label}.</b> ${text}</figcaption>
  </figure>`;
}

// Historical review of the early viewer. The listed B2 mark is the corrected one.
// Pending evidence and the agreement rule remain separate from this calculation.
const ratings = [
  ['Anatomy',12,4],['Plumage and material',8,3],['Eye and face',12,4],
  ['Body motion',12,4],['Individual feather motion',12,5],['Voice and timing',10,4],
  ['Photography',8,3],['Controls',8,5],['Accessibility and layout',7,4],
  ['Performance and recovery',6,4],['Provenance and validation',5,4],
];
const points = (weight,grade) => weight*grade/5;
const fixed = ratings.reduce((s,[,w,g],i)=>i===1?s:s+points(w,g),0);
const rows = ratings.map(([name,weight,grade],i)=>
  `<tr${i===1?' class="mt-emphasis"':''}><th scope="row">${name}</th><td>${weight}</td><td>${grade}/5</td><td>${points(weight,grade).toFixed(1)}</td></tr>`).join('');

// The two renders differ only in the treatment of shadow between feathers.
// The reader can judge the pair before seeing the implementation or our pick.
function quality(){
  return `<div id="quality" class="mt-quality">
    <div class="intro">
      <span class="label">02 &nbsp; / &nbsp; Quality &amp; methods</span>
      <h2>How do you hill climb when quality is subjective?</h2>
      <div class="mt-lede">
        <p>“That wing looks wrong” gave us somewhere to start. We turned it into a question we could test. When one feather crosses another, does its shadow move with it?</p>
        <p>Real birds gave us constraints. Generated images gave us a look to aim for. We used a rubric to explain our judgement and repeatable tests to catch ourselves being wrong.</p>
      </div>
    </div>
    <nav class="mt-index" aria-label="Quality and methods">
      <a href="#methods-evidence">The references</a>
      <a href="#hill-climb">The process</a>
      <a href="#methods-experiment">Run the test</a>
      <a href="#methods-rubric">The rubric</a>
      <a href="#methods-film">AI film studies</a>
    </nav>
    <article data-choice class="mt-judgement" aria-labelledby="mt-question">
      <div class="mt-pair">
        ${['left','right'].map((side,i)=>`<figure><img src="media/wing-${side}-sm.webp" srcset="media/wing-${side}-sm.webp 800w, media/wing-${side}.webp 1920w" sizes="(max-width:660px) 92vw, 45vw" alt="A banking robin. ${i?'Dark crescents cross the feathers near the body.':'Light shines almost uniformly through the spread wings.'}" loading="lazy" decoding="async" width="1920" height="1080"><figcaption><b data-letter>${'AB'[i]}</b><span data-identity hidden>${i?'With overlap shadows':'Each feather lit separately'}</span></figcaption></figure>`).join('')}
      </div>
      <div class="mt-prompt">
        <div><h3 id="mt-question">Which wing would you keep?</h3>
        <p>Same pose, sun and lens. Pick a frame before you see our reasoning.</p></div>
        <div class="mt-options" role="group" aria-label="Your preferred wing" hidden>
          <button type="button" aria-pressed="false" data-pick="0">Frame A</button>
          <button type="button" aria-pressed="false" data-pick="1">Frame B</button>
          <button type="button" aria-pressed="false" data-pick="2">Unsure</button>
        </div>
      </div>
      <details class="mt-verdict">
        <summary>See what we kept and why</summary>
        <p><strong data-reply>We kept the overlap shadows.</strong> The brighter wing has a beautiful glow. But where the short feathers cover the long ones, several layers intercept the same sunlight. We wanted to see that change in thickness.</p>
        <p>To check it, we <a href="#quill">isolated two feathers</a>. The shadow followed the moving feather and stayed put when only the camera moved. The test checks which feather blocks the sun. How warm and bright to make the glow was still an artistic choice.</p>
      </details>
    </article>
    <article id="methods-evidence" class="mt-evidence">
      <h3>What counts as evidence?</h3>
      <div class="mt-sources">
        <section><h4>Field photos &amp; video</h4>
          <p>We compared the orange bib, grey border, bill and stance with <a href="https://www.allaboutbirds.org/guide/European_Robin/id">adult robins</a> and <a href="https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_profile.jpg">C-M’s profile</a>. In <a href="https://commons.wikimedia.org/wiki/File:Robin_Singing_video.webm">Gail Hampshire’s footage</a> we tracked the gap between the bill tips over 96 frames. That gave us the timing of one performance. Throat motion is an estimate.</p>
        </section>
        <section><h4>Specimens &amp; papers</h4>
          <p><a href="https://www.featherbase.info/en/specimen/1613">One measured wing</a> gave us a 64.5 mm sixth primary and a 25 mm outermost one. <a href="https://doi.org/10.1098/rsif.2005.0091">Wind-tunnel footage</a> put a robin’s steady wingbeat at 14.1–15.5 beats a second. We chose 14.65 for the rig. The turn and slow motion are ours.</p>
        </section>
        <section><h4>Generated references</h4>
          <p><a href="#methods-targets">ImageGen close-ups</a> pushed us to resolve the trees in the eye and the pads under the claws. <a href="#methods-film">Video trials on fal.ai</a> suggested a luminous bank. The same clip let the legs trail low. We kept the lighting idea and went back to real birds for the posture.</p>
        </section>
      </div>
    </article>
    <article id="hill-climb" class="mt-loop">
      <div><h3>How we climbed</h3>
        <p>We chose the next change by looking for the moment that broke the illusion. Art direction, AI-assisted reviews of anatomy and rendering, and tests in code each caught different mistakes.</p>
        <p>We used the <a href="#methods-rubric">rubric</a> to decide what mattered most. We chose each change ourselves. There was no automatic search for a higher score.</p>
        <p><a href="https://github.com/klausbrave/robin/blob/main/docs/quality.md#how-we-judged-quality">Read both scorecards</a> or <a href="https://github.com/klausbrave/robin/blob/main/tools/replay_wing.py">inspect the counting code</a>.</p>
      </div>
      <ol>
        <li><b>Name the failure.</b> “Better feet” became “a planted toe must stay on the same patch of bark while the body settles.”</li>
        <li><b>Save the awkward view.</b> Keep the build, time, lens, light and pose. Compare the whole bird and a full-size crop, then step through the motion.</li>
        <li><b>Change one thing.</b> Switch off a suspected cause or change a single part. Replay the same shot and look for the effect we predicted.</li>
        <li><b>Try to break the fix.</b> Orbit to the far side, replay the transition and check another pose. If the gain only works from the chosen angle, keep working.</li>
        <li><b>Record the decision.</b> Save the comparison, explain the trade-off and leave missing checks open. Revisit the weakest visible detail on the next pass.</li>
      </ol>
    </article>
  </div>`;
}

function scorecard(){
  return `<article class="mt-row mt-score" id="methods-rubric">
    <div class="mt-story">
      <span class="label">The rubric &nbsp; / &nbsp; Earlier viewer</span>
      <h3>Why we lowered the score</h3>
      <p>We kept two scorecards. One judged how useful the generated studies were for building a consistent bird. The other covered the running viewer. A beautiful still could earn nothing for a blink, a landing or a working sound control.</p>
      <p>An early review gave plumage four out of five. Then we zoomed in. The breast looked like a continuous orange patch. The strands we could count in the model were hard to trace on screen.</p>
      <p>We required visible tips at the edge <em>and</em> across the surface as the light turned. That capped the mark at three. With eight points at stake, the correction took the total from 82.4 to 80.8. Try changing just that mark.</p>
      <div class="mt-options" role="group" aria-label="Replay the plumage review" data-marks>
        <button type="button" data-grade="4" aria-pressed="false">First review</button>
        <button type="button" data-grade="3" aria-pressed="true">Corrected</button>
        <button type="button" data-grade="5" aria-pressed="false">What if 5/5?</button>
      </div>
      <div class="mt-result" aria-live="polite" aria-atomic="true">
        <div class="mt-number"><output data-total>80.8</output><span> / 100</span></div>
        <div class="mt-math" data-fixed="${fixed.toFixed(1)}" data-weight="${ratings[1][1]}">
          <b data-formula>76.0 + 8 × 3/5</b>
          <span data-outcome>Corrected historical score</span>
        </div>
      </div>
      <details class="mt-ledger"><summary>All eleven marks and the pass rule</summary>
        <p>Why those weights? People can stop a wingbeat, zoom into the face and walk the camera around the bird. The eye, whole-body motion and individual feather motion each carry 12 points. Photographic finish carries eight. That split is a design decision.</p>
        <p>Each mark needs a reason. A 5 meets the full test, 4 leaves a minor flaw, 3 needs a visible correction, 2 needs several fixes, 1 has a usable fragment and 0 means we saw it fail completely. An untested feature stays pending.</p>
        <table>
          <caption>Viewer · corrected historical review</caption>
          <thead><tr><th scope="col">Criterion</th><th scope="col">Weight</th><th scope="col">Mark</th><th scope="col">Points</th></tr></thead>
          <tbody>${rows}</tbody>
          <tfoot><tr><th scope="row">Total</th><td>100</td><td></td><td>80.8</td></tr></tfoot>
        </table>
        <p>Each criterion earns its weight multiplied by a mark from zero to five, divided by five. A missing test stays pending. Our earliest check covered 74 points and earned 42.4 of them. We left the other 26 open.</p>
        <p>Our acceptance rule calls for two reviews of the same build above 90, within two points of each other. Every criterion needs evidence. Six checks must also pass, even with a high total. Can it start and recover? Can you interrupt the controls? Do contacts hold? Can you see movement in the eye and individual feathers? Do the credited calls play in sync? Can you use it with a keyboard and on a small screen?</p>
        <p>We proposed reviewing shuffled stills first, then motion and interaction, ideally with two independent reviewers. This earlier review still had partial contact and accessibility checks. Its score records a judgement. An 80.8 does not mean “80.8% realistic”.</p>
      </details>
    </div>
    <figure>
      <a class="mt-open" href="${file('chest')}" aria-label="Open early viewer crop at full size"><img loading="lazy" decoding="async" width="720" height="450" src="${file('chest')}" alt="An early 3D robin with a smooth orange breast, dark eye and heavily striped shoulder."></a>
      <figcaption><b>Earlier 3D model.</b> Look below the bill. The orange surface loses the fine structure visible on the shoulder. <a href="#plumage">Inspect the later plumage</a>.</figcaption>
      <p class="mt-boundary"><b>Historical review only.</b> The current bird still needs its own complete review. The weights express our priorities. A different brief could reasonably give a different result.</p>
      <details class="mt-proof">
        <summary>What did we check after a change?</summary>
        <p><b>Contact.</b> One rear claw went 0.65 mm into the wood. We reshaped the grip and sampled the <a href="#grip">approach and release</a> 960 times a second to look for missed collisions.</p>
        <p><b>Unseen poses.</b> We built a model of sky visibility using 18 postures. On six others the mean error fell from 6.61 to 2.74 percentage points against a fixed-light baseline. That measures agreement with a <a href="#plumage">lighting simulation</a>.</p>
        <p><b>Judgement.</b> The first rehearsal took the robin through the sun twice. Watching it back, we preferred one earlier bank. No collision test could tell us when the shot felt too long.</p>
      </details>
    </figure>
  </article>`;
}

function vanes(){
  return `<article class="mt-row mt-experiment" id="methods-experiment">
    <div class="mt-story">
      <span class="label">Hill climbing &nbsp; / &nbsp; Frame 981</span>
      <h3>What made the wing look like a comb?</h3>
      <p>We suspected the thick bars crossing the sun were feather shafts. We froze the camera, light and pose, then hid one part at a time.</p>
      <p>If shafts caused the bars, hiding them should have cleared the sunlight. Slide the divider over the bright patch and try both tests.</p>
      <div class="mt-options" role="group" aria-label="Choose what to hide on the right" data-layers>
        <button type="button" aria-pressed="true" data-layer="shafts">Hide shafts</button>
        <button type="button" aria-pressed="false" data-layer="webs">Hide vanes</button>
      </div>
      <div class="mt-finding" aria-live="polite" aria-atomic="true">
        <p data-reading="shafts"><b>0.46% of the sampled pixels changed.</b> The dark bars stayed put. Thinning the shafts would have missed the problem.</p>
        <p data-reading="webs" hidden><b>21.10% of the sampled pixels changed.</b> The bars disappeared, leaving hairline shafts. We were seeing the broad webs of the feathers almost edge-on.</p>
      </div>
      <details><summary>How we counted a change</summary>
        <p>At 16.35 seconds in an early 60 fps render we compared a 356 × 222 pixel window in each pair of full-resolution stills. We counted a change when brightness moved by more than 12 steps on a 0–255 greyscale. The window starts 56 pixels from the left and 62 from the top of each 864 × 540 image. We round 0.299 red + 0.587 green + 0.114 blue for each pixel, then compare the absolute difference. At the original cutoff we counted 365 pixels for the shafts and 16,676 for the vanes. That measures the area affected. It cannot tell us whether the picture looks more lifelike.</p>
        <p>The first test hides the separate shaft geometry. The second restores it and removes the surfaces of the long flight feathers. This isolates the source of the bars. The next experiment has to test the <a href="#wing">overlap and the moving shadows</a>.</p>
      </details>
    </div>
    <figure>
      <div class="sweep mt-wipe" style="--at:35%">
        <div class="surface">
          <img data-trial="shafts" src="${file('shafts')}" loading="lazy" width="864" height="540" alt="Without the separate shafts, the long bars still cross the sun.">
          <img data-trial="webs" src="${file('webs')}" hidden loading="lazy" width="864" height="540" alt="Removing the main flight surfaces leaves only fine shaft lines.">
        </div>
        <div class="surface"><img loading="lazy" width="864" height="540" src="${file('base')}" alt="The unmodified early wing beside a bright sun. Several nearly parallel bars extend left."></div>
        <div class="mt-window" hidden></div>
        <div class="tags" aria-hidden="true"><span>Original</span><span data-hidden-label>Shafts hidden</span></div>
        <div class="line"><span><svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="m8 7-5 5 5 5m8-10 5 5-5 5"/></svg></span></div>
        <input type="range" min="0" max="100" value="35" aria-label="Compare the original wing with the selected test" aria-describedby="methods-wing-caption">
      </div>
      <div class="mt-tools"><span>Drag to compare</span><label><input type="checkbox" data-area> Show measured area</label></div>
      <figcaption id="methods-wing-caption"><b>Early 3D render.</b> Move the divider over the sun, then switch the part we hide. The pose and exposure are identical.</figcaption>
    </figure>
  </article>`;
}

export default function render(){
  return `${quality()}
  ${vanes()}
    <article class="mt-count" data-count hidden aria-labelledby="mt-count-title">
      <figure>
        <canvas width="356" height="222" aria-label="Pixels in the measurement window that exceed the selected change threshold"></canvas>
        <figcaption>Light marks show where the two crops differ. The scale is the same for both tests.</figcaption>
      </figure>
      <div>
        <span class="label">Recalculate in your browser</span>
        <h3 id="mt-count-title">Which pixels changed?</h3>
        <p>Each crop contains 79,032 pixels. Move the cutoff to see how much the result depends on our choice of 12.</p>
        <div class="mt-threshold"><label for="mt-cut">Brightness change above <output for="mt-cut" data-cut>12</output> / 255</label><button type="button" data-default>Reset</button></div>
        <input type="range" id="mt-cut" min="0" max="254" step="1" value="12">
        <div class="mt-report" role="status" aria-atomic="true"><strong data-share></strong><span data-hits></span></div>
        <button type="button" class="mt-switch" data-alternate>Hide vanes</button>
      </div>
    </article>
  ${scorecard()}
  <div class="intro" id="methods-film">
    <span class="label">Generated references &nbsp; / &nbsp; Film</span>
    <h2>What a beautiful frame can hide</h2>
    <p>One robin arranges the moss. The other brings breakfast. We tried that story with a video model, then asked it for a flight. Watch the sunlight through the wing. Now watch the feet.</p>
  </div>
  <div class="mt-films">
    ${example('offer','The offer · image to video',6,'One bird passes a caterpillar to the other. Just after the swallow, there’s a cut. We matched the birds’ empty bills across two shots.')}
    ${example('test','The crossing · text to video',7,'The sun shines through the wing tips. The legs trail low, and the wing tips leave the frame even though the prompt asked for the whole bird.')}
  </div>
  <div class="mt-credit"><b>Both excerpts are AI-generated.</b> MiniMax H3 Max on fal.ai · silent excerpts from the comparison films.</div>
  <details class="mt-making">
    <summary>How the storyboard became a film, and what we rebuilt in 3D</summary>
    <div class="mt-recipe">
      <figure>
        <a href="${file('board')}" class="mt-open" aria-label="Open the six-panel storyboard"><img src="${file('board')}" loading="lazy" width="1122" height="1402" alt="Six panels from Seconds? show singing, moss, breakfast, the offer, the swallow and a shared glance."></a>
        <figcaption><b>Seconds?</b> The working storyboard, created with ImageGen. The edit changed the timing.</figcaption>
      </figure>
      <div>
        <h3>What We Build Together</h3>
        <p>We made the first image of the pair with Google Nano Banana 3 on fal.ai. ImageGen used that pair to plan six shots and then drew the closing view. Four more Nano Banana edits gave us starting frames for the song, the nest, the approach and the ending.</p>
        <p>MiniMax H3 Max animated six shots. We took frame 161 from the fourth shot, after the food had gone, to start the fifth. That let the head tilt have its own beat. In the opening, we adjusted the picture to keep the bill open through the high whistle. The 32-second edit used a separate soundtrack.</p>
        <h3>Sunwing</h3>
        <p>The standalone flight prompt asked for a launch, six or more wingbeats, a bank and a landing. We used its result to judge lighting. We went back to field observations for posture and timing.</p>
        <p>We rendered <i>Sunwing</i> in Three.js using the same bird you can fly in the browser. Python scripts built the rig in Blender. The camera starts at the eye, follows the bill and breast, then rises over the folded wing. A single clock coordinates the banking turn, wing sounds and touchdown.</p>
        <p>The original 28.8-second cut gave us fixed frames for further tests. A longer rehearsal took the camera into the sun twice. For the final 30 seconds we chose a single, earlier pass. It gives you time to see the shadows of the overlapping feathers before the bird turns for home.</p>
        <p>The generated movies stay outside that render. Earlier synthetic views helped establish some plumage colours. The four studies below set a later target for surface detail.</p>
      </div>
    </div>
  </details>
  <div class="mt-targets" id="methods-targets">
    <div class="mt-strip-title"><h3>Four details to aim for</h3><span>ImageGen studies · select to enlarge</span></div>
    <div class="mt-strip">${targets.map(([id,title,detail,alt])=>`<figure>
      <a class="mt-open" href="${file(id)}" aria-label="Enlarge the generated ${title.toLowerCase()} study"><img src="${file(id)}" alt="${alt}" width="1672" height="941" loading="lazy" decoding="async"></a>
      <figcaption><b>${title}.</b> ${detail}</figcaption>
    </figure>`).join('')}</div>
  </div>`;
}
