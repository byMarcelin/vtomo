const nodeTest=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const THREE=require('three');
const {VRMHumanoid}=require('@pixiv/three-vrm');
const {HandReach,solveChain}=require('./load-renderer-module.cjs')('hand-reach.js');
// Private avatars are deliberately absent from the public repository.
const test=['Marcy.vrm','Marcy6.vrm'].every(file=>fs.existsSync(path.join(__dirname,'../..','models',file)))?nodeTest:nodeTest.skip;

// Use the actual installed avatars' bone proportions and VRM normalization.
// Meshes/textures are unnecessary for joint, contact and continuity checks.
function avatar(file='Marcy.vrm'){
  const bytes=fs.readFileSync(path.join(__dirname,'..','..','models',file));
  const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const nodes=json.nodes.map((node,index)=>{
    const object=new THREE.Object3D();object.name=`raw_${index}`;
    if(node.matrix){object.matrix.fromArray(node.matrix);object.matrix.decompose(object.position,object.quaternion,object.scale);}
    if(node.translation)object.position.fromArray(node.translation);
    if(node.rotation)object.quaternion.fromArray(node.rotation);
    if(node.scale)object.scale.fromArray(node.scale);return object;
  });
  json.nodes.forEach((node,index)=>node.children?.forEach(child=>nodes[index].add(nodes[child])));
  const scene=new THREE.Group(),actor=new THREE.Group();actor.add(scene);
  json.scenes[json.scene||0].nodes.forEach(index=>scene.add(nodes[index]));
  scene.updateMatrixWorld(true);
  const bones=json.extensions.VRMC_vrm.humanoid.humanBones;
  const humanoid=new VRMHumanoid(Object.fromEntries(Object.entries(bones).map(([name,{node}])=>[name,{node:nodes[node]}])));
  scene.add(humanoid.normalizedHumanBonesRoot);
  const rig={scene,actor,humanoid,meta:{metaVersion:'1'}};
  rig.bone=name=>humanoid.getNormalizedBoneNode(name);rig.reach=new HandReach(rig);return rig;
}
function motion(rig,file){
  const bytes=fs.readFileSync(path.join(__dirname,'..','..','assets','motions',file+'.vrma'));
  const size=bytes.readUInt32LE(12),json=JSON.parse(bytes.toString('utf8',20,20+size)),bin=bytes.subarray(28+size);
  const read=index=>{
    const accessor=json.accessors[index],view=json.bufferViews[accessor.bufferView],count={SCALAR:1,VEC3:3,VEC4:4}[accessor.type],offset=(view.byteOffset||0)+(accessor.byteOffset||0),values=[];
    assert.equal(accessor.componentType,5126);
    for(let i=0;i<accessor.count;i++)for(let j=0;j<count;j++)values.push(bin.readFloatLE(offset+i*(view.byteStride||count*4)+j*4));
    return values;
  };
  const names=new Map(Object.entries(json.extensions.VRMC_vrm_animation.humanoid.humanBones).map(([name,{node}])=>[node,name]));
  const tracks=json.animations[0].channels.filter(channel=>channel.target.path==='rotation'&&rig.bone(names.get(channel.target.node))).map(channel=>{
    const sampler=json.animations[0].samplers[channel.sampler];
    return new THREE.QuaternionKeyframeTrack(rig.bone(names.get(channel.target.node)).name+'.quaternion',read(sampler.input),read(sampler.output));
  });
  const mixer=new THREE.AnimationMixer(rig.scene);mixer.clipAction(new THREE.AnimationClip(file,-1,tracks)).play();return mixer;
}
const point=(rig,name)=>rig.bone(name).getWorldPosition(new THREE.Vector3());
function armBend(rig,side){
  const a=point(rig,side+'UpperArm'),b=point(rig,side+'LowerArm'),c=point(rig,side+'Hand');
  return b.clone().sub(a).angleTo(c.clone().sub(b));
}

