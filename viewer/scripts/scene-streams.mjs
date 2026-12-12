// Sites may return HTTP 200 to a byte-range request. Make the two longer
// films independently seekable without any transcoding. The standalone MP4s
// remain the fallback, and no fragments are fetched before the first action.
import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

function chunks(data){
  const offsets=[0];
  for(let i=0;i<data.length;){
    const size=data.readUInt32BE(i),tag=data.toString('ascii',i+4,i+8);
    assert(size>=8&&i+size<=data.length);
    if(tag==='moof')offsets.push(i);
    else assert(['ftyp','moov','mdat'].includes(tag),'Unexpected fragment box '+tag);
    i+=size;
  }
  return offsets.map((o,i)=>data.subarray(o,offsets[i+1]));
}
export async function sceneStreams(dir){
  const page=join(dir,'index.html');
  let html=await readFile(page,'utf8');
  for(const name of ['flight','making']){
    const input=join(dir,'media',name+'.mp4');
    const {packets,streams}=JSON.parse(execFileSync('ffprobe',['-v','error','-of','json','-select_streams','v:0',
      '-show_entries','packet=pts_time,flags:stream=duration,codec_name,nb_frames',input]));
    assert(streams[0].codec_name==='h264'&&packets.length===Number(streams[0].nb_frames));
    const starts=packets.filter(p=>p.flags.includes('K')).map(p=>Number(p.pts_time));
    const data=execFileSync('ffmpeg',['-nostdin','-v','error','-i',input,'-map','0:v:0','-map','0:a:0',
      '-map_metadata','-1','-map_chapters','-1','-c','copy','-fflags','+bitexact',
      '-movflags','+frag_keyframe+delay_moov+default_base_moof+skip_trailer','-f','mp4','pipe:1'],{maxBuffer:25*1024*1024});
    const pieces=chunks(data);
    assert.equal(starts.length+1,pieces.length);
    assert.equal(starts[0],0);
    const avc=pieces[0].indexOf('avcC');
    assert(avc>0);
    const codec=pieces[0].toString('hex',avc+5,avc+8).toUpperCase();
    const stem=name+'-'+createHash('sha256').update(data).digest('hex').slice(0,12)+'-';
    const spec={stem,codec,duration:Number(streams[0].duration),starts};
    const source='src="media/'+name+'.mp4"';
    assert(html.includes(source));
    html=html.replace(source,source+" data-segments='"+JSON.stringify(spec)+"'");
    for(const [index,bytes] of pieces.entries()){
      assert(bytes.length>0&&bytes.length<4_000_000);
      await writeFile(join(dir,'media',stem+index+'.m4s'),bytes);
    }
    console.log(name,starts.length,'keyframe intervals, first picture in',pieces[0].length+pieces[1].length,'bytes');
  }
  await writeFile(page,html);
}
