const test=require('node:test');const assert=require('node:assert/strict');const THREE=require('three');const fs=require('node:fs');const path=require('node:path');
const load=require('./load-renderer-module.cjs');const {HeadGaze}=load('head-gaze.js');const {MotionController}=load('motions.js');
const catalog=require('../../app/shared/motion-catalog.json');

function rig(){const scene=new THREE.Group(),neck=new THREE.Object3D(),head=new THREE.Object3D();neck.name='neck';head.name='head';scene.add(neck);neck.add(head);return {scene,neck,head,humanoid:{getNormalizedBoneNode:name=>({neck,head}[name])}};}

test('a constant animation and sustained gaze cannot accumulate neck rotation',()=>{
  const vrm=rig(),gaze=new HeadGaze(vrm),mixer=new THREE.AnimationMixer(vrm.scene);
  const still=new THREE.QuaternionKeyframeTrack('head.quaternion',[0,1],[0,0,0,1,0,0,0,1]);
  mixer.clipAction(new THREE.AnimationClip('constant',1,[still])).play();let first;
  for(let i=0;i<120*60;i++){
    gaze.restore();mixer.update(1/60);const angles=gaze.apply({x:1,y:.8,tilt:.17});
    if(!first)first=vrm.head.quaternion.clone();
    assert.ok(vrm.head.quaternion.angleTo(first)<1e-6);
    assert.ok(Math.abs(angles.head.roll)<=.20);assert.ok(Math.abs(angles.neck.yaw)<=.16);
  }
});

test('an extreme authored pose is constrained before adding gaze',()=>{
  const vrm=rig();vrm.head.rotation.set(1.2,1.4,2);vrm.neck.rotation.set(.8,.6,1);const gaze=new HeadGaze(vrm);
  const angles=gaze.apply({x:1,y:-1,tilt:.2});
  assert.ok(Math.abs(angles.head.pitch)<=.42);assert.ok(Math.abs(angles.head.yaw)<=.55);assert.ok(Math.abs(angles.head.roll)<=.20);
  assert.ok(Math.abs(angles.neck.pitch)<=.16);assert.ok(Math.abs(angles.neck.roll)<=.10);
});

function duration(item){
  const filename=(item.source==='tk256'?'':item.source+'-')+item.file+'.vrma';
  // Scheduling tests use synthetic clips; private optional packs need no binary fixture.
  if(['mate','mmd'].includes(item.source)&&!fs.existsSync(path.join(__dirname,'../..','assets','motions',filename)))return 6;
  const bytes=fs.readFileSync(path.join(__dirname,'..','..','assets','motions',filename)),size=bytes.readUInt32LE(12),json=JSON.parse(bytes.toString('utf8',20,20+size));const bin=20+size+8;
  return Math.max(...json.animations[0].samplers.map(s=>{const a=json.accessors[s.input],view=json.bufferViews[a.bufferView];return bytes.readFloatLE(bin+(view.byteOffset||0)+(a.byteOffset||0)+(a.count-1)*(view.byteStride||4));}));
}
function scheduler(){
  const controller=new MotionController(rig());for(const item of catalog)controller.actions.set(item.id,controller.mixer.clipAction(new THREE.AnimationClip(item.id,duration(item),[])));controller.direct('idle',0);return controller;
}

test('seated breaks finish within seconds even when animation frames advance slowly',()=>{
  const controller=scheduler();controller.play('sit');let lastSeated=0;
  for(let second=1;second<=40;second++){const state=controller.update(.06,second,{idleMs:0});if(state.seated)lastSeated=second;assert.ok(!state.pose.startsWith('clap'));}
  assert.ok(lastSeated<=16,`seated until ${lastSeated}s`);assert.equal(controller.posture,'standing');
});

test('over twenty minutes automatic behavior stays mostly standing without applause',()=>{
  const controller=scheduler();let seated=0;const seen=new Set();
  for(let second=0;second<1200;second++){const state=controller.update(.06,second,{idleMs:30000});if(state.seated)seated++;seen.add(state.pose);assert.ok(!state.pose.startsWith('clap'));}
  assert.ok(seated>0);assert.ok(seated/1200<.15,`${seated}s seated`);assert.ok(seen.size>=10);
});
test('automatic standing changes happen in seconds rather than minute-long waits',()=>{
  const controller=scheduler();controller.nextRest=Infinity;let lastChange=0,previous=controller.name,changes=0;
  for(let second=0;second<120;second++){
    const state=controller.update(.25,second,{idleMs:30000});
    if(state.pose!==previous){assert.ok(second-lastChange<=11,`${second-lastChange}s between poses`);lastChange=second;previous=state.pose;changes++;}
  }
  assert.ok(changes>=12,`${changes} changes in two minutes`);
});

test('an upset mood stops an existing dance even if music keeps requesting one',()=>{
  for(const mood of ['angry','sad']){
    const controller=scheduler(),dance=catalog.find(item=>item.dance).id;
    controller.startDance(dance);assert.equal(controller.dancing,true);
    for(let second=1;second<=30;second++){
      const state=controller.update(.1,second,{mood,dancing:true,idleMs:100,streakMs:30000,keys:160});
      assert.equal(state.dancing,false);assert.ok(!catalog.find(m=>m.id===state.pose)?.dance);assert.ok(!['sitCheer','jump','raise2','blush'].includes(state.pose));
    }
  }
});