test('both real avatars touch side, low and high controls with a neutral wrist and an outward elbow',()=>{
  for(const file of ['Marcy.vrm','Marcy6.vrm'])for(const side of ['left','right']){
    const rig=avatar(file),reach=rig.reach;rig.actor.rotation.y=Math.PI;
    for(const vertical of [-.33,-.14,.06,.25])for(const lateral of [.22,.34,.43]){
      reach.restore();
      const frame=reach.bodyFrame(side),shoulder=point(rig,side+'UpperArm');
      const target=shoulder.clone().addScaledVector(frame.outward,lateral).addScaledVector(frame.up,vertical);
      const range=reach.reachRange(side),distance=target.distanceTo(shoulder);
      if(distance<range.min*1.03||distance>range.max*.97)continue;
      assert.ok(reach.aim(target,1,side)<.001,`${file}, ${side}, ${lateral}/${vertical}`);
      assert.ok(rig.bone(side+'Hand').quaternion.angleTo(new THREE.Quaternion())<1e-6,'wrist stays neutral');
      const elbow=point(rig,side+'LowerArm'),middle=point(rig,'upperChest');
      assert.ok(elbow.sub(middle).dot(frame.outward)>.08,'elbow stays outside the torso');
      assert.ok(armBend(rig,side)>THREE.MathUtils.degToRad(15));
      assert.ok(armBend(rig,side)<THREE.MathUtils.degToRad(140));
    }
  }
});

test('elbow and wrist orientation follow the body through a complete turn',()=>{
  for(const side of ['left','right']){
    const rig=avatar(),reach=rig.reach;let originalUpper,originalLower;
    for(let step=0;step<=40;step++){
      reach.restore();rig.actor.rotation.y=step*Math.PI/20;
      const frame=reach.bodyFrame(side),target=point(rig,side+'UpperArm').addScaledVector(frame.outward,.34).addScaledVector(frame.up,-.20).addScaledVector(frame.forward,.06);
      assert.ok(reach.aim(target,1,side)<.001);
      const upper=rig.bone(side+'UpperArm').quaternion,lower=rig.bone(side+'LowerArm').quaternion;
      if(!originalUpper){originalUpper=upper.clone();originalLower=lower.clone();}
      assert.ok(upper.angleTo(originalUpper)<1e-6,'shoulder pose is body-relative');
      assert.ok(lower.angleTo(originalLower)<1e-6,'elbow pose is body-relative');
    }
  }
});

test('the whole pointed chain blends from the authored jump without a wrist snap or a second elbow solve',()=>{
  const rig=avatar(),reach=rig.reach,mixer=motion(rig,'quaternius-ninja-air');mixer.setTime(.20);
  const side='right',names=['UpperArm','LowerArm','Hand','IndexProximal','IndexIntermediate','IndexDistal'];
  const nodes=names.map(name=>rig.bone(side+name)),start=nodes.map(node=>node.quaternion.clone());
  const frame=reach.bodyFrame(side),target=point(rig,side+'UpperArm').addScaledVector(frame.outward,.32).addScaledVector(frame.up,-.22);
  reach.aim(target,1,side);const full=nodes.map(node=>node.quaternion.clone());reach.restore();
  for(const weight of [0,.1,.25,.5,.75,.9,1]){
    reach.restore();reach.aim(target,weight,side);
    nodes.forEach((node,index)=>assert.ok(node.quaternion.angleTo(start[index].clone().slerp(full[index],weight))<1e-6,`${names[index]}, ${weight}`));
  }
});

test('real authored flight and crouch poses can reach repeatedly without accumulating rotation',()=>{
  for(const file of ['quaternius-ninja-air','quaternius-crouch','overte-idle']){
    const rig=avatar(),reach=rig.reach,mixer=motion(rig,file);let previous;
    for(let frameIndex=0;frameIndex<180;frameIndex++){
      reach.restore();mixer.setTime(.2);
      const frame=reach.bodyFrame('left'),target=point(rig,'leftUpperArm').addScaledVector(frame.outward,.35).addScaledVector(frame.up,-.2);
      assert.ok(reach.aim(target,.75,'left')>=0);
      const pose=reach.saved.map(([node])=>node.quaternion.clone());
      if(previous)pose.forEach((rotation,index)=>assert.ok(rotation.angleTo(previous[index])<1e-6));previous=pose;
    }
    reach.restore();const after=Object.fromEntries(Object.entries(rig.humanoid.normalizedHumanBones).map(([name,{node}])=>[name,node.quaternion.clone()]));
    mixer.setTime(.2);
    for(const [name,rotation] of Object.entries(after))assert.ok(rotation.angleTo(rig.bone(name).quaternion)<1e-6,name+' restored');
  }
});

