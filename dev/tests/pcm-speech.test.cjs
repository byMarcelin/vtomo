const test=require('node:test'),assert=require('node:assert/strict');
const {PcmSpeech}=require('./load-renderer-module.cjs')('pcm-speech.js');
function fixture(){
  const sources=[],context={currentTime:5,destination:{},createGain:()=>({gain:{value:0},connect(){},disconnect(){}}),createBuffer:(_n,length,rate)=>({duration:length/rate,copyToChannel(){}}),createBufferSource:()=>{const source={connect(){},disconnect(){},start(time){this.time=time;},stop(){this.stopped=true;}};sources.push(source);return source;}};
  let done=0;const speech=new PcmSpeech(context,{onDone:()=>done++});return {speech,context,sources,done:()=>done};
}
const chunk=n=>new Uint8Array(new Float32Array(n).fill(.1).buffer);
test('PCM begins before the utterance ends and schedules chunks without boundary gaps',()=>{
  const f=fixture();f.speech.push(chunk(1920));assert.equal(f.sources.length,0);
  f.speech.push(chunk(1920));assert.equal(f.sources.length,2);assert.equal(f.done(),0);
  assert.ok(Math.abs(f.sources[1].time-f.sources[0].time-.08)<1e-9);
  f.context.currentTime=5.08;f.speech.push(chunk(1920));assert.ok(Math.abs(f.sources[2].time-f.sources[1].time-.08)<1e-9);
  f.speech.end();assert.equal(f.done(),0);for(const source of f.sources)source.onended();assert.equal(f.done(),1);
});
test('short final chunks flush and cancellation stops scheduled audio and ignores late data',()=>{
  const f=fixture();f.speech.push(chunk(960));f.speech.end();assert.equal(f.sources.length,1);
  f.speech.stop();assert.equal(f.sources[0].stopped,true);f.speech.push(chunk(4800));assert.equal(f.sources.length,1);assert.equal(f.done(),0);
});
