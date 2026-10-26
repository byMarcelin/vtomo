// Retarget existing CC0 Quaternius clips, preserving their sampled body motion.
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as THREE from 'three';
const paths={ual1:'.cache/quaternius/ual1/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb',ual2:'.cache/quaternius/ual2/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb'};
const mapping={hips:'pelvis',spine:'spine_01',chest:'spine_02',upperChest:'spine_03',neck:'neck_01',head:'Head'};
for(const [side,s] of [['left','l'],['right','r']]){
  for(const [bone,name] of Object.entries({Shoulder:'clavicle',UpperArm:'upperarm',LowerArm:'lowerarm',Hand:'hand',UpperLeg:'thigh',LowerLeg:'calf',Foot:'foot',Toes:'ball'}))mapping[side+bone]=`${name}_${s}`;
  for(const [finger,name] of [['Index','index'],['Middle','middle'],['Ring','ring'],['Little','pinky'],['Thumb','thumb']])for(let i=1;i<=3;i++)mapping[side+finger+(finger==='Thumb'?['Metacarpal','Proximal','Distal'][i-1]:['Proximal','Intermediate','Distal'][i-1])]=`${name}_0${i}_${s}`;
}
function source(path){
  const bytes=fs.readFileSync(path),length=bytes.readUInt32LE(12),json=JSON.parse(bytes.toString('utf8',20,20+length)),bin=bytes.subarray(28+length);
  const read=index=>{const a=json.accessors[index],v=json.bufferViews[a.bufferView],size={SCALAR:1,VEC3:3,VEC4:4}[a.type],offset=(v.byteOffset||0)+(a.byteOffset||0),values=[];if(a.componentType!==5126)throw Error('Expected float data');for(let i=0;i<a.count;i++)for(let j=0;j<size;j++)values.push(bin.readFloatLE(offset+i*(v.byteStride||size*4)+j*4));return values;};
  const nodes=json.nodes.map((n,i)=>{const o=new THREE.Object3D();o.name='node_'+i;if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);return o;});
  json.nodes.forEach((n,i)=>n.children?.forEach(child=>nodes[i].add(nodes[child])));
  const root=new THREE.Group();json.scenes[json.scene||0].nodes.forEach(i=>root.add(nodes[i]));
  const clips=json.animations.map(a=>new THREE.AnimationClip(a.name,-1,a.channels.filter(c=>c.target.path!=='weights').map(c=>{const s=a.samplers[c.sampler],p=c.target.path,Class=p==='rotation'?THREE.QuaternionKeyframeTrack:THREE.VectorKeyframeTrack;return new Class(`node_${c.target.node}.${p==='rotation'?'quaternion':p==='translation'?'position':'scale'}`,read(s.input),read(s.output));})));
  return {root,nodes,clips,named:Object.fromEntries(json.nodes.map((n,i)=>[n.name,nodes[i]]))};
}
function exportClip(pack,name,file,{trim=null}={}){
  const rig=source(paths[pack]),mixer=new THREE.AnimationMixer(rig.root);
  const originals=rig.nodes.map(n=>({p:n.position.clone(),q:n.quaternion.clone(),s:n.scale.clone()}));
  mixer.clipAction(rig.clips.find(c=>c.name==='A_TPose')).play();mixer.update(0);rig.root.updateMatrixWorld(true);
  const bones=Object.entries(mapping).filter(([,name])=>rig.named[name]),rest=new Map(bones.map(([key,name])=>[key,{p:rig.named[name].getWorldPosition(new THREE.Vector3()),q:rig.named[name].getWorldQuaternion(new THREE.Quaternion())}]));
  mixer.stopAllAction();mixer.uncacheRoot(rig.root);rig.nodes.forEach((n,i)=>{n.position.copy(originals[i].p);n.quaternion.copy(originals[i].q);n.scale.copy(originals[i].s);});
  const parents=new Map();for(const [key,name] of bones){let p=rig.named[name].parent;while(p){const parent=bones.find(([,n])=>rig.named[n]===p);if(parent){parents.set(key,parent[0]);break;}p=p.parent;}}
  const nodes=bones.map(([key])=>{const parent=parents.get(key),p=rest.get(key).p.clone();if(parent)p.sub(rest.get(parent).p);return {name:key,translation:p.toArray()};});
  const indices=new Map(bones.map(([key],i)=>[key,i]));for(const [child,parent] of parents){const n=nodes[indices.get(parent)];(n.children??=[]).push(indices.get(child));}
  const clip=rig.clips.find(c=>c.name===name);if(!clip)throw Error(name+' missing');const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
  const start=trim?.[0]||0,end=trim?.[1]||clip.duration,frames=Math.ceil((end-start)*30)+1,times=[],values=new Map(bones.map(([key])=>[key,[]])),positions=[];
  for(let frame=0;frame<frames;frame++){
    const time=Math.min(end-start,frame/30);times.push(time);mixer.setTime(start+time);rig.root.updateMatrixWorld(true);
    const delta=new Map(bones.map(([key,n])=>[key,rig.named[n].getWorldQuaternion(new THREE.Quaternion()).multiply(rest.get(key).q.clone().invert()).normalize()]));
    for(const [key] of bones){const q=delta.get(key).clone(),parent=parents.get(key);if(parent)q.premultiply(delta.get(parent).clone().invert());values.get(key).push(...q.normalize().toArray());}
    positions.push(...rig.named.pelvis.getWorldPosition(new THREE.Vector3()).toArray());
  }
  const chunks=[],views=[],accessors=[],samplers=[],channels=[];let offset=0;
  const add=(values,type)=>{const bytes=Buffer.from(new Float32Array(values).buffer),count=values.length/({SCALAR:1,VEC3:3,VEC4:4}[type]),view=views.length;views.push({buffer:0,byteOffset:offset,byteLength:bytes.length});offset+=bytes.length;chunks.push(bytes);const a={bufferView:view,componentType:5126,count,type};if(type==='SCALAR'){a.min=[values[0]];a.max=[values.at(-1)];}return accessors.push(a)-1;};
  const timeIndex=add(times,'SCALAR');
  for(const [key] of bones){samplers.push({input:timeIndex,output:add(values.get(key),'VEC4'),interpolation:'LINEAR'});channels.push({sampler:samplers.length-1,target:{node:indices.get(key),path:'rotation'}});}
  samplers.push({input:timeIndex,output:add(positions,'VEC3'),interpolation:'LINEAR'});channels.push({sampler:samplers.length-1,target:{node:indices.get('hips'),path:'translation'}});
  const bin=Buffer.concat(chunks),json={asset:{version:'2.0',generator:'Marcy CC0 Quaternius retargeter'},scene:0,scenes:[{nodes:[indices.get('hips')]}],nodes,extensionsUsed:['VRMC_vrm_animation'],extensions:{VRMC_vrm_animation:{specVersion:'1.0',humanoid:{humanBones:Object.fromEntries(bones.map(([key])=>[key,{node:indices.get(key)}]))}}},animations:[{name,samplers,channels}],accessors,bufferViews:views,buffers:[{byteLength:bin.length}]};
  let j=Buffer.from(JSON.stringify(json));j=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);const out=Buffer.alloc(28+j.length+bin.length);out.write('glTF');out.writeUInt32LE(2,4);out.writeUInt32LE(out.length,8);out.writeUInt32LE(j.length,12);out.write('JSON',16);j.copy(out,20);out.writeUInt32LE(bin.length,20+j.length);out.write('BIN\0',24+j.length);bin.copy(out,28+j.length);fs.writeFileSync(`assets/motions/quaternius-${file}.vrma`,out);
  console.log(name,'->',file,frames,'frames');return {id:file,file:`quaternius-${file}.vrma`,source:name,pack,bytes:out.length,sha256:crypto.createHash('sha256').update(out).digest('hex')};
}
const records=[exportClip('ual1','Sprint_Loop','run'),exportClip('ual1','Jump_Loop','fall'),exportClip('ual1','Crouch_Idle_Loop','crouch'),exportClip('ual1','Fixing_Kneeling','kneel'),exportClip('ual1','Spell_Simple_Shoot','summon'),exportClip('ual2','Walk_Carry_Loop','carry'),exportClip('ual2','ClimbUp_1m','climb',{trim:[.35,1.35]}),exportClip('ual2','NinjaJump_Start','ninja-start'),exportClip('ual2','NinjaJump_Idle_Loop','ninja-air'),exportClip('ual2','NinjaJump_Land','ninja-land')];
fs.writeFileSync('assets/motions/Quaternius-imports.json',JSON.stringify(records,null,2));
fs.copyFileSync('.cache/quaternius/ual1/Universal Animation Library[Standard]/License.txt','assets/motions/Quaternius-LICENSE.txt');
