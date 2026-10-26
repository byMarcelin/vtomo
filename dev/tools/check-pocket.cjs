const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),readline=require('node:readline');
const root=path.resolve(__dirname,'../..'),runtime=JSON.parse(fs.readFileSync(path.join(root,'.local/pocket-runtime.json')));
const reference=process.argv.includes('--preset')?'alba':path.join(root,'.local/voice-reference.wav');
const log=fs.openSync(path.join(root,'.local/pocket-check.log'),'w'),started=Date.now(),events=[],chunks=[];
const worker=spawn(runtime.python,['-u',path.join(root,'app/voice/pocket_worker.py'),'--voice',reference,...(runtime.config?['--config',runtime.config]:[])],{cwd:root,windowsHide:true,stdio:['pipe','pipe',log]});fs.closeSync(log);
const timer=setTimeout(()=>{finish({ok:false,error:'Pocket check timed out.'});},180000);
let cancelled=false,firstAt=null;
const send=item=>worker.stdin.write(JSON.stringify(item)+'\n');
function finish(extra){clearTimeout(timer);const result={...extra,reference:path.basename(reference),loadAndCheckMs:Date.now()-started,events};fs.writeFileSync(path.join(root,'.local/pocket-check.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({...extra,reference:path.basename(reference),elapsedMs:Date.now()-started}));worker.kill();}
readline.createInterface({input:worker.stdout}).on('line',line=>{
  const event=JSON.parse(line),{data,...meta}=event;events.push(meta);
  if(event.type==='ready')send({command:'speak',id:'first',text:'Okay, I am right here. Let us make this feel natural.'});
  if(event.type==='audio-chunk'&&event.id==='first'){firstAt??=Date.now();chunks.push(Buffer.from(data,'base64'));}
  if(event.type==='audio-done'&&event.id==='first'){
    const floats=Buffer.concat(chunks),pcm=Buffer.alloc(floats.length/2);for(let i=0;i<floats.length/4;i++)pcm.writeInt16LE(Math.round(Math.max(-1,Math.min(1,floats.readFloatLE(i*4)))*32767),i*2);
    const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(pcm.length+36,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(24000,24);h.writeUInt32LE(48000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);fs.writeFileSync(path.join(root,'.local/pocket-preview.wav'),Buffer.concat([h,pcm]));
    send({command:'speak',id:'cancel',text:'This is a deliberately long sentence so the test can stop generation as soon as the first piece of audio arrives, before the rest is generated.'});
  }
  if(event.type==='audio-chunk'&&event.id==='cancel'&&!cancelled){cancelled=true;send({command:'cancel',id:'cancel'});send({command:'speak',id:'next',text:'Ready for the next thing.'});}
  if(event.type==='audio-done'&&event.id==='next'){
    const initial=events.find(e=>e.type==='audio-done'&&e.id==='first'),cancel=events.find(e=>e.type==='audio-done'&&e.id==='cancel');
    finish({ok:chunks.length>1&&initial.firstAudioMs<initial.elapsedMs&&cancel?.cancelled===true,firstAudioMs:initial.firstAudioMs,totalGenerationMs:initial.elapsedMs,chunks:chunks.length,cancellation:cancel?.cancelled===true});
  }
  if(event.type==='fatal'||event.type==='error')finish({ok:false,error:event.message});
});
worker.on('error',error=>finish({ok:false,error:error.message}));