test('targets around the old world-Z singularity stay continuous instead of flipping the elbow',()=>{
  const rig=avatar(),reach=rig.reach;let previous;
  for(let step=0;step<=80;step++){
    reach.restore();const t=(step-40)/100;
    const target=point(rig,'rightUpperArm').add(new THREE.Vector3(t*.14,t*.08,.44));
    assert.ok(reach.aim(target,1,'right')<.001);
    const elbow=point(rig,'rightLowerArm');
    if(previous)assert.ok(elbow.distanceTo(previous)<.005,'small target motion cannot flip an elbow');previous=elbow;
  }
});

test('unreachable and shoulder-coincident targets keep finite, unlocked elbow joints',()=>{
  const rig=avatar(),reach=rig.reach;
  for(const distance of [0,.000001,.02,.15,1,10]){
    reach.restore();const target=point(rig,'leftUpperArm').add(new THREE.Vector3(distance,0,0));
    assert.ok(Number.isFinite(reach.aim(target,1,'left')));
    for(const name of ['leftUpperArm','leftLowerArm','leftHand'])assert.ok(rig.bone(name).quaternion.toArray().every(Number.isFinite));
    const bend=armBend(rig,'left');assert.ok(bend>.25&&bend<2.5,`bend ${bend} at distance ${distance}`);
  }
});

test('a zero-length or zero-weight chain cannot corrupt the authored pose',()=>{
  const upper=new THREE.Object3D(),lower=new THREE.Object3D(),hand=new THREE.Object3D();upper.add(lower);lower.add(hand);
  const target=new THREE.Vector3(.5,1,0),original=upper.quaternion.clone();
  assert.ok(Number.isFinite(solveChain(upper,lower,hand,target)));
  lower.position.x=.3;hand.position.x=.3;lower.rotation.y=.4;
  const lowerOriginal=lower.quaternion.clone();solveChain(upper,lower,hand,target,0);
  assert.ok(upper.quaternion.angleTo(original)<1e-6);assert.ok(lower.quaternion.angleTo(lowerOriginal)<1e-6);
});

test('one curved support palm stays anchored while the other index touches a different control',()=>{
  for(const side of ['left','right']){
    const rig=avatar(),reach=rig.reach,freeSide=side==='left'?'right':'left';
    const frame=reach.bodyFrame(side),anchor=point(rig,side+'UpperArm').addScaledVector(frame.outward,.28).addScaledVector(frame.up,.20);
    const freeFrame=reach.bodyFrame(freeSide),target=point(rig,freeSide+'UpperArm').addScaledVector(freeFrame.outward,.30).addScaledVector(freeFrame.up,-.24);
    assert.ok(reach.hold(anchor,1,side)<.001);const held=reach.holdPoint.clone();
    assert.ok(reach.aim(target,1,freeSide)<.001);
    assert.ok(reach.holdPoint.distanceTo(held)<1e-6);
    assert.ok(rig.bone(side+'IndexIntermediate').quaternion.angleTo(new THREE.Quaternion())>.4,'support fingers grasp');
    assert.ok(rig.bone(freeSide+'IndexIntermediate').quaternion.angleTo(new THREE.Quaternion())<1e-6,'only free index points');
    assert.ok(rig.bone(side+'Hand').quaternion.angleTo(new THREE.Quaternion())<1e-6);
    assert.ok(point(rig,side+'Hand').distanceTo(point(rig,freeSide+'Hand'))>.2,'hands use separate positions');
    reach.restore();assert.ok(rig.bone(side+'IndexIntermediate').quaternion.angleTo(new THREE.Quaternion())<1e-6,'grasp is an overlay');
  }
});

test('a support palm stays at the same pixel through a small pendulum sway',()=>{
  const rig=avatar(),reach=rig.reach,side='right',frame=reach.bodyFrame(side);
  const anchor=point(rig,side+'UpperArm').addScaledVector(frame.outward,.30).addScaledVector(frame.up,.20);
  for(let step=0;step<240;step++){
    reach.restore();rig.actor.position.x=Math.sin(step/30)*.025;rig.actor.rotation.z=Math.sin(step/30)*.025;
    assert.ok(reach.hold(anchor,1,side)<.001);assert.ok(reach.holdPoint.distanceTo(anchor)<.001);
  }
});

