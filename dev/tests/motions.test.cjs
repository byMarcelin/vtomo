const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {catalog,MotionPolicy,applause}=require('../../app/shared/motion-policy.cjs');
test('core motion files are valid and catalog IDs are unique; optional packs can be absent',()=>{
  assert.ok(catalog.filter(x=>!x.internal).length>=30);assert.equal(new Set(catalog.map(x=>x.id)).size,catalog.length);
  for(const entry of catalog){const name=(entry.source==='tk256'?'':entry.source+'-')+entry.file+'.vrma',file=path.join(__dirname,'..','..','assets','motions',name);if(['mate','mmd'].includes(entry.source)&&!fs.existsSync(file))continue;const data=fs.readFileSync(file);assert.equal(data.toString('ascii',0,4),'glTF');}
});
test('automatic motion selection never applauds and avoids consecutive repeats',()=>{
  let seed=31;const policy=new MotionPolicy(()=>((seed=(seed*16807)%2147483647)-1)/2147483646);let previous='idle';const seen=new Set();
  for(let i=0;i<300;i++){const next=i%3===0?policy.nextSeated(previous):policy.nextStanding(previous);assert.ok(!applause.has(next));assert.notEqual(next,previous);seen.add(next);previous=next;}
  assert.ok(seen.size>=30);
});
test('a short burst does not trigger a big body reaction; sustained typing stays subtle',()=>{
  const policy=new MotionPolicy(()=>0);assert.equal(policy.reaction({streakMs:2000,keys:15}),null);
  const reaction=policy.reaction({streakMs:20000,keys:100});assert.ok(reaction);assert.ok(!applause.has(reaction));
});
test('automatic standing repeatedly includes the new relaxed poses',()=>{
  let seed=19;const policy=new MotionPolicy(()=>((seed=(seed*16807)%2147483647)-1)/2147483646);const seen=new Set();let previous='idle';
  for(let i=0;i<80;i++){const next=policy.nextStanding(previous);seen.add(next);previous=next;}
  for(const id of ['handsBehind','hairTouch','handsOnHips','hipRest','sideLean','edgeLean'])assert.ok(seen.has(id),id);
});
test('dance library has a rich variety and adapts to music energy without repeats',()=>{
  const {dances}=require('../../app/shared/motion-policy.cjs');
  assert.ok(dances.length>=100,'expected at least 100 dance variations');
  let seed=42;const policy=new MotionPolicy(()=>((seed=(seed*16807)%2147483647)-1)/2147483646);
  let previous='dance1';const seen=new Set();
  for(let i=0;i<50;i++){
    const energy=i%2===0?0.9:0.3;
    const next=policy.nextDance(previous,energy);
    assert.notEqual(next,previous);
    assert.ok(dances.includes(next));
    seen.add(next);
    previous=next;
  }
  assert.ok(seen.size>=8,'cycles across diverse dance motions');
});
test('motion controller activates dance mode, scales speed to music intensity, and stops when music ends',()=>{
  const load=require('./load-renderer-module.cjs');
  const {MotionController}=load('motions.js');
  const THREE=require('three');
  const scene=new THREE.Group(),neck=new THREE.Object3D(),head=new THREE.Object3D();
  neck.name='neck';head.name='head';scene.add(neck);neck.add(head);
  const rig={scene,neck,head,humanoid:{getNormalizedBoneNode:name=>({neck,head}[name])}};
  const controller=new MotionController(rig);
  for(const entry of catalog){
    controller.actions.set(entry.id,controller.mixer.clipAction(new THREE.AnimationClip(entry.id,10,[])));
  }
  controller.direct('idle',0);
  assert.equal(controller.dancing,false);
  // Music starts with moderate intensity
  let state=controller.update(0.1,1.0,{dancing:true,musicEnergy:0.5,musicIntensity:0.3});
  assert.equal(state.dancing,true);
  assert.ok(state.pose.startsWith('dance')||state.pose.startsWith('mmd'));
  assert.equal(state.dancesLoaded,require('../../app/shared/motion-policy.cjs').dances.length);assert.equal(state.dancesUsed,1);
  const moderateSpeed=state.danceSpeed;
  // Music gets much harder / bigger (intensity 1.0) -> dances faster / harder!
  for(let t=1.1;t<=2.5;t+=0.1){
    state=controller.update(0.1,t,{dancing:true,musicEnergy:0.9,musicIntensity:1.0});
  }
  assert.ok(state.danceSpeed>moderateSpeed,'dances harder and faster when music intensity is high');
  assert.ok(state.danceSpeed<=1.0 && state.danceSpeed>=0.95,'strong music caps at 1.0x');
  for(let t=2.6;t<=4.5;t+=.1)state=controller.update(.1,t,{dancing:true,musicEnergy:.1,musicIntensity:.1});
  assert.ok(state.danceSpeed<=.85,'calm music eases toward 0.8x');
  // Music completes -> stops dancing
  state=controller.update(0.1,5.0,{dancing:false,musicEnergy:0,musicIntensity:0});
  assert.equal(state.dancing,false);
  assert.equal(state.pose,'idle');
});

