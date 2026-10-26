import * as THREE from 'three';

// Playback peaks estimate energy and tempo; they are not spectral bass analysis.
export class MusicMode {
  constructor(){
    this.active=false;this.musicDetected=false;this.volume=0;this.bass=0;
    this.vibrationLevel=0;this.danceSpeed=.8;this.songVibe='chill';
    this.beatPulse=0;this.isBeat=false;this.lastBeatTime=-Infinity;this.beatIntervals=[];this.bpm=0;
    this.peakHistory=[];this.lastAudio=null;this.lastPeak=0;this.silenceStartTime=null;
    this.silenceGraceMs=800;this.vibeTime=0;this.pendingVibe='chill';
    this.onDanceStart=null;this.onDanceStop=null;this.onVibeChange=null;this.onBeat=null;
  }
  async playFile(file){
    this.fileAudio?.pause();if(this.fileUrl)URL.revokeObjectURL(this.fileUrl);
    this.fileUrl=URL.createObjectURL(file);this.fileAudio=new Audio(this.fileUrl);
    this.fileContext??=new AudioContext();await this.fileContext.resume();
    this.fileAnalyser=this.fileContext.createAnalyser();this.fileAnalyser.fftSize=512;
    const source=this.fileContext.createMediaElementSource(this.fileAudio);source.connect(this.fileAnalyser);this.fileAnalyser.connect(this.fileContext.destination);
    await this.fileAudio.play();
  }
  update(audio=null,dt=1/60){
    if(this.fileAudio&&!this.fileAudio.paused){const bytes=new Uint8Array(this.fileAnalyser.fftSize);this.fileAnalyser.getByteTimeDomainData(bytes);audio={playing:true,peak:Math.max(...bytes.map(n=>Math.abs(n-128)))/128};}
    const now=performance.now(),step=Math.min(.25,Math.max(0,dt));
    const peak=Number.isFinite(audio?.peak)?THREE.MathUtils.clamp(audio.peak,0,1):0;
    const playing=!!audio?.playing;
    this.volume=THREE.MathUtils.lerp(this.volume,peak,1-Math.exp(-step*(peak>this.volume?9:3)));
    this.isBeat=false;this.beatPulse*=Math.exp(-step*8);
    if(audio!==this.lastAudio){
      const avg=this.peakHistory.reduce((a,b)=>a+b,0)/Math.max(1,this.peakHistory.length);
      const onset=peak>avg*1.22+.035&&peak>this.lastPeak+.025;
      if(playing&&peak>=.05&&(audio?.beat||onset)&&now-this.lastBeatTime>260){
        const interval=now-this.lastBeatTime;
        if(interval>=300&&interval<=1500){
          this.beatIntervals.push(interval);this.beatIntervals=this.beatIntervals.slice(-8);
          if(this.beatIntervals.length>=3){const sorted=[...this.beatIntervals].sort((a,b)=>a-b);this.bpm=60000/sorted[Math.floor(sorted.length/2)];}
        }else this.beatIntervals=[];
        this.lastBeatTime=now;this.isBeat=true;
        this.beatPulse=THREE.MathUtils.clamp(.2+peak*.8+(peak-avg),0,1);
      }
      this.peakHistory.push(peak);if(this.peakHistory.length>32)this.peakHistory.shift();
      this.lastPeak=peak;this.lastAudio=audio;
    }
    if(now-this.lastBeatTime>2500){this.bpm=0;this.beatIntervals=[];}
    if(playing&&peak>=.006){
      this.silenceStartTime=null;
      if(!this.musicDetected){this.musicDetected=true;this.onDanceStart?.({vibe:this.songVibe});}
    }else if(this.musicDetected){
      this.silenceStartTime??=now;
      if(now-this.silenceStartTime>this.silenceGraceMs){this.stop();this.onDanceStop?.();}
    }
    this.active=this.musicDetected;
    const targetEnergy=this.musicDetected?THREE.MathUtils.clamp((this.volume-.025)*1.25+this.beatPulse*.18,0,1):0;
    this.vibrationLevel=THREE.MathUtils.lerp(this.vibrationLevel,targetEnergy,1-Math.exp(-step*5));
    this.bass=this.vibrationLevel;
    const nextVibe=this.vibrationLevel>.68?'chorus':this.vibrationLevel>.3?'rocking':'chill';
    if(nextVibe!==this.pendingVibe){this.pendingVibe=nextVibe;this.vibeTime=0;}
    else this.vibeTime+=step;
    if(nextVibe!==this.songVibe&&this.vibeTime>.4){this.songVibe=nextVibe;this.onVibeChange?.(nextVibe,this.vibrationLevel);}
    const targetSpeed=THREE.MathUtils.clamp(.8+this.vibrationLevel*.2,.8,1.0);
    this.danceSpeed=THREE.MathUtils.clamp(THREE.MathUtils.lerp(this.danceSpeed,targetSpeed,1-Math.exp(-step*4)),.8,1.0);
    if(this.isBeat)this.onBeat?.(this.vibrationLevel);
    return {active:this.musicDetected,vibrationLevel:this.vibrationLevel,danceSpeed:this.danceSpeed,songVibe:this.songVibe,isBeat:this.isBeat,beatPulse:this.beatPulse,bpm:this.bpm,bass:this.bass,volume:this.volume};
  }
  stop(){
    this.musicDetected=false;this.active=false;this.vibrationLevel=0;
    this.beatPulse=0;this.bpm=0;this.beatIntervals=[];this.peakHistory=[];
    this.lastBeatTime=-Infinity;this.lastAudio=null;this.lastPeak=0;this.volume=0;this.bass=0;
    this.songVibe='chill';this.pendingVibe='chill';this.vibeTime=0;this.danceSpeed=.8;this.silenceStartTime=null;
  }
}
