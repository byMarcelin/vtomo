const test=require('node:test'),assert=require('node:assert/strict');
const {DesktopWalker}=require('../../app/shared/desktop-walker.cjs');
function walker(){return new DesktopWalker({width:1920,height:1080,floor:1032,avatarHeight:520});}
function run(w,dt=1/60){const states=[],contacts=[];for(let i=0;i<2400;i++){const s=w.update(dt);states.push(s);if(s.contact)contacts.push(s.contact);if(s.phase==='idle')break;}return {states,contacts};}
test('standing targets leave room for the actual arm instead of folding into the shoulder',()=>{
  const w=new DesktopWalker({width:1920,height:1080,floor:1032,avatarHeight:520,shoulderHeight:410,shoulderOffset:45,armMin:82,armMax:185});
  for(const above of [300,380,410,480,550,580]){
    const target={x:600,y:1032-above},plan=w.plan(target);assert.equal(plan.kind,'reach');
    const horizontal=Math.abs(plan.x-target.x)-w.shoulderOffset,distance=Math.hypot(horizontal,above-w.shoulderHeight);
    assert.ok(distance>w.armMin*1.15,`The elbow needs space at height ${above}`);assert.ok(distance<=w.armMax*.97);
  }
});
test('walking, a proportional jump and one wall kick precede exactly one click',()=>{
  for(const [y,kind] of [[1050,'bend'],[720,'reach'],[330,'hop'],[140,'wall-jump']]){
    const w=walker();assert.equal(w.start({id:kind,target:{x:1350,y}}),true);
    const {states,contacts}=run(w);
    assert.equal(contacts.length,1);assert.deepEqual(contacts[0],{id:kind,target:{x:1350,y}});
    assert.equal(states.find(s=>s.contact).kind,kind);
    assert.ok(states.findIndex(s=>s.phase==='walk')<states.findIndex(s=>s.contact));
    assert.ok(states.every(s=>s.y<=1032&&Number.isFinite(s.x)&&Number.isFinite(s.y)));assert.equal(w.y,1032);assert.equal(w.phase,'idle');
    if(kind==='hop'){assert.ok(states.some(s=>s.phase==='hop'));assert.ok(!states.some(s=>s.phase.startsWith('wall-')));}
    if(kind==='wall-jump'){for(const phase of ['wall-plant','wall-kick','contact','fall','recover'])assert.ok(states.some(s=>s.phase===phase),phase);assert.ok(!states.some(s=>s.phase==='wall-rise'));}
    if(kind==='hop'||kind==='wall-jump'){assert.ok(!states.some(s=>s.phase==='holding'));assert.equal(states.find(s=>s.contact).motion,'taskTouch');}
    assert.ok(!states.some(s=>s.ladder));
  }
});
test('cancelling a walk, wall jump, hold transfer or medium jump always lands without a click',()=>{
  for(const phase of ['walk','wall-plant','wall-kick','hop']){
    const w=walker();w.start({id:'cancel',target:{x:600,y:phase==='hop'?330:100}});
    for(let i=0;i<1200&&w.phase!==phase;i++)w.update(1/60);
    assert.equal(w.phase,phase);w.cancel();const result=run(w);
    assert.equal(result.contacts.length,0);assert.equal(w.y,1032);assert.equal(w.phase,'idle');
  }
});
test('high targets use the closer wall and one push toward the target',()=>{
  for(const [x,targetX,wall] of [[1700,500,'left'],[130,1400,'right']]){
    const w=walker();w.x=x;w.start({id:wall,target:{x:targetX,y:50}});assert.equal(w.wall,wall);
    const {states}=run(w),plant=states.find(s=>s.phase==='wall-plant');assert.ok(plant);
    assert.ok(wall==='left'?plant.x<120:plant.x>1800);
    const click=states.find(s=>s.contact);assert.ok(Math.abs(click.x-targetX)<100);
  }
});
test('a grip survives thinking and typing, transfers to a nearby control, and drops on release',()=>{
  const w=walker();w.start({id:'hold',target:{x:1000,y:140},holdAfterContact:true});
  for(let i=0;i<2400&&w.phase!=='holding';i++)w.update(1/60);
  assert.equal(w.phase,'holding');const held={x:w.x,y:w.y},anchor={...w.anchor};w.typing=true;
  for(let i=0;i<7200;i++){const s=w.update(1/60);assert.equal(s.phase,'holding');assert.ok(s.grip);assert.ok(Math.abs(s.x-held.x)<w.avatarHeight*.03);assert.ok(Math.abs(s.y-held.y)<w.avatarHeight*.001);assert.deepEqual(w.anchor,anchor);assert.equal(s.contact,null);}
  assert.equal(w.retarget({id:'next',target:{x:1000,y:280},holdAfterContact:true}),true);assert.equal(w.phase,'reach');
  for(let i=0;i<2400&&w.phase!=='holding';i++)w.update(1/60);
  assert.equal(w.phase,'holding');assert.deepEqual(w.anchor,anchor);assert.equal(w.typing,false);
  assert.equal(w.retarget({id:'far',target:{x:1600,y:140}}),false);
  w.release();const result=run(w);assert.equal(w.y,1032);assert.equal(result.contacts.length,0);
});
test('dropping in empty air falls onto the floor and slow frames still deliver exactly one contact',()=>{
  const w=walker();w.drop(800,300);const dropped=run(w,.25);assert.equal(w.y,1032);assert.equal(dropped.contacts.length,0);
  w.start({id:'slow',target:{x:1800,y:80}});const result=run(w,.5);assert.equal(result.contacts.length,1);assert.equal(result.states.find(s=>s.contact).phase,'contact');assert.equal(w.y,1032);
});
test('a nearby control uses the free hand while keeping the original grip',()=>{
  const w=walker();w.start({id:'top',target:{x:1500,y:80},holdAfterContact:true});
  for(let i=0;i<2400&&w.phase!=='holding';i++)w.update(1/60);
  const anchor={...w.anchor};assert.equal(w.retarget({id:'below',target:{x:1500,y:200},holdAfterContact:true}),true);
  const phases=[],contacts=[];
  for(let i=0;i<2400&&w.phase!=='holding';i++){const s=w.update(1/60);phases.push(s.phase);if(s.contact)contacts.push(s.contact);}
  assert.equal(w.phase,'holding');assert.equal(contacts.length,1);assert.deepEqual(w.anchor,anchor);assert.equal(w.retarget({id:'too-far',target:{x:1500,y:500},holdAfterContact:true}),false);assert.ok(!phases.some(p=>['walk','wall-rise','wall-kick','fall','recover'].includes(p)));
  w.release();run(w);assert.equal(w.phase,'idle');assert.equal(w.y,w.floor);
});
test('out-of-display and non-finite targets cannot start a click',()=>{
  const w=walker();for(const target of [{x:NaN,y:20},{x:1,y:Infinity},{x:-1,y:20},{x:1920,y:20},{x:20,y:1080}])assert.equal(w.start({id:'bad',target}),false);
  assert.equal(w.phase,'idle');
});

