import {films,studies,extras,stages,states} from './edition.mjs';
import {soundStrip,sweep,legPlot} from './instruments.mjs';
const bird=`<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="M3 19c4-2 6-5 9-9 1.5-2 3-4 5-4 2.7 0 3.5 2.5 2 4.2-.4.5-.9.8-1.5 1-.8 3.4-3.1 6.2-7.5 6.2l-3 1.4H3z"/><path d="m19.7 7.9 2.4.6-2.4 1.4M13 17.4l1 3 2.4.2m-8 1 12-1.8"/><circle cx="17.1" cy="7.9" r=".45" fill="currentColor"/></svg>`;
const toBird=`<a class="button" href="../">Explore the bird</a>`;
const date=new Intl.DateTimeFormat('en-NZ',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});


const number=i=>String(i+1).padStart(2,'0');
const toLive=s=>`<a class="link" href="../?view=${s.view}">${s.action}</a>`;

function compare(s){
  const name=s.id;
  const file=k=>`media/${name}-${k}.webp`;
  function image(k,alt){
    return `<div class="surface"><img loading="lazy" decoding="async" alt="${alt}" width="1920" height="1080"
       src="${file(k)}" srcset="${file(k+'-sm')} 800w, ${file(k)} 1920w"
       sizes="(max-width: 840px) 95vw, (max-width: 1400px) 58vw, 850px"></div>`;
  }
  return `<figure class="study"><div class="pair" style="--at:42%">
    <div class="sweep">
      ${image('right',s.alt)}${image('left',s.left+' comparison. '+s.alt)}
      <div class="tags" aria-hidden="true"><span>${s.left}</span><span>${s.right}</span></div>
      <div class="line"><span><svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="m8 7-5 5 5 5m8-10 5 5-5 5"/></svg></span></div>
      <input type="range" min="0" max="100" value="42" aria-label="Compare ${s.title.toLowerCase()}" aria-describedby="note-${name}">
    </div>
    <div class="tools"><span>Drag to compare</span>
     <a class="expand" href="${file('right')}" aria-label="Enlarge comparison of ${s.title.toLowerCase()}">Enlarge
       <svg aria-hidden="true" class="icon" viewBox="0 0 20 20"><path d="M2 8V2h6m4 0h6v6m0 4v6h-6m-4 0H2v-6"/></svg>
     </a>
    </div></div>
    <figcaption id="note-${name}">${s.note}</figcaption></figure>`;
}
function section(s,i){
  return `<div class="entry ${i%2?'swap':''}">
   <div class="story"><span class="label">${number(i+2)} &nbsp; / &nbsp; ${s.tag}</span>
    <h2>${s.title}</h2><p>${s.text}</p>
    <details><summary>How we tested it</summary><p>${s.detail}</p>
      <p>${[`<a href="#methods-experiment">Rerun the test that separated shafts from vanes</a>.`,`<a href="#methods-rubric">See why we lowered our plumage mark</a>.`,`<a href="#hill-climb">Follow a planted toe through the review process</a>.`][i]}</p></details>${toLive(s)}
   </div>${compare(s)}</div>`;
}
function plate(id){
  const item=extras.find(s=>s.id===id);
  return `<article id="${id}"><div class="smalltitle"><h3>${item.title}</h3>${item.action?toLive(item):''}</div>${compare(item)}</article>`;
}
function chaptersNav(chapters){
  const contents=[...chapters.map(c=>c.id==='methods'?['quality','Quality']:['research','Research']),
    ['wing','The wing'],['plumage','Plumage'],['grip','The feet'],['motion','Motion']];
  return `<nav class="chapters" aria-label="Notebook chapters">
    <button type="button" id="contents-toggle" hidden aria-expanded="false" aria-controls="contents"><span>Contents</span><b>Choose a chapter</b></button>
    <div id="contents"><a class="making-link" href="#making"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M3 2 14 8 3 14Z"/></svg>Making of</a>${contents.map(([id,copy],i)=>`<a href="#${id}"><span>${number(i)}</span>${copy}</a>`).join('')}
    <a class="last" href="#journal">Journal</a></div>
  </nav>`;
}
function frames(f){
  return `<div class="frame-scan" data-steps="${f.steps}" data-duration="${f.duration}" hidden>
   <span>Frame <output>01</output> of ${f.steps}</span>
   <input type="range" aria-label="Scrub ${f.title.toLowerCase()}" min="1" max="${f.steps}" value="1" step="1">
   <button type="button" aria-label="Previous frame" data-step="-1">−</button><button type="button" aria-label="Next frame" data-step="1">+</button>
  </div>`;
}
function video(item){
  const hero=item.id==='flight';
  return `<div class="movie" style="aspect-ratio:${item.w}/${item.h}">
    <video controls playsinline preload="none" ${hero?'fetchpriority="high"':'loading="lazy"'} width="${item.w}" height="${item.h}" aria-label="${item.title}" aria-describedby="${item.id}-desc"
      poster="media/${item.id}.webp" src="media/${item.id}.mp4">
      ${hero||item.id==='making'?'<track kind="captions" src="'+item.id+'.vtt" srclang="en" label="English">':''}
      <a href="media/${item.id}.mp4">Watch ${item.title}</a></video>
    <button hidden class="play" type="button" aria-label="Play ${item.title}">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 4.5 20 12 7 19.5Z"/></svg>
      <span>${hero?'Watch Sunwing':item.id==='making'?'Play film':'Play study'}</span><small>${item.duration.toFixed(1).replace(/\.0$/,'')} s</small>
    </button>
   </div>`;
}
function making(f){
  return `<section class="making" id="making" aria-labelledby="making-title">
    <div class="entry swap">
      <div class="story">
        <span class="label">Behind the scenes · Narrated</span>
        <h2 id="making-title">Making Sunwing</h2>
        <p>Our first robin could fly. It took a close look at the toes to see what was wrong with the landing.</p>
        <p>Follow six comparisons from the first grip to the trees reflected in the robin’s eye.</p>
        <details><summary>Read the transcript</summary>
          <p>Our first robin could fly. Its feet gave it away.</p>
          <p>The toes all curved alike. Now each one grips the willow at a different angle.</p>
          <p>We colour-coded the wing to see which feathers overlapped. Where they cross, less sunlight gets through.</p>
          <p>On the breast, we grew over 53,000 tiny barbs.</p>
          <p>Then we put a camera right inside the eye. See those branches? They’re the very trees our robin flies through.</p>
          <p><i>The robin flies into the sun. Its claws tap the bark and it whistles.</i></p>
        </details>
        <a class="link" href="#grip">Compare the feet</a>
      </div>
      <figure>${video(f)}
        <div class="making-scenes" role="group" aria-label="Play a scene from Making Sunwing" hidden>
         ${f.scenes.map(([time,what])=>`<button type="button" data-scene="${time}"><time>0:${String(Math.floor(time)).padStart(2,'0')}</time>${what}</button>`).join('')}
        </div>
        <figcaption class="making-desc" id="making-desc">${f.alt}</figcaption>
      </figure>
    </div>
  </section>`;
}
function logs(lab){
  const {entries:feed}=lab.journal;
  const row=x=>`<li><span class="seq">${x.time}</span>
       <h3><a href="#${x.link}">${x.title}</a></h3><p>${x.copy}</p></li>`;
  const group=items=>items.map((x,i)=>(i===0||x.date!==items[i-1].date?`<li class="day">${x.date}</li>`:'')+row(x)).join('');
  return `<ol>${group(feed.slice(0,4))}</ol>${feed.length>4?`<details><summary>Earlier notes (${feed.length-4})</summary><ol>${group(feed.slice(4))}</ol></details>`:''}`;
}
function reading(){
  return `<section id="reading" class="reading">
   <div><span class="label">Reference shelf</span><h2>Reading the bird</h2>
    <p>Specimens guide the proportions. Papers on flight and rendering help turn those measurements into something that can move.</p>
    <a class="link" href="#research-sources">Browse the field notes</a></div>
   <ul>
     <li><a href="https://github.com/klausbrave/robin/blob/main/docs/research.md#research-and-acknowledgements">The people behind the papers</a><p>Named credits, original studies and what each taught us</p></li>
     <li><a href="https://www.featherbase.info/en/specimen/12571">A robin’s flight feathers</a><p>Featherbase · Specimen 12571</p></li>
     <li><a href="https://onlinelibrary.wiley.com/doi/10.1111/jeb.13630">The stiffness of an inner primary</a><p>De la Hera and colleagues · 2020</p></li>
     <li><a href="https://doi.org/10.14288/1.0051558">Modelling how feathers grow</a><p>Lisa Marie Streit · University of British Columbia</p></li>
     <li><a href="https://graphics.unizar.es/projects/FeathersAppearance_2024/">How light travels through feather structures</a><p>Universidad de Zaragoza · 2024</p></li>
   </ul></section>`;
}
function credits(){
  return `<section id="credits" class="credits"><h2>Credits & sources</h2>
    <p>Thank you to the researchers, photographers, recordists and developers who helped us see this little bird more clearly. <a href="https://github.com/klausbrave/robin/blob/main/docs/research.md#research-and-acknowledgements">Find the authors and their work</a> or <a href="https://github.com/klausbrave/robin/blob/main/CREDITS.md#credits-and-licences">check asset credits and licences</a>.</p>
    <details open><summary>Bird, textures & habitat</summary>
      <p>Built with Three.js, Python, and Blender. Klaus Bravenboer made Field Perch and <i>Sunwing</i> with Codex. The film, animation tests and lighting studies come from the animated 3D bird. Some plumage colours come from synthetic ImageGen reference views.</p>
      <p>The <a href="#methods-film">methods chapter</a> includes two silent video excerpts generated through fal.ai, an ImageGen storyboard and four ImageGen targets. We used them to plan shots and judge the finish. The moving robin in <i>Sunwing</i> is rendered from the rig.</p>
      <p>Contour, cheek and shoulder details use cropped, filtered and remapped samples from <a href="https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_profile.jpg"><i>Erithacus rubecula profile</i></a> by C-M. These adapted textures retain the <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> licence.</p>
      <p>The model’s skull reference is a simplified and aligned scan of <a href="https://doi.org/10.48370/OFD/NZ9SXX">specimen DK03</a>, collection of Dominika Koprowska, Mammal Research Institute, Polish Academy of Sciences, 2022, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
      <p><a href="https://polyhaven.com/a/forest_slope">Forest Slope</a> and <a href="https://polyhaven.com/a/bark_willow_02">Willow Bark 02</a> from Poly Haven supply the woodland light, canopy and bark maps. <a href="https://polyhaven.com/license">CC0</a>.</p>
    </details>
    <details><summary>Calls, woodland & movement</summary>
      <p><a href="#making"><i>Making Sunwing</i></a> uses the original flight test, six notebook sliders filmed in a larger type setting and excerpts from <i>Sunwing</i>. We used the synthetic voice Rebecca from ElevenLabs, composed a plucked accompaniment in code and mixed in the woodland and robin recordings credited below.</p>
      <p><i>Sunwing</i> ends with Pietro Maiorana’s <a href="https://xeno-canto.org/700239">XC700239</a> whistle. Earlier we hear a spring song by <a href="https://www.inaturalist.org/observations/269917496">Imogen Jones</a>. Both excerpts are trimmed and faded at their original pitch and speed.</p>
      <p>The soundscape uses edited woodland wind by <a href="https://freesound.org/people/kvgarlic/sounds/781681/">kvgarlic</a>, dry leaves by <a href="https://freesound.org/people/ChristopherJngs/sounds/829372/">ChristopherJngs</a> and small branches by <a href="https://freesound.org/people/Bini_trns/sounds/354103/">Bini_trns</a>. These recordings and the two robin excerpts above are <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>. The wing sounds follow the animated strokes.</p>
      <p>In the interactive courtship scene, European robin song comes from <a href="https://commons.wikimedia.org/wiki/File:Robin_Singing_video.webm"><i>Robin Singing</i></a> by <a href="https://www.flickr.com/photos/gails_pictures/17345924933">Gail Hampshire</a>, <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>. The excerpt was trimmed, mixed to mono, filtered, faded and placed in stereo.</p>
     </details></section>`;
}
export function render(lab,chapters=[],{heights,waveform,track}){
  const active=stages.map(([title,copy],i)=>{
    const state=Object.hasOwn(states,lab.tasks[i+1])?lab.tasks[i+1]:'planned';
    return `<li class="${state}"><span>${number(i)} · ${states[state]}</span><h3>${title}</h3><p>${copy}</p></li>`;
  });
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f6f0e2">
  <meta name="description" content="How a 3D European robin took flight. Watch the wing open in sunlight, compare the feathers and inspect the landing in slow motion.">
  <meta property="og:title" content="Sunwing · Field Perch production notebook">
  <meta property="og:description" content="From a single barb to a sunlit wing. Watch Sunwing and explore the moving 3D robin.">
  <meta property="og:image" content="./media/flight.webp">
  <title>Sunwing · Production notebook · Field Perch</title>
  <link rel="icon" href="bird.svg" type="image/svg+xml">
  <link rel="stylesheet" href="notebook.css">
  <script src="notebook.js" defer></script>
  ${chapters.map(c=>(c.css?`<link rel="stylesheet" href="${c.css}">`:'')+(c.js?`<script src="${c.js}"${c.id==='research'?' type="module"':' defer'}></script>`:'')).join('\n  ')}
</head>
<body id="top">
<a class="skip" href="#flight">Skip to the notebook</a>
<header><div class="shell"><a href="../" class="brand">${bird} Field Perch</a>
 <nav aria-label="Notebook"><a href="#flight">Film</a><a href="#journal">Journal</a><a href="#plan">Progress</a><a href="#reading">Reading</a><a href="#credits">Credits</a></nav>
 <div class="header-actions">${toBird}<a class="source-link" href="https://github.com/klausbrave/robin" target="_blank" rel="noopener noreferrer" aria-label="Robin source code on GitHub (opens in a new tab)" title="Robin on GitHub"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="currentColor"><path d="M 12 .297 c -6.63 0 -12 5.373 -12 12 0 5.303 3.438 9.8 8.205 11.385 .6 .113 .82 -.258 .82 -.577 0 -.285 -.01 -1.04 -.015 -2.04 -3.338 .724 -4.042 -1.61 -4.042 -1.61 C 4.422 18.07 3.633 17.7 3.633 17.7 c -1.087 -.744 .084 -.729 .084 -.729 1.205 .084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495 .998 .108 -.776 .417 -1.305 .76 -1.605 -2.665 -.3 -5.466 -1.332 -5.466 -5.93 0 -1.31 .465 -2.38 1.235 -3.22 -.135 -.303 -.54 -1.523 .105 -3.176 0 0 1.005 -.322 3.3 1.23 .96 -.267 1.98 -.399 3 -.405 1.02 .006 2.04 .138 3 .405 2.28 -1.552 3.285 -1.23 3.285 -1.23 .645 1.653 .24 2.873 .12 3.176 .765 .84 1.23 1.91 1.23 3.22 0 4.61 -2.805 5.625 -5.475 5.92 .42 .36 .81 1.096 .81 2.22 0 1.606 -.015 2.896 -.015 3.286 0 .315 .21 .69 .825 .57 C 20.565 22.092 24 17.592 24 12.297 c 0 -6.627 -5.373 -12 -12 -12"/></svg></a></div></div></header>
<main class="shell">
  <section class="lead" id="flight">
    <div class="title"><span class="label">Production notebook · Short film</span>
     <h1>Sunwing</h1><i>European robin &nbsp;·&nbsp; Erithacus rubecula</i>
     <p>A wood reflected in a robin’s eye. A single turn with the sun behind both wings. Thirty seconds on the willow and in the air.</p>
     <p class="prompt">Our first landing lost a whole wingtip. See how we built the bird in code and tracked down the mistakes.</p>
     <div class="film-links"><a class="link" href="#making">Behind the scenes</a><a class="link" href="#quality">How we judged quality</a><a class="link" href="../?view=flight">Fly the 3D robin</a></div></div>
    <figure class="preview">${video(films[0])}
      ${soundStrip(waveform)}
      <figcaption id="flight-desc"><b>One continuous shot</b> · ${films[0].copy}</figcaption>
    </figure>
  </section>
  ${chaptersNav(chapters)}
  ${making(films.find(f=>f.id==='making'))}
  ${chapters.map(c=>`<section id="${c.id}" class="chapter ${c.id}">${c.html}</section>`).join('\n')}
  <section id="wing" class="experiments">
    ${section(studies[0],0)}
    ${sweep()}
    <div class="columns observations">${plate('arc')}${plate('shutter')}</div>
    <div class="columns observations"><article id="quill">
       <div class="smalltitle"><h3>Start with two feathers</h3></div>
       <figure><div class="quill">
         <img loading="lazy" decoding="async" src="media/quill.webp" width="1260" height="1080" alt="A neighbouring quill casts a narrow shadow at three positions across a stationary flight feather.">
       </div>
       <figcaption>These three views show the same stationary feather. The dark line belongs to the shaft of its moving neighbour. When we moved just the camera, the shadow stayed put.</figcaption></figure>
      </article>${plate('mask')}</div>
  </section>
  <section id="plumage" class="experiments">
    ${section(studies[1],1)}
    <div class="columns observations">${plate('coverage')}${plate('portrait')}</div>
    <div class="entry how" id="woodland">
     <div class="story"><span class="label">Light study</span>
       <h3>What a swimming pool taught us about feathers</h3>
       <p>In <a href="https://x.com/Dimillian/status/2131676819099361417">Thomas Ricouard’s Afterlight</a>, the same windows explain the light on the tiles, the reflections in the pool and the shafts of light in the air. A robin in a clearing poses a similar question. Can the same gap in the leaves light both the eye and a moving wing?</p>
       <p>Ricouard’s <a href="https://x.com/Dimillian/status/2131676841048240493/photo/1">lighting breakdown</a> separates the light that stays put from the light that changes. We wrote a tracer for our woodland and willow. It measures light arriving from six directions at 49,280 points, with a finer grid near the perch.</p>
       <details><summary>How the bird finds its light</summary><p>In the browser, the direction a feather faces determines how much of each measurement it receives. A pale belly can pick up warm light from the branch below it. A wing can rise into cooler skylight. Each pose still needs its own shadow, so we measured the folded feathers at four levels of lift and let flying feathers block direct sun as they move.</p>
        <p>See the <a href="https://steamcdn-a.akamaihd.net/apps/valve/2006/SIGGRAPH06_Course_ShadingInValvesSourceEngine.pdf">ambient cube in Valve’s shading course</a> and <a href="https://jcgt.org/published/0010/02/01/">Majercik and colleagues on light probes</a>. The light values are estimates from the virtual grove.</p></details>
     </div>${plate('web')}
    </div>
    <div class="columns observations">${plate('glint')}${plate('air')}</div>
  </section>
  <section id="grip" class="experiments">
    ${section(studies[2],2)}
    ${legPlot(heights,track)}
    <div class="entry how" id="rig">
     <div class="story"><span class="label">From a model to a moving bird</span>
       <h3>Follow the shadow of a claw</h3>
       <p>Three.js bends the toes around the willow and adds detail as the camera comes closer. Python scripts build the skeleton in Blender. A GLB file carries the shape, joints and animation to the browser.</p>
       <p>We sent a posed foot back to Blender with a piece of the willow. A second renderer could now trace the light around the same small hooks. Did the claw really touch the branch, or did a painted shadow make it look that way?</p>
     </div>${plate('renderers')}</div>
  </section>
  <section id="motion" class="motion"><div class="intro"><span class="label">06 &nbsp; / &nbsp; Motion</span><h2>Slow enough to see</h2>
   <p>The first landing hid a switch between two sets of feathers. The long tips vanished a fraction before the folded wing appeared. Step through the first clip to see how one continuous wing solved the problem.</p></div>
   <div class="columns">${films.filter(f=>f.steps).map(f=>`<figure id="${f.id}">${video(f)}${frames(f)}<figcaption id="${f.id}-desc"><h3>${f.title}</h3><p>${f.copy}</p></figcaption></figure>`).join('')}</div>
   <div class="columns observations">${plate('rim')}${plate('claw')}</div>
   <div class="columns observations">${plate('layers')}${plate('normals')}</div>
  </section>
  <section class="plan" id="plan"><div class="row"><h2>Production plan</h2><span>Edition of ${date.format(new Date(lab.at))}</span></div>
   <p class="edition">Sunwing follows one continuous path through 1,800 frames. To see how it changed, compare the two approaches to the eye and the last half second before the feet reach the willow.</p>
   <ol>${active.join('')}</ol></section>
  <section id="journal" class="journal" data-revision="${lab.journal.revision}"><div class="row"><h2>Studio journal</h2><span aria-live="polite">Selected entries · UTC</span></div><div class="notes">${logs(lab)}</div></section>
  ${reading()}${credits()}
</main>
<dialog aria-labelledby="large-title">
 <div class="dialogbar"><h3 id="large-title"></h3><button class="dismiss" type="button" aria-label="Close enlarged comparison">Close ×</button></div>
 <div id="large"></div>
 <div class="magnification">
  <span id="pan-help">Drag the divider to compare.</span>
  <div role="group" aria-label="Magnification">
   <button type="button" data-zoom="1" aria-pressed="true">Fit</button>
   <button type="button" data-zoom="2" aria-pressed="false">2×</button>
   <button type="button" data-zoom="3" aria-pressed="false">3×</button>
  </div>
 </div>
</dialog>
<footer><div class="shell"><span>Built by <a href="https://klaus.co.nz">Klaus Bravenboer</a> from <a href="https://hackhumanity.com">Hack Humanity</a>.</span><a href="https://github.com/klausbrave/robin">Source on GitHub</a><a href="#top">Back to top</a></div></footer>
</body></html>`;
}
