import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation';
import policyModule from '../shared/motion-policy.cjs';
import { createDanceVariant } from './dance-variants.js';
import { activeDanceRanges } from './motion-health.js';
const {catalog,entries,MotionPolicy}=policyModule;
const IDLES=['idle','idle2','idle3','idle4','idle5','handsBehind','hairTouch','handsOnHips','hipRest','sideLean'];
const SEATED_IDLES=['sit','sit2','sit3','sit4','sit5'];

// Authored clips supply the body/finger poses. The scheduler gives them room,
// avoids recent repeats, and sequences sitting/standing transitions.
export class MotionController {
  constructor(vrm){
    this.vrm=vrm;this.mixer=new THREE.AnimationMixer(vrm.scene);this.actions=new Map();this.policy=new MotionPolicy();this.time=0;this.name='idle';this.endAt=Infinity;this.nextIdle=4;this.nextRest=100+Math.random()*60;this.standAt=Infinity;this.nextReaction=20;this.energy=0;this.manualUntil=0;this.posture='standing';this.pending=null;this.lastMood='neutral';this.seatHeight=.5;
    this.dancing=false;this.danceSpeed=1.0;this.nextDanceChange=Infinity;this.danceOffsets=[];this.lastDanceChange=0;this.danceBand=0;this.usedDances=new Set();
    this.danceRanges=new Map();this.rejectedDances=[];
    this.taskOffsets=[];this.taskNeutral=null;
  }
  async load({deferDances=false,onlyDances=false}={}){
    const loader=new GLTFLoader();loader.register(parser=>new VRMAnimationLoaderPlugin(parser));
    const eyeBones=new Set(['leftEye','rightEye'].map(name=>this.vrm.humanoid.getNormalizedBoneNode(name)?.name));
    const files=new Map();
    const items=catalog.filter(item=>onlyDances?item.dance:!deferDances||!item.dance);
    const results=await Promise.allSettled(items.map(async item=>{
      const file=(item.source==='tk256'?'':item.source+'-')+item.file;
      if(!files.has(file))files.set(file,loader.loadAsync(`marcy://app/motions/${file}.vrma`));
      const gltf=await files.get(file);
      const animation=gltf.userData.vrmAnimations?.[0];if(!animation)throw new Error('No VRM animation in '+file);
      let clip=createVRMAnimationClip(animation,this.vrm);clip.name=item.id;
      if(item.trim)clip=THREE.AnimationUtils.subclip(clip,item.id,item.trim[0]*30,item.trim[1]*30,30);
      if(item.holdAt!=null){
        clip=new THREE.AnimationClip(item.id,6,clip.tracks.map(track=>{
          const value=Array.from(track.createInterpolant().evaluate(item.holdAt)),held=track.clone();
          held.times=new Float32Array([0,6]);held.values=new Float32Array([...value,...value]);return held;
        }));
      }
      clip.tracks=clip.tracks.filter(track=>!eyeBones.has(track.name.split('.')[0])&&!track.name.includes('.weight')&&!track.name.includes('lookAt'));
      const hips=this.vrm.humanoid.getNormalizedBoneNode('hips');
      for(const track of clip.tracks)if(track.name===hips.name+'.position'){
        const x=track.values[0],z=track.values[2];
        const y=track.values[1];
        for(let i=0;i<track.values.length;i+=3){track.values[i]=item.locomotion?0:item.featured?(item.rootOffsetX||0):item.dance?THREE.MathUtils.clamp(track.values[i]-x,-.10,.10):track.values[i]-x;track.values[i+2]=item.featured||item.locomotion?0:item.dance?THREE.MathUtils.clamp(track.values[i+2]-z,-.07,.07):track.values[i+2]-z;if(item.gravityRoot)track.values[i+1]=y;}
        if(item.id==='sit')this.seatHeight=track.values[1]-.07;
      }
      if(item.variation)clip=createDanceVariant(clip,this.vrm,item.variation);
      if(item.dance){
        const names=new Set(['hips','spine','chest','leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm','leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg'].map(name=>this.vrm.humanoid.getNormalizedBoneNode(name)?.name));
        const ranges=activeDanceRanges(clip,names);
        if(!ranges.length){this.rejectedDances.push(item.id);return;}
        this.danceRanges.set(item.id,ranges);
      }
      clip.name=item.id;
      this.actions.set(item.id,this.mixer.clipAction(clip));
    }));
    if(!this.actions.has('idle'))throw new Error('The idle motion could not load.');
    if(!onlyDances){this.direct(this.actions.has('handsBehind')?'handsBehind':'idle',0);this.mixer.update(0);}
    return {loaded:[...this.actions.keys()],individualCount:catalog.filter(x=>!x.internal&&this.actions.has(x.id)).length,rejectedDances:this.rejectedDances,errors:results.filter(r=>r.status==='rejected').map(r=>r.reason.message)};
  }
  loadDances(){return this.danceLoading??=this.load({onlyDances:true});}
  direct(name,fade=.65){
    const action=this.actions.get(name);if(!action)return false;
    const previous=this.current;this.name=name;this.current=action;
    const item=entries.get(name),looping=!!item?.loop;
    if(item?.dance)this.usedDances.add(name);
    action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).setLoop(looping?(item.pingPong?THREE.LoopPingPong:THREE.LoopRepeat):THREE.LoopOnce,looping?Infinity:1);
    action.clampWhenFinished=!looping;action.fadeIn(fade).play();if(previous&&previous!==action)previous.fadeOut(fade);
    if(item?.dance){
      const ranges=this.danceRanges.get(name)||[{start:0,end:action.getClip().duration}],range=ranges[Math.floor(this.policy.random()*ranges.length)];
      action.time=range.start+this.policy.random()*Math.max(0,range.end-range.start-16);this.danceEnd=range.end;
    }
    this.endAt=looping?Infinity:this.time+Math.max(.4,action.getClip().duration-fade);
    return true;
  }
  play(name,manual=false){
    if(this.dancing&&!entries.get(name)?.dance)return false;
    const item=entries.get(name);if(!item||!this.actions.has(name))return false;
    if(item.edge&&!this.edgeReady){this.edgeRequest={name,manual};return true;}
    this.pending=null;
    if(item.seated&&this.posture==='standing'){
      this.pending=name;this.posture='sitting-down';this.direct('sitEnter');this.standAt=this.time+12;this.nextRest=this.time+150+Math.random()*60;
    }else if(!item.seated&&this.posture==='seated'){
      this.pending=name;this.posture='standing-up';this.direct('sitExit');
    }else{this.posture=item.seated?'seated':'standing';this.direct(name);}
    if(manual)this.manualUntil=this.time+14;
    this.nextIdle=this.time+5+Math.random()*5;return true;
  }
  choose(name){this.play(name,true);}
  completeEdge(){
    const request=this.edgeRequest;if(!request)return;
    this.edgeRequest=null;this.taskActive=false;this.edgeReady=true;this.play(request.name,request.manual);this.edgeReady=false;
    this.manualUntil=this.time+9;this.nextIdle=this.time+9;this.nextReaction=this.time+12;
  }
  cancelEdge(){this.edgeRequest=null;}
  preview(name,at=1){
    this.pending=null;this.posture=entries.get(name)?.seated?'seated':'standing';this.direct(name,0);this.manualUntil=Infinity;this.endAt=Infinity;this.mixer.timeScale=0;this.current.time=Math.min(at,this.current.getClip().duration-.02);this.mixer.update(0);
  }
  interact(){
    if(this.dancing){return this.nextDanceRoutine();}
    const name=this.posture==='seated'?this.policy.nextSeated(this.name):this.policy.pick(['wave','blush','jump','raise2','relax','thinking'],this.name);this.play(name,true);return name;
  }
  startDance(name=null,energy=0.6){
    this.cancelEdge();
    this.dancing=true;this.manualUntil=0;this.standAt=Infinity;
    this.danceBand=energy<=.45?0:energy>=.75?2:1;this.lastDanceChange=this.time;
    if(this.posture==='seated'){
      this.pending=name||this.pickDance(energy);
      this.posture='standing-up';this.direct('sitExit',0.35);return this.pending;
    }
    this.posture='standing';
    const next=name||this.pickDance(energy);
    this.direct(next,0.45);
    const dur=this.current?.getClip()?.duration||10;
    this.nextDanceChange=this.time+Math.max(8,Math.min(dur,22+Math.random()*12));
    return next;
  }
  stopDance(){
    if(!this.dancing)return;
    this.dancing=false;this.pending=null;this.posture='standing';
    if(this.current)this.current.setEffectiveTimeScale(1.0);
    this.direct('idle',0.6);
    this.nextIdle=this.time+3;this.nextRest=this.time+120;
  }
  pickDance(energy){
    // A failed asset must never leave her stuck in an old routine.
    for(let i=0;i<catalog.length;i++){const next=this.policy.nextDance(this.name,energy);if(this.actions.has(next))return next;}
    return 'idle';
  }
  nextDanceRoutine(energy=0.6){
    if(!this.dancing)return;
    const next=this.pickDance(energy);
    this.direct(next,0.45);
    this.lastDanceChange=this.time;this.danceBand=energy<=.45?0:energy>=.75?2:1;
    const dur=this.current?.getClip()?.duration||10;
    this.nextDanceChange=this.time+Math.max(8,Math.min(dur,22+Math.random()*12));
    return next;
  }
  taskNeutralBones(){
    if(!this.taskNeutral){
      this.taskNeutral=[];
      for(const track of this.actions.get('idle')?.getClip().tracks||[]){
        if(!track.name.endsWith('.quaternion'))continue;
        const node=this.vrm.scene.getObjectByName(track.name.slice(0,-11));if(!node)continue;
        this.taskNeutral.push([node,new THREE.Quaternion().fromArray(track.createInterpolant().evaluate(.2))]);
      }
    }
    return this.taskNeutral;
  }
  saveTaskOffset(node){if(!this.taskOffsets.some(([saved])=>saved===node))this.taskOffsets.push([node,node.quaternion.clone()]);}
  relaxTaskArm(side,weight=1){
    const names=['Shoulder','UpperArm','LowerArm','Hand',...['Index','Middle','Ring','Little'].flatMap(finger=>['Proximal','Intermediate','Distal'].map(part=>finger+part)),...['Metacarpal','Proximal','Distal'].map(part=>'Thumb'+part)];
    const arm=new Set(names.map(name=>this.vrm.humanoid.getNormalizedBoneNode(side+name)).filter(Boolean));
    for(const [node,neutral] of this.taskNeutralBones())if(arm.has(node)){
      this.saveTaskOffset(node);node.quaternion.slerp(neutral,THREE.MathUtils.clamp(weight,0,1));
    }
  }
  applyTaskEffort(name,effort){
    if(!['taskLaunch','taskAir','taskLand','taskFall'].includes(name))return;
    effort=THREE.MathUtils.clamp(Number.isFinite(effort)?effort:1,0,1);
    const minimum=name==='taskLaunch'?.22:name==='taskLand'?.25:name==='taskAir'?.38:.55;
    const strength=THREE.MathUtils.lerp(minimum,1,effort);if(strength>=.999)return;
    // Small hops keep a relaxed standing pose instead of using the same full
    // crouch and tucked legs as a high jump. Identity would be a T-pose here.
    for(const [node,neutral] of this.taskNeutralBones()){
      this.saveTaskOffset(node);node.quaternion.slerp(neutral,1-strength);
    }
  }
  update(dt,time,{energy=0,paused=false,mood='neutral',streakMs=0,keys=0,idleMs=0,dancing=false,musicEnergy=0,musicIntensity=0,musicSpeed=null,beatPulse=0,isBeat=false,taskMotion=null,taskEffort=1,taskPhaseProgress=null,taskPhaseDuration=null}={}){
    const upset=mood==='angry'||mood==='sad';if(upset){dancing=false;energy=0;this.cancelEdge();if(mood!==this.lastMood){this.pending=null;this.manualUntil=0;this.nextIdle=0;this.nextReaction=0;}}
    for(const [node,rotation] of this.danceOffsets)node.quaternion.copy(rotation);
    this.danceOffsets=[];
    for(const [node,rotation] of this.taskOffsets)node.quaternion.copy(rotation);
    this.taskOffsets=[];
    this.time=time;this.energy=THREE.MathUtils.lerp(this.energy,paused?0:energy,1-Math.exp(-dt*5));
    if(!paused){
      if(taskMotion){
        if(this.dancing)this.stopDance();
        this.pending=null;this.posture='standing';this.standAt=Infinity;
        if(this.name!==taskMotion)this.direct(taskMotion,.18);
        const duration=Number.isFinite(taskPhaseDuration)&&taskPhaseDuration>0?taskPhaseDuration:taskMotion==='taskLaunch'?.32:taskMotion==='taskLand'?.5:null;
        const synchronized=['taskLaunch','taskLand'].includes(taskMotion)&&Number.isFinite(taskPhaseProgress);
        if(synchronized&&this.current){
          // Follow the physical push/landing once, with no wrap or double jump
          // when a slow renderer skips part of a short anticipation phase.
          this.current.paused=false;this.current.time=THREE.MathUtils.clamp(taskPhaseProgress,0,.99999)*this.current.getClip().duration;this.current.setEffectiveTimeScale(0);
        }else if(duration)this.current?.setEffectiveTimeScale(this.current.getClip().duration/duration);
        this.taskActive=true;this.mixer.update(dt);
        this.applyTaskEffort(taskMotion,taskEffort);
      }else if(dancing){
        if(!this.dancing)this.startDance(null,musicEnergy);
        if(this.pending&&time>=this.endAt){const next=this.pending;this.pending=null;this.posture='standing';this.direct(next,.45);this.nextDanceChange=time+8;}
        const intensity=THREE.MathUtils.clamp(musicIntensity,0,1);
        const targetSpeed=musicSpeed!=null?THREE.MathUtils.clamp(musicSpeed,.8,1.0):THREE.MathUtils.lerp(.8,1.0,intensity);
        this.danceSpeed=THREE.MathUtils.clamp(THREE.MathUtils.lerp(this.danceSpeed,targetSpeed,1-Math.exp(-dt*4)),.8,1.0);
        const band=musicEnergy<=.45?0:musicEnergy>=.75?2:1;
        const due=time>=this.nextDanceChange||(band!==this.danceBand&&time-this.lastDanceChange>=2.5);
        if(!this.pending&&((due&&(isBeat||time>=this.nextDanceChange+1))||time>=this.endAt||this.current?.time>=this.danceEnd-.25)){
          this.nextDanceRoutine(musicEnergy);
        }
        if(this.current)this.current.setEffectiveTimeScale(this.pending?1:this.danceSpeed);
        this.mixer.update(dt);
        if(!this.pending&&entries.get(this.name)?.source!=='mmd')for(const name of ['spine','chest','upperChest','leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm']){
          const node=this.vrm.humanoid.getNormalizedBoneNode(name);if(!node)continue;
          this.danceOffsets.push([node,node.quaternion.clone()]);
          // Keep the authored footwork; let the upper body soften or punch the beat.
          node.quaternion.slerp(new THREE.Quaternion(),1-THREE.MathUtils.lerp(.78,1.08,intensity));
          if(name==='chest')node.rotateX(beatPulse*(.008+.035*intensity));
        }
      }else{
        if(this.taskActive){this.taskActive=false;this.direct('idle',.25);this.nextIdle=time+5;this.nextRest=time+150;}
        if(this.dancing)this.stopDance();
        if(time>=this.endAt){
          if(this.pending){const next=this.pending;this.pending=null;this.posture=entries.get(next)?.seated?'seated':'standing';this.direct(next);}
          else this.direct(this.policy.pick(this.posture==='seated'?SEATED_IDLES:IDLES,this.name));
        }
        const stable=!this.pending&&time>this.manualUntil;
        if(time>this.standAt&&this.posture==='seated'){this.play(this.policy.pick(IDLES));this.nextRest=time+150+Math.random()*60;this.standAt=Infinity;}
        else if(stable&&time>this.nextRest&&this.posture==='standing'&&idleMs>6000){this.play(upset?'sitSad':this.policy.pick(SEATED_IDLES));this.nextRest=time+110+Math.random()*60;}
        else if(stable&&time>this.nextIdle){
          if(upset){this.play(mood==='sad'?(this.posture==='seated'?'sitSad':'sad'):(this.posture==='seated'?'sitLook':this.policy.pick(['handsOnHips','hipRest','idle3'],this.name)));this.nextIdle=time+15+Math.random()*8;}
          else if(idleMs<6000){
            const calmIdles=['idle','idle2','idle3','handsBehind','hairTouch','handsOnHips','hipRest','sideLean'];
            this.play(this.posture==='seated'?this.policy.nextSeated(this.name):this.policy.pick(calmIdles,this.name));
            this.nextIdle=time+18+Math.random()*10;
          }else{
            this.play(this.posture==='seated'?this.policy.nextSeated(this.name):this.policy.nextStanding(this.name));
          }
        }
        if(stable&&time>this.nextReaction&&(mood!==this.lastMood||streakMs>=12000)){
          const reaction=this.policy.reaction({streakMs,keys,mood,isSeated:this.posture==='seated'});
          if(reaction){this.play(reaction);this.nextReaction=time+35+Math.random()*20;}
        }
        this.lastMood=mood;this.mixer.update(dt);
      }
    }
    const item=entries.get(this.name);
    return {pose:this.name,label:item?.label,clipTime:this.current?.time,clipDuration:this.current?.getClip().duration,energy:this.energy,source:'authored-vrma',posture:this.posture,seated:this.posture!=='standing',emotion:item?.emotion,peeking:!!item?.edge,edgeRequested:!!this.edgeRequest,dancing:this.dancing,danceSpeed:this.danceSpeed,dancesUsed:this.usedDances.size,dancesLoaded:[...this.actions.keys()].filter(id=>entries.get(id)?.dance).length};
  }
}
