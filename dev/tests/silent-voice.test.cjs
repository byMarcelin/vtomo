const test=require('node:test');const assert=require('node:assert/strict');
const {Voice}=require('../../app/main/voice.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('silent sessions never launch a TTS process or schedule audio',async()=>{
  const events=[];const voice=new Voice('does-not-exist',{data:{voice:false,voiceEngine:'kitten'}},(type,data)=>events.push({type,data}));
  voice.start();voice.speak('This must stay silent.','happy','greeting');await voice.queue;
  assert.equal(voice.proc,null);assert.equal(voice.pending.size,0);assert.deepEqual(events,[]);
});
test('a silent preview leaves the saved voice preference enabled',async()=>{
  const events=[],settings={data:{voice:true,voiceEngine:'kitten'}};
  const voice=new Voice('does-not-exist',settings,(type,data)=>events.push({type,data}),{silent:true});
  voice.start();voice.speak('Silent preview');await voice.queue;
  assert.equal(settings.data.voice,true);assert.equal(voice.proc,null);assert.deepEqual(events,[]);
});
test('the new voice reads the exact text, including greetings, instead of playing old samples',async()=>{
  const events=[],spoken=[];const voice=new Voice('.', {data:{voice:true,voiceEngine:'kitten'}},(type,data)=>events.push({type,data}));
  voice.synth=async text=>{spoken.push(text);return {data:'sample-audio'};};
  voice.speak('Exactly the visible greeting.','happy','greeting');await voice.queue;
  assert.deepEqual(spoken,['Exactly the visible greeting.']);
  assert.equal(events.find(e=>e.type==='audio').data.engine,'kitten');
  assert.equal(events.find(e=>e.type==='audio').data.text,spoken[0]);
});
test('a superseded displayed line is cancelled before speech generation',async()=>{
  const spoken=[];const voice=new Voice('.',{data:{voice:true,voiceEngine:'kitten'}},()=>{});
  voice.synth=async text=>{spoken.push(text);return {data:'audio'};};
  voice.speak('Old line');voice.speak('Current line');await voice.queue;
  assert.deepEqual(spoken,['Current line']);
});
test('waiting words persist in cache, reuse audio and finish before a spoken reply',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'marcy-fillers-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const events=[],voice=new Voice(root,{data:{voice:true,voiceEngine:'kokoro',voiceStyle:'charming'}},(type,data)=>events.push({type,data}));
  voice.setPhrases({waiting:[{text:'Generated waiting one.',emotion:'neutral'},{text:'Generated waiting two.',emotion:'neutral'},{text:'Generated waiting three.',emotion:'neutral'}]});
  let synths=0;voice.synth=async()=>{synths++;return {data:Buffer.from('RIFF-cached-filler').toString('base64')};};
  await voice.warmFillers();await voice.warmFillers();assert.equal(synths,3);
  t.mock.timers.enable({apis:['setTimeout']});voice.beginWaiting();t.mock.timers.tick(2200);
  assert.equal(events.find(e=>e.type==='audio').data.filler,true);
  voice.speak('The complete answer.','soft','desktop');await voice.queue;
  assert.equal(events.find(e=>e.type==='stop-audio').data.keepFiller,true);
  assert.equal(events.find(e=>e.type==='stop-audio').data.keepSpeech,true);
  const count=events.filter(e=>e.type==='audio').length;t.mock.timers.tick(20000);assert.equal(events.filter(e=>e.type==='audio').length,count);
  voice.dispose();
});
test('Pocket replies generate serially without cancelling earlier queued lines',async()=>{
  const events=[],spoken=[],voice=new Voice('.',{data:{voice:true,voiceEngine:'pocket'}},(type,data)=>events.push({type,data}));
  let release;voice.synth=async(text,_emotion,options)=>{assert.equal(options.stream,true);spoken.push(text);if(spoken.length===1)await new Promise(resolve=>release=resolve);return {};};
  voice.speak('First complete line.');voice.speak('Second complete line.');
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(spoken,['First complete line.']);
  release();await voice.queue;assert.deepEqual(spoken,['First complete line.','Second complete line.']);
  assert.ok(events.filter(e=>e.type==='stop-audio').every(e=>e.data.keepQueue));
  voice.dispose();
});
