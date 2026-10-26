// Schedule raw PCM chunks on one audio clock. Chunk boundaries never restart speech.
export class PcmSpeech {
  constructor(context,{volume=1,analyser,onDone=()=>{}}={}){
    this.context=context;this.onDone=onDone;this.gain=context.createGain();this.gain.gain.value=volume;
    this.gain.connect(analyser||context.destination);if(analyser)analyser.connect(context.destination);
    this.sources=new Set();this.pending=[];this.ended=false;this.stopped=false;this.started=false;this.nextAt=0;
  }
  push(data,sampleRate=24000){
    if(this.stopped)return;
    const bytes=typeof data==='string'?Uint8Array.from(atob(data),c=>c.charCodeAt(0)):data;
    const samples=new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    if(!samples.length)return;
    this.pending.push({samples,sampleRate});this.schedule();
  }
  schedule(){
    if(this.stopped)return;
    const buffered=this.pending.reduce((sum,p)=>sum+p.samples.length/p.sampleRate,0);
    if(!this.started&&buffered<.16&&!this.ended)return;
    this.started=true;
    for(const {samples,sampleRate} of this.pending.splice(0)){
      const buffer=this.context.createBuffer(1,samples.length,sampleRate);buffer.copyToChannel(samples,0);
      const source=this.context.createBufferSource();source.buffer=buffer;source.connect(this.gain);
      this.nextAt=Math.max(this.nextAt,this.context.currentTime+.035);
      this.sources.add(source);source.onended=()=>{this.sources.delete(source);source.disconnect();this.finish();};
      source.start(this.nextAt);this.nextAt+=buffer.duration;
    }
    this.finish();
  }
  end(){this.ended=true;this.schedule();}
  finish(){if(this.ended&&!this.sources.size&&!this.pending.length&&!this.stopped){this.stopped=true;this.gain.disconnect();this.onDone();}}
  stop(){this.stopped=true;for(const source of this.sources){source.onended=null;try{source.stop();}catch{}source.disconnect();}this.sources.clear();this.pending=[];this.gain.disconnect();}
}