test('dance shuffle exhausts an energy pool before repeating a variation',()=>{
  const {dances,entries}=require('../../app/shared/motion-policy.cjs');
  for(const energy of [.2,.6,.95]){
    const pool=dances.filter(id=>energy>=.75?entries.get(id).energy>=.7:energy<=.45?entries.get(id).energy<=.65:true);
    const policy=new MotionPolicy(()=>.37),seen=new Set();let current='idle';
    for(let i=0;i<pool.length;i++){current=policy.nextDance(current,energy);assert.ok(!seen.has(current),current);seen.add(current);}
    assert.equal(seen.size,pool.length);
  }
});

test('dance variants change the pose, mirror sides, and preserve the source clip',()=>{
  const THREE=require('three');const {createDanceVariant}=require('./load-renderer-module.cjs')('dance-variants.js');
  const left=new THREE.Object3D(),right=new THREE.Object3D();left.name='leftArm';right.name='rightArm';
  const vrm={humanoid:{getNormalizedBoneNode:name=>({leftUpperArm:left,rightUpperArm:right}[name])}};
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(.3,.5,.2));
  const source=new THREE.AnimationClip('source',1,[new THREE.QuaternionKeyframeTrack('leftArm.quaternion',[0,1],[...q.toArray(),...q.toArray()])]);
  const original=Array.from(source.tracks[0].values);
  const soft=createDanceVariant(source,vrm,{upper:.68,lower:1,mirror:false});
  const mirrored=createDanceVariant(source,vrm,{upper:1,lower:1,mirror:true});
  assert.notDeepEqual(Array.from(soft.tracks[0].values),original);
  assert.equal(mirrored.tracks[0].name,'rightArm.quaternion');
  assert.ok(Math.abs(mirrored.tracks[0].values[1]+original[1])<1e-6);
  assert.deepEqual(Array.from(source.tracks[0].values),original);
});
test('Miku dances retain their original choreography without generated pose variants',()=>{
  const miku=catalog.filter(x=>x.source==='mmd');assert.equal(miku.length,24);assert.ok(miku.every(x=>!x.variation));
});
test('dance health skips long frozen sections and rejects motionless clips',()=>{
  const THREE=require('three'),{activeDanceRanges}=require('./load-renderer-module.cjs')('motion-health.js');
  const times=[],values=[];
  for(let t=0;t<=16;t+=.25){times.push(t);const angle=t<2||t>6&&t<10||t>14?0:Math.sin(t*3)*.7;values.push(...new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),angle).toArray());}
  const clip=new THREE.AnimationClip('dance',16,[new THREE.QuaternionKeyframeTrack('arm.quaternion',times,values)]);
  const ranges=activeDanceRanges(clip);assert.equal(ranges.length,2);assert.ok(ranges[0].start>1);assert.ok(ranges[0].end<8);assert.ok(ranges[1].start>8);
  const still=new THREE.AnimationClip('still',16,[new THREE.QuaternionKeyframeTrack('arm.quaternion',[0,16],[0,0,0,1,0,0,0,1])]);assert.deepEqual(activeDanceRanges(still),[]);
});

