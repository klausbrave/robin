// The public plates use only published dimensions, the renderer's own curves
// and two scalar motion channels from the licensed filmed performance.
import {readFileSync} from 'node:fs';
import {flightLengths} from '../src/flight-vanes.js';
import {branchFamily,chartScale} from '../src/barb-chart.js';
import {guideStations} from '../src/feather-traces.js';
const n=(x)=>Math.round(x*10)/10;
const range=(count,fn)=>Array.from({length:count},(_,i)=>fn(i)).join('');
const draw=(p)=>p.map(([x,y],i)=>(i?'L':'M')+n(x)+' '+n(y)).join('');
const link=(url,caption)=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${caption}</a>`;
const fh='https://www.featherbase.info/en/specimen/';
const recording='https://commons.wikimedia.org/wiki/File:Robin_Singing_video.webm';
const jawPaper='https://pmc.ncbi.nlm.nih.gov/articles/PMC2826496/';
const growth='https://vccimaging.org/Publications/Streit2002BPF/Streit2002BPF.pdf';
const glare='https://graphics.unizar.es/projects/FeathersAppearance_2024/';
const curved='https://chenxiang0810.github.io/procedural_feather/paper/Sig26_Feather_Compressed.pdf';
const profile='https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_profile.jpg';
const wind='https://pmc.ncbi.nlm.nih.gov/articles/PMC1578743/';
const mechanical='https://doi.org/10.1111/jeb.13630';

// A field-guide plate. Only the length of each specimen is to scale.
// One path per web, then sparse engraved hatching along each branch.
function primary(mm,i){
  const h=mm*5.1, w=mm<30?17:30.5+Math.sin(i*.64)*2, s=Math.sin;
  const tip=-6-i*.88, bend=t=>tip*t*t+5.2*s(Math.PI*t);
  const end=(t,side)=>{
    const notch=side===1&&i>3&&i<9?1-.17*Math.min(1,Math.max(0,(t-.66-i*.007)*19)):1;
    const cap=Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,1-(1-t)*7.8),2)));
    const width=w*Math.min(1,Math.max(0,(t-.089)*6.5))**.54*cap*(1-.18*t*t)*notch;
    return bend(t)+side*width*(side<0?1.09:.73)*(1+.009*s(131*t+i*8)+.007*s(171*t+i));
  };
  const web=side=>{
    const edge=Array.from({length:46},(_,j)=>{const t=.091+.909*(1-(1-j/45)**1.52);return [end(t,side),-h*t]});
    const shaft=Array.from({length:15},(_,j)=>{const t=1-j*.91/14;return [bend(t),-h*t]});
    const strokes=[[],[],[]];
    const rows=Math.round(mm*1.38);
    for(let j=0;j<rows;j++){
      const t=.118+.878*(j+.22*s(71*j+i))/rows, x=end(t,side), dist=Math.abs(x-bend(t));
      const a=t-dist*(.77+.33*t+.09*s(26*t+i))/h;
      const line='M'+n(bend(a))+' '+n(-h*a)+'Q'+n(.4*bend(a)+.6*x)+' '+n(-h*(.64*a+.36*t))+' '+n(x)+' '+n(-h*t);
      strokes[(j+3*i)%17===2&&t>.53?2:(j%2)].push(line);
    }
    const fill=side<0?'wide':'narrow';
    return `<path d="${draw([...edge,...shaft])}Z" fill="url(#rn-${fill})" stroke="#6b512e" stroke-width=".6"/>
      ${strokes.map((paths,k)=>`<path d="${paths.join('')}" fill="none" stroke="${['#fff2c4','#2f2218','#fff2c4'][k]}" stroke-width="${[.64,.56,1.55][k]}" opacity="${[.41,.38,.63][k]}"/>`).join('')}`;
  };
  const shaft=draw(Array.from({length:18},(_,j)=>[bend(j/17),-h*j/17]));
  return `<g transform="translate(${105+i*70} 370)" data-quill="${i}" class="rn-quill">
      ${web(-1)}${web(1)}
      <path d="${shaft}" stroke="#594227" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="${shaft}" transform="translate(-.7 0)" stroke="#e4c391" stroke-width="1.2" fill="none"/>
      <path d="M0 0Q1 -20 2 -${n(.24*h)}" stroke="#947540" stroke-width="3" fill="none" stroke-linecap="round"/>
      <text class="rn-id" text-anchor="middle" y="30" font-size="20" fill="#523e27">P${i+1}</text>
      ${[5,9].includes(i)?`<text x="${i===9?19:n(tip)}" y="${n(-h-11)}" fill="#883b18" font-size="21" font-weight="650" text-anchor="middle">${mm}</text>`:''}
    </g>`;
}
function wing(){
  return `<svg class="rn-figure rn-primaries" viewBox="0 0 802 420" role="img" aria-label="Ten European robin primary feathers at their model lengths. P6 is 64.5 millimetres. The small outermost P10 is only 25 millimetres.">
    <defs>
      <linearGradient id="rn-wide" x2="100%" y2="6%"><stop stop-color="#ddb570"/><stop offset=".17" stop-color="#ac7c45"/><stop offset=".66" stop-color="#806341"/><stop offset="1" stop-color="#52422f"/></linearGradient>
      <linearGradient id="rn-narrow" x2="94%" y2="22%"><stop stop-color="#453823"/><stop offset=".6" stop-color="#73562e"/><stop offset="1" stop-color="#bc944f"/></linearGradient>
    </defs>
    <g stroke="#7d714c" stroke-width="1" opacity=".35">
     ${range(7,j=>`<path d="M52 ${370-j*51}H775" stroke-dasharray="3 5"/>`)}
    </g>
    <g fill="#4b4e38" font-size="19" text-anchor="end"><text x="46" y="32">mm</text>
      ${range(4,j=>`<text x="46" y="${377-j*102}">${j*20}</text>`)}
    </g>
    ${flightLengths.P.map(primary).join('')}
  </svg>`;
}

// The same inverse curve family used by traceBarbs in the live bird.
// A small crop lets the reader see one branch without scaling camera noise.
function grain(){
  const family=branchFamily(2,1,chartScale('Contour_relief_breast'),138);
  const row=Math.round(family.lane(0,.28));
  const end=.56, map=(id,x)=>[56+x/end*698,352-(family.at(id,x)-.28)*934];
  const ridge=(id,steps)=>Array.from({length:steps},(_,i)=>map(id,end*i/(steps-1)));
  const points=ridge(row,guideStations);
  const crossed=points.map(([x,y],i)=>[x,y+(i/(points.length-1))**1.18*122]);
  const pts=ps=>ps.map(([x,y])=>n(x)+','+n(y)).join(' ');
  return `<svg class="rn-figure rn-barbs" viewBox="0 0 802 420" role="img" aria-label="The nine attachment points of a raised barb follow a single curved groove. Adjust the control to see what happens when the two shapes disagree.">
   <defs>
     <linearGradient id="rn-web" x2=".9" y2=".25"><stop stop-color="#552919"/><stop offset=".4" stop-color="#aa481b"/><stop offset=".82" stop-color="#d87c32"/><stop offset="1" stop-color="#edaa55"/></linearGradient>
     <linearGradient id="rn-glow"><stop stop-color="#e49a46"/><stop offset="1" stop-color="#ffe2a4"/></linearGradient>
     <clipPath id="rn-region"><rect x="56" y="28" width="698" height="364" rx="2"/></clipPath>
   </defs>
   <g clip-path="url(#rn-region)">
    <rect width="802" height="420" fill="url(#rn-web)"/>
    ${range(82,i=>{
      const path=draw(ridge(row-36+i,21));
      return `<path d="${path}" fill="none" stroke="#4f2413" stroke-width="3.1" opacity=".45"/>
      <path d="${path}" transform="translate(0 -2.7)" fill="none" stroke="url(#rn-glow)" stroke-width="1.3" opacity=".72"/>`;
    })}
    <path d="${draw(ridge(row,34))}" fill="none" stroke="#401d10" stroke-width="6"/>
   </g>
   <polyline id="rn-path" fill="none" stroke="#fdf9d6" stroke-width="4" points="${pts(points)}" data-fit="${pts(points)}" data-cross="${pts(crossed)}"/>
   ${points.map(([x,y])=>`<circle class="rn-anchor" cx="${n(x)}" cy="${n(y)}" r="6.5" stroke="#5b2814" fill="#fff8dc" stroke-width="2"/>`).join('')}
   <g fill="#fff8e4" font-size="21" font-weight="600">
    <path d="M56 28H211V84H56Z M594 328H754V392H594Z" fill="#512511" opacity=".88"/>
    <text x="76" y="65">Shaft side</text><text x="729" y="369" text-anchor="end">Free edge</text>
   </g>
  </svg>`;
}

function song(){
  const data=JSON.parse(readFileSync(new URL('../public/assets/repertoire/motion.json',import.meta.url),'utf8'));
  const {samples,duration,jawSource}=data.tracks.profile_song;
  if(duration!==4.2||jawSource!=='filmed-tip-separation'||samples.length!==(duration*data.rate+1)*4)throw Error('Check filmed performance before publishing');
  const channels=[0,1].map(channel=>Array.from({length:samples.length/4},(_,k)=>samples[k*4+channel]/data.scale));
  const curves=channels.map((s,j)=> {
    const y=210+131*j;
    const path=draw(s.map((a,i)=>[54+694*i/(s.length-1),y-a*95]));
    const color=j?'#3b5e47':'#a5431f';
    return `<text x="54" y="${y-105}" font-size="21" font-weight="650" fill="${color}">${j?'Throat · estimated':'Bill opening · from film'}</text>
      <path d="${path}L748 ${y}H54Z" fill="${color}" opacity=".12"/>
      <path d="${path}" stroke-width="2.7" fill="none" stroke="${color}"/>
      <path d="M54 ${y}H748" stroke="#68694e"/>
      <circle r="6.6" fill="${color}" stroke="#fff9e7" stroke-width="2" cx="54" cy="${y}" data-channel="${j}" data-trace="${s.map(a=>Math.round(a*1000)).join(',')}"/>`;
  });
  return `<svg class="rn-figure" viewBox="0 0 802 420" role="img" aria-label="Two animation curves over the same robin song. The bill opens and closes sharply. The model's throat swells and releases more slowly.">
    <text x="54" y="49" font-size="20" fill="#54533d" font-style="italic" font-family="Georgia, serif">Erithacus rubecula</text>
    <text x="748" y="49" font-size="18" text-anchor="end" fill="#54533d">Relative movement</text>
    ${range(5,j=>{
      const x=n(54+694*j/duration);
      return `<path d="M${x} 120V344" stroke="#877b5d" stroke-dasharray="4 6" opacity=".43"/>
      <text x="${x}" y="377" fill="#5e6146" font-size="19" text-anchor="middle">${j} s</text>`;
    })}
    <path id="rn-cursor" d="M54 115V344" stroke="#3d3226" stroke-width="1.5"/>
    ${curves.join('')}
  </svg>`;
}

function plates(){
  return [
    {
      id:'primaries',tab:'Wing',title:'The shortest primary is on the outside',
      copy:`Ten flight feathers attach to the bones of a robin’s hand. These are the primaries. We numbered them from the wrist outwards. On the robin we used for the model, the sixth measures 64.5 mm. The last is just 25 mm.`,
      more:`Bring the feathers together and watch the darker bands form. The 3D bird carries the same ten feathers through the fold. Their shafts bend and their broad surfaces, called vanes, slide over one another.`,
      cite:`Compare ${link(fh+'1613','the measured specimen')} with ${link(fh+'12571','a second robin')} in Featherbase. The outline varies between birds.`,
      figure:wing(),
      caption:'Lengths to scale. Width, colour and overlap are illustrative. The short feathers over the bases are omitted.',
      control:`<label class="rn-slide"><span>Apart</span><input id="rn-gap" aria-label="Overlap the primaries" type="range" min="0" max="100" value="0"><span>Overlapping</span></label>`
    },
    {
      id:'branch',tab:'Barb',title:'Follow one raised ridge',
      copy:`A branch growing out from the central shaft is called a barb. We once drew the raised barb and the surface grain separately. Across a sample from the breast and belly, a typical ridge spanned fourteen stripes.`,
      more:`Now the model follows one curve through nine points on the feather. The surface uses that same curve to place the groove. Move the slider to break the match, then bring the white points back into line.`,
      cite:`Explore ${link(growth,'Streit and Heidrich’s guide curves')} and ${link(curved,'Chen and colleagues’ method for fine detail')}. We adapted the idea of sharing a curve across many branches.`,
      figure:grain(),
      caption:'A magnified patch drawn with the model’s breast-feather equation. The offset recreates the kind of mismatch we saw.',
      control:`<label class="rn-slide"><span>Aligned</span><input id="rn-offset" aria-label="Misalign the raised barb and the surface grain" type="range" min="0" max="100" value="0"><span>Crossed</span></label>`
    },
    {
      id:'call',tab:'Song',title:'A robin sings in profile',
      copy:`Gail Hampshire filmed a singing robin from the side. We tracked the distance between its bill tips in 96 frames. The upper curve shows that opening scaled to our model.`,
      more:`The sound begins in the syrinx, low in a bird’s airway. The throat above it changes shape. The lower curve shows how we estimated that motion. Listen for the short notes and watch how the two curves separate.`,
      cite:`Adapted from ${link(recording,'Robin Singing by Gail Hampshire')} · ${link('https://creativecommons.org/licenses/by/2.0/','CC BY 2.0')}. We trimmed, filtered and faded the mono excerpt, keeping the original speed and pitch.`,
      figure:song(),
      caption:'The curves show relative movement. This song plays in the courtship scene. The flight preview ends with a different whistle.',
      control:`<div class="rn-listen"><button type="button" id="rn-play">Play song</button>
        <input type="range" id="rn-time" min="0" max="4.2" value="0" step=".005" aria-label="Song position in seconds">
        <output for="rn-time">0.00 s</output></div><p id="rn-alert" role="status"></p>`
    }
  ];
}


// Sources are grouped by the question a reader might ask in the viewer.
function shelf(){
  const shelves=[
    ['Which details belong to a robin?',[
      `${link('https://frodriguezsanchez.net/pdf/Jovanietal_Ibis_2012.pdf#page=2','Roger Jovani, Jesús M. Avilés and Francisco Rodríguez-Sánchez')} compared the breast, grey fringe, back and belly. Their measurements helped us keep a distinct grey border as we softened the edges of the orange plumage. The width varies among birds.`,
      `${link(profile,'C-M’s profile photograph')} provided real grain for the cheek, shoulder and coat. Generated reference views helped set the overall colour. See ${link('https://www.allaboutbirds.org/guide/European_Robin/lifehistory','Cornell Lab’s species account')} for feeding, movement and nesting behaviour.`,
    ]],
    ['How does the wing change shape?',[
      `${link(wind,'Anders Hedenström, Mikael Rosén and Geoffrey Spedding')} measured 14.1 to 15.5 wingbeats per second in one robin in a wind tunnel. Their Figure 6 guided our normal beat rate of 14.65. We slow the film down to show the turn.`,
      `The wrist and the long feathers move together. The Stanford dissertations of ${link('https://purl.stanford.edu/ys553yz4788','Amanda Stowers')} and ${link('https://purl.stanford.edu/dz736db7415','Laura Matloff')} explain the underlying mechanics. ${link('https://pubmed.ncbi.nlm.nih.gov/31949079/','Matloff and colleagues')} also show how neighbouring feathers catch and release. Pigeons helped explain the motion. The lengths come from robins.`,
      `Compare the short outermost primary in ${link(fh+'12577','specimen 12577')} and ${link(fh+'12580','specimen 12580')}. When the bird folds its wing, many shafts disappear under short covering feathers called coverts.`
    ]],
    ['How much can a feather bend?',[
      `${link(mechanical,'Iván de la Hera and colleagues')} measured the innermost primary of European robins. A wider shaft from top to bottom and shorter barbs were associated with greater bending stiffness. Their test loaded a clamped feather. It cannot tell us how far the outermost tip should lag in flight.`,
      `${link('https://www.tkim.graphics/FEATHERS/2024_Jouve.pdf#page=8','Jean Jouve and colleagues')} found that a vane resists stretching much more strongly along its barbs than across them. We studied ${link('https://gitlab.inria.fr/elan-public-code/feather-shell','the team’s simulation')} and checked their sample data. Our browser model bends and twists the shaft with a few controlled shapes and corrects for unwanted shortening.`,
      `For a closer look, read ${link('https://eprints.soton.ac.uk/480833/','Christian Laurent’s doctoral work on shaft structure')} and ${link('https://www.lunduniversity.lu.se/publication/bc3f6deb-eb4a-4b3c-8b1f-ee51db7fd621','Frida Alenius’s thesis on feather aerodynamics')}. The flutter in our animation remains an approximation.`
    ]],
    ['How do the smallest branches stay together?',[
      `${link('https://doi.org/10.14288/1.0051558','Lisa Streit’s doctoral research')} treats feather shape, placement and growth as separate questions. ${link(growth,'Streit and Wolfgang Heidrich')} show how a handful of curves can describe a family of related branches. We give the breast and cheek different curves and spacing.`,
      `The smaller branches on a barb are called barbules. They interlock in a firm web. In down they can spread out. ${link('https://pubmed.ncbi.nlm.nih.gov/32748406/','Péter L. Pap and colleagues')} found wide variation in down across species. Our tufts are an artistic fit to visible gaps.`,
      `${link('https://history.siggraph.org/wp-content/uploads/2022/09/2019-Talks-Augello_Hummingbird.pdf','DreamWorks’ Hummingbird')} and ${link('https://research.pixar.com/docs/2026.SiggraphTalks.PCB.pdf','Pixar’s feather system')} explain how simpler surfaces can carry thousands of moving strands. In our model each rising tuft carries its own finer branches.`
    ]],
    ['Why do the edges glow?',[
      `${link(glare,'Juan Raúl Padrón-Griffe and colleagues')} show how small structures hide one another as the view changes. ${link(curved,'Xiang Chen and colleagues')} average the contribution of fine branches as a camera pulls back. We use the same principle to quiet patterns finer than a screen pixel.`,
      `One feather can shade a second. ${link('https://www.graphics.stanford.edu/papers/deepshadows/','Tom Lokovic and Eric Veach')} describe how to keep track of light that passes through several depths. Our version looks back towards the sun through a limited number of moving layers. We model direct light and light scattered inside a feather separately.`,
      `${link('https://www.graphics.cornell.edu/~todd/pcg/PhD.html','Todd Harvey’s dissertation')} connects reflections to branch direction. ${link('https://open.clemson.edu/all_dissertations/3916/','Jessica Baron-Lis’s dissertation')} explores how to measure different regions of one sample. Our transmitted colours are estimates. We lack those measurements for a robin primary.`
    ]],
    ['What do the eyes and feet reveal?',[
      `${link('https://www.zobodat.at/pdf/Vogelwarte_57_2019_0091-0098.pdf#page=3','Schütz and Schulze')} measured a mean iris diameter of 4.79 mm in five robins. That figure refers to the iris alone. ${link('https://pmc.ncbi.nlm.nih.gov/articles/PMC7289142/','Michał Polakowski and colleagues')} recorded brown irises in 35 of 56 adults. Our bird represents one of the brown-eyed adults.`,
      `Look for the reflected sky in ${link('https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_with_cocked_head.jpg','Francis C. Franklin’s photograph')}. Our close view samples the surrounding trees and perch near the eye. The reflection moves across a curved cornea as the camera changes angle.`,
      `${link('https://pmc.ncbi.nlm.nih.gov/articles/PMC4448815/','Spencer B. Backus and colleagues')} studied how tendons act across several toe joints during grasping. We bend the digits around the branch and check the feet against the moving belly in flight. The contact test measures clearance. Grip force remains unknown.`
    ]],
    ['Which movements come from the recording?',[
      `${link(recording,'Gail Hampshire’s side view')} gives us a way to track bill opening through a phrase. The camera sees a projected distance. Motion blur and head turns make it an imperfect estimate of the true angle.`,
      `${link(jawPaper,'Tobias Riede and Roderick Suthers')} filmed the changing throat cavity of white-throated sparrows with X-rays. We gave the throat its own motion, separate from the bill and chest. We have no equivalent internal measurements for this robin.`,
      `For ${link('https://www.inaturalist.org/observations/269917496','Imogen Jones’s spring song')} and ${link('https://xeno-canto.org/700239','Pietro Maiorana’s whistle')}, the model estimates bill timing from the sound. The ${link('https://www.allaboutbirds.org/guide/European_Robin/sounds','Cornell Lab sound guide')} puts these different voices in context.`
    ]],
    ['Which code can I study?',[
      `These open-source examples were reading material. The robin uses its own implementation.`,
      `${link('https://github.com/majidmanzarpour/threejs-procedural-animals/blob/c95ae49346aa8e140a924376cec6cf0073d99512/src/species/chicken/wingStack.js#L19-L112','Majid Manzarpour’s Three.js wing')} checks the height of the feather stack at several poses so the coverts can sit above it. The grid and proportions suit a chicken.`,
      `${link('https://github.com/thekesslereffect/groomlab/blob/b6ce9412d6a6466b3dadeb0e3692172f7b8f41cd/engine/core/src/operators/feather_ops.cpp#L450-L518','GroomLab’s C++ feather operator')} groups down and neighbouring branches into tufts. Its ${link('https://github.com/thekesslereffect/groomlab/blob/b6ce9412d6a6466b3dadeb0e3692172f7b8f41cd/engine/core/src/card_feathers.cpp#L292-L331','surface fitting code')} checks where a branch reaches farthest. A curled tip can turn back before it ends.`,
      `${link('https://github.com/richy-builds/pavo-peacock/blob/d7ccfd145e3e11b745013564e58738e42ed42ed9/src/feather/geometry.ts#L46-L76','Richard Judge’s PAVO')} places forks consistently as detail changes. ${link('https://github.com/CreativeTools/ct-feather-generator/blob/18486371f778c66dccd90af7971fc552df249ec2/ct-feather-generator.ms#L107-L144','Creative Tools’ feather generator')} controls length, angle and bend along the shaft. Both are useful starting points for drawing one feather.`
    ]],
  ];
  return `<div id="research-sources" class="rn-shelf">
    <h3>Field notes &amp; further reading</h3>
    <div class="rn-folders">${shelves.map(([q,paragraphs])=>`<details><summary>${q}</summary>
      ${paragraphs.map(p=>`<p>${p}</p>`).join('')}</details>`).join('')}</div>
  </div>`;
}

export default function render(){
  const list=plates();
  return `<div class="rn-heading"><div><span class="label">01 &nbsp; / &nbsp; Research</span>
   <h2>Learning from a living bird</h2></div>
   <div class="rn-picker" role="group" aria-label="Choose a research study" hidden>
     ${list.map((p,i)=>`<button type="button" aria-controls="research-${p.id}" aria-pressed="${i===0}">${p.tab}</button>`).join('')}
   </div>
  </div>
  ${list.map((p,i)=>`<article class="rn-plate" id="research-${p.id}" aria-labelledby="research-${p.id}-title">
   <figure><div class="rn-paper">${p.figure}<div class="rn-controls" hidden>${p.control}</div></div><figcaption>${p.caption}</figcaption></figure>
   <div class="rn-text"><span class="label">Plate ${['I','II','III'][i]} &nbsp; / &nbsp; ${['The primaries','The breast','The voice'][i]}</span>
     <h3 id="research-${p.id}-title">${p.title}</h3><p>${p.copy}</p><p>${p.more}</p><p class="rn-cite">${p.cite}</p>
   </div>
  </article>`).join('')}
  ${shelf()}`;
}