test('nearby controls stay grounded and jump effort grows with the needed height',()=>{
  for(const h of [320,520,780]){
    const w=new DesktopWalker({width:2200,height:1800,floor:1700,avatarHeight:h});
    w.start({id:'near',target:{x:1100,y:1700-h*1.02}});const near=run(w);
    assert.equal(w.kind,'reach');assert.ok(near.states.every(s=>s.y===1700));
    const jumps=[];
    for(const above of [1.12,1.28,1.45]){
      w.start({id:String(above),target:{x:1100,y:1700-h*above}});const result=run(w);
      assert.equal(w.kind,'hop');assert.ok(result.states.filter(s=>s.phase==='hop'&&s.flightProgress<.8).every(s=>s.motion==='taskAir'&&s.reachProgress===0&&!s.grip));
      jumps.push({effort:result.states[0].effort,apex:Math.min(...result.states.map(s=>s.y))});
    }
    assert.ok(jumps[0].effort<jumps[1].effort&&jumps[1].effort<jumps[2].effort);
    assert.ok(jumps[0].apex>jumps[1].apex&&jumps[1].apex>jumps[2].apex);
  }
});

test('one wide wall kick keeps its ballistic endpoint continuous without a second launch',()=>{
  const w=new DesktopWalker({width:3440,height:1440,floor:1392,avatarHeight:520});
  w.start({id:'wide',target:{x:3200,y:80}});const result=run(w),flight=result.states.filter(s=>s.phase==='wall-kick');
  assert.ok(flight.length>0);assert.ok(!result.states.some(s=>s.phase==='wall-rise'));
  for(let i=1;i<result.states.length;i++)assert.ok(Math.hypot(result.states[i].x-result.states[i-1].x,result.states[i].y-result.states[i-1].y)<30);
  assert.equal(result.contacts.length,1);assert.ok(Math.abs(result.states.find(s=>s.contact).x-w.goal.x)<1e-6);
});
test('an edge peek walks to the far left before the authored staring pose and never clicks',()=>{
  const THREE=require('three'),{MotionController}=require('./load-renderer-module.cjs')('motions.js');
  const poses=new MotionController({scene:new THREE.Group(),humanoid:{getNormalizedBoneNode:()=>null}});
  for(const name of ['idle','edgeLean','taskWalk'])poses.actions.set(name,poses.mixer.clipAction(new THREE.AnimationClip(name,2,[])));
  poses.direct('idle',0);poses.choose('edgeLean');assert.equal(poses.name,'idle');assert.ok(poses.edgeRequest);
  const w=walker();w.x=1300;assert.equal(w.strollTo(104),true);let contacts=0;
  for(let i=0;i<1600&&w.phase!=='idle';i++){const state=w.update(1/60);if(state.contact)contacts++;poses.update(1/60,i/60,{taskMotion:state.busy?state.motion:null});assert.notEqual(poses.name,'edgeLean');}
  assert.equal(w.x,104);assert.equal(contacts,0);poses.completeEdge();assert.equal(poses.name,'edgeLean');assert.equal(poses.edgeRequest,null);
});
test('a held authored gesture can be aimed for minutes without accumulating arm rotation',()=>{
  const THREE=require('three'),{HandReach}=require('./load-renderer-module.cjs')('hand-reach.js');
  const scene=new THREE.Group(),upper=new THREE.Object3D(),lower=new THREE.Object3D(),hand=new THREE.Object3D();
  upper.position.set(0,1.4,0);lower.position.x=.3;hand.position.x=.3;scene.add(upper);upper.add(lower);lower.add(hand);
  const reach=new HandReach({humanoid:{getNormalizedBoneNode:name=>({rightUpperArm:upper,rightLowerArm:lower,rightHand:hand}[name])}});
  const target=new THREE.Vector3(.36,1.18,.08);let first;
  for(let i=0;i<7200;i++){reach.restore();assert.ok(reach.aim(target)<.002);if(!first)first=upper.quaternion.clone();assert.ok(upper.quaternion.angleTo(first)<1e-6);}
  reach.restore();assert.ok(upper.quaternion.angleTo(new THREE.Quaternion())<1e-6);
});
test('click contact targets the extended index fingertip and bends the elbow',()=>{
  const THREE=require('three'),{HandReach}=require('./load-renderer-module.cjs')('hand-reach.js');
  const scene=new THREE.Group(),nodes={};let parent=scene;
  for(const name of ['rightUpperArm','rightLowerArm','rightHand','rightIndexProximal','rightIndexIntermediate','rightIndexDistal']){
    const node=nodes[name]=new THREE.Object3D();node.position.x=name==='rightUpperArm'?0:name==='rightLowerArm'||name==='rightHand'?.30:.035;parent.add(node);parent=node;
  }
  nodes.rightUpperArm.position.y=1.4;
  const reach=new HandReach({humanoid:{getNormalizedBoneNode:name=>nodes[name]}}),target=new THREE.Vector3(.32,1.2,0);
  for(let i=0;i<300;i++){reach.restore();assert.ok(reach.aim(target)<.001);assert.ok(nodes.rightHand.getWorldPosition(new THREE.Vector3()).distanceTo(target)>.05);}
  assert.ok(nodes.rightLowerArm.quaternion.angleTo(new THREE.Quaternion())>.1);
});