test('playback energy changes speed, repeated telemetry cannot manufacture beats, and silence stops dancing',t=>{
  const {MusicMode}=require('./load-renderer-module.cjs')('music-mode.js');
  let now=100;t.mock.method(performance,'now',()=>now);
  const music=new MusicMode();let state;
  for(let i=0;i<120;i++){now+=1000/60;state=music.update({playing:true,peak:.1},1/60);}
  const calm=state.danceSpeed;assert.ok(calm<.85);
  for(let i=0;i<180;i++){now+=1000/60;state=music.update({playing:true,peak:.9},1/60);}
  assert.ok(state.danceSpeed<=1.0 && state.danceSpeed>=0.95);assert.ok(state.vibrationLevel>.9);
  const sample={playing:true,peak:.9,beat:true};now+=500;assert.equal(music.update(sample).isBeat,true);
  now+=500;assert.equal(music.update(sample).isBeat,false);
  // Steady loud sound must not become a fabricated regular beat.
  now+=500;assert.equal(music.update({playing:true,peak:.9}).isBeat,false);
  for(let i=0;i<15;i++){now+=100;state=music.update({playing:false,peak:0},.1);}
  assert.equal(state.active,false);assert.equal(state.bpm,0);assert.equal(state.beatPulse,0);
});

test('dance mode completes standing up before starting a seated pending dance',()=>{
  const {MotionController}=require('./load-renderer-module.cjs')('motions.js');const THREE=require('three');
  const controller=new MotionController({scene:new THREE.Group(),humanoid:{getNormalizedBoneNode:()=>null}});
  for(const entry of catalog)controller.actions.set(entry.id,controller.mixer.clipAction(new THREE.AnimationClip(entry.id,1,[])));
  controller.posture='seated';controller.direct('sit',0);
  controller.update(.1,1,{dancing:true,musicEnergy:.2});
  assert.equal(controller.posture,'standing-up');
  const state=controller.update(.1,2,{dancing:true,musicEnergy:.2});
  assert.equal(controller.pending,null);assert.equal(state.posture,'standing');assert.ok(state.pose.startsWith('dance')||state.pose.startsWith('mmd'));
});
test('landing plays once and the authored final frame does not wrap back into the air',()=>{
  const {MotionController}=require('./load-renderer-module.cjs')('motions.js'),THREE=require('three');
  const controller=new MotionController({scene:new THREE.Group(),humanoid:{getNormalizedBoneNode:()=>null}});
  for(const name of ['idle','taskLand'])controller.actions.set(name,controller.mixer.clipAction(new THREE.AnimationClip(name,1,[])));
  let finished=0;controller.mixer.addEventListener('finished',()=>finished++);
  for(let i=0;i<80;i++)controller.update(.016,i*.016,{taskMotion:'taskLand'});
  assert.equal(finished,1);assert.equal(controller.current.time,1);
  const bytes=fs.readFileSync(path.join(__dirname,'../../assets/motions/quaternius-ninja-land.vrma')),length=bytes.readUInt32LE(12),gltf=JSON.parse(bytes.toString('utf8',20,20+length)),bin=bytes.subarray(28+length);
  let delta=0;
  for(const channel of gltf.animations[0].channels){const a=gltf.accessors[gltf.animations[0].samplers[channel.sampler].output],view=gltf.bufferViews[a.bufferView],stride=a.type==='VEC4'?4:3,start=(view.byteOffset||0)+(a.byteOffset||0);for(let k=0;k<stride;k++)delta+=Math.abs(bin.readFloatLE(start+k*4)-bin.readFloatLE(start+((a.count-1)*stride+k)*4));}
  assert.ok(delta>1);
});