test('the first fingertip touch becomes a palm grasp with no contact jump',()=>{
  const rig=avatar(),reach=rig.reach,side='left',frame=reach.bodyFrame(side);
  const target=point(rig,side+'UpperArm').addScaledVector(frame.outward,.30).addScaledVector(frame.up,.18);
  reach.aim(target,1,side);const pointedUpper=rig.bone(side+'UpperArm').quaternion.clone(),pointedLower=rig.bone(side+'LowerArm').quaternion.clone();
  reach.restore();reach.hold(target,1,side,0);
  assert.ok(pointedUpper.angleTo(rig.bone(side+'UpperArm').quaternion)<1e-6);
  assert.ok(pointedLower.angleTo(rig.bone(side+'LowerArm').quaternion)<1e-6);
  let previous;
  for(let step=0;step<=100;step++){
    reach.restore();assert.ok(reach.hold(target,1,side,step/100)<.001);
    const elbow=point(rig,side+'LowerArm');if(previous)assert.ok(elbow.distanceTo(previous)<.004);previous=elbow;
  }
  const pointer=reach.reachRange(side,0),palm=reach.reachRange(side,1);
  assert.ok(palm.max<pointer.max-.03,'body planning accounts for shorter palm reach');
});

test('small jump effort softens the authored limbs against idle and never accumulates',()=>{
  const {MotionController}=require('./load-renderer-module.cjs')('motions.js');
  const scene=new THREE.Group(),upper=new THREE.Object3D();upper.name='upper';scene.add(upper);
  const vrm={scene,humanoid:{getNormalizedBoneNode:name=>name==='rightUpperArm'?upper:null}};
  const controller=new MotionController(vrm),axis=new THREE.Vector3(0,0,1),idle=new THREE.Quaternion().setFromAxisAngle(axis,1.1),jump=new THREE.Quaternion().setFromAxisAngle(axis,-.3);
  const clip=(name,rotation)=>new THREE.AnimationClip(name,1,[new THREE.QuaternionKeyframeTrack('upper.quaternion',[0,1],[...rotation.toArray(),...rotation.toArray()])]);
  controller.actions.set('idle',controller.mixer.clipAction(clip('idle',idle)));controller.actions.set('taskAir',controller.mixer.clipAction(clip('taskAir',jump)));
  controller.update(.25,0,{taskMotion:'taskAir',taskEffort:1});assert.ok(upper.quaternion.angleTo(jump)<1e-6);
  let previous;
  for(let frame=0;frame<240;frame++){
    controller.update(1/60,frame/60,{taskMotion:'taskAir',taskEffort:.05});
    assert.ok(upper.quaternion.angleTo(idle)<upper.quaternion.angleTo(jump),'small hop stays close to comfortable idle');
    if(previous)assert.ok(upper.quaternion.angleTo(previous)<1e-6);previous=upper.quaternion.clone();
  }
  controller.update(1/60,5,{taskMotion:'taskAir',taskEffort:1});assert.ok(upper.quaternion.angleTo(jump)<1e-6,'full jump returns to authored pose');
  controller.relaxTaskArm('right');assert.ok(upper.quaternion.angleTo(idle)<1e-6,'free arm can relax independently');
  controller.update(1/60,5.1,{taskMotion:'taskAir',taskEffort:1});assert.ok(upper.quaternion.angleTo(jump)<1e-6,'relaxation restores before next animation');
});

test('a physical launch samples its authored push once at the matching phase progress',()=>{
  const {MotionController}=require('./load-renderer-module.cjs')('motions.js');
  const scene=new THREE.Group(),hips=new THREE.Object3D();hips.name='hips';scene.add(hips);
  const controller=new MotionController({scene,humanoid:{getNormalizedBoneNode:()=>null}});
  const start=new THREE.Quaternion(),end=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),.8);
  controller.actions.set('taskLaunch',controller.mixer.clipAction(new THREE.AnimationClip('taskLaunch',1,[new THREE.QuaternionKeyframeTrack('hips.quaternion',[0,1],[...start.toArray(),...end.toArray()])])));
  for(const progress of [0,.1,.25,.6,.95,.99]){
    controller.update(.25,progress,{taskMotion:'taskLaunch',taskPhaseProgress:progress,taskPhaseDuration:.2});
    assert.ok(Math.abs(controller.current.time-progress)<1e-6,'render delay cannot advance or wrap the push');
    if(progress>.25)assert.ok(hips.quaternion.clone().normalize().angleTo(start.clone().slerp(end,progress))<1e-6);
  }
});
