import * as THREE from 'three';
const v=()=>new THREE.Vector3(),q=()=>new THREE.Quaternion();
const EPSILON=1e-8;
const ARM_MIN_BEND=THREE.MathUtils.degToRad(18),ARM_MAX_BEND=THREE.MathUtils.degToRad(135);

function perpendicular(axis,reference){
  const result=reference.clone().addScaledVector(axis,-reference.dot(axis));
  if(result.lengthSq()<EPSILON){
    // Pick a genuinely perpendicular fallback, even for a vertical limb.
    const fallback=Math.abs(axis.y)<.8?new THREE.Vector3(0,1,0):new THREE.Vector3(1,0,0);
    result.copy(fallback).addScaledVector(axis,-fallback.dot(axis));
  }
  return result.normalize();
}
function frameRotation(localAxis,localHinge,worldAxis,worldHinge){
  const sourceHinge=perpendicular(localAxis,localHinge),targetHinge=perpendicular(worldAxis,worldHinge);
  const source=q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(localAxis,sourceHinge,v().crossVectors(localAxis,sourceHinge)));
  const target=q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(worldAxis,targetHinge,v().crossVectors(worldAxis,targetHinge)));
  return target.multiply(source.invert()).normalize();
}
function setWorldRotation(node,rotation){
  const parent=node.parent?.getWorldQuaternion(q())||q();
  node.quaternion.copy(parent.invert().multiply(rotation)).normalize();node.updateWorldMatrix(false,true);
}

// Solve the COMPLETE arm first, then blend both joints from the authored pose.
// Solving a half-rotated shoulder against the full target bends the elbow twice
// and made the intermediate jump/reach frames look broken.
export function solveChain(upper,lower,end,target,weight=1,options={}){
  weight=THREE.MathUtils.clamp(weight,0,1);
  upper.updateWorldMatrix(true,true);
  const a=upper.getWorldPosition(v()),b=lower.getWorldPosition(v()),c=end.getWorldPosition(v());
  const l1=a.distanceTo(b),l2=b.distanceTo(c),direction=target.clone().sub(a);
  if(!Number.isFinite(direction.lengthSq())||l1<EPSILON||l2<EPSILON||weight===0)return c.distanceTo(target);
  const upperStart=upper.quaternion.clone(),lowerStart=lower.quaternion.clone();
  const upperWorld=upper.getWorldQuaternion(q()),lowerWorld=lower.getWorldQuaternion(q());
  const upperAxis=b.clone().sub(a).normalize().applyQuaternion(upperWorld.clone().invert());
  const lowerAxis=c.clone().sub(b).normalize().applyQuaternion(lowerWorld.clone().invert());
  const minBend=options.minBend??ARM_MIN_BEND,maxBend=options.maxBend??ARM_MAX_BEND;
  const distanceAt=bend=>Math.sqrt(Math.max(EPSILON,l1*l1+l2*l2+2*l1*l2*Math.cos(bend)));
  const distance=THREE.MathUtils.clamp(direction.length(),distanceAt(maxBend),distanceAt(minBend));
  if(direction.lengthSq()<EPSILON)direction.copy(c).sub(a);
  if(direction.lengthSq()<EPSILON)direction.set(0,-1,0);
  direction.normalize();
  const endpoint=a.clone().addScaledVector(direction,distance);
  const authoredPole=b.clone().sub(a).addScaledVector(direction,-b.clone().sub(a).dot(direction));
  const pole=perpendicular(direction,options.pole||authoredPole);
  const along=(l1*l1+distance*distance-l2*l2)/(2*distance),offset=Math.sqrt(Math.max(0,l1*l1-along*along));
  const elbow=a.clone().addScaledVector(direction,along).addScaledVector(pole,offset);
  const upperDirection=elbow.clone().sub(a).normalize(),lowerDirection=endpoint.clone().sub(elbow).normalize();
  const bendNormal=v().crossVectors(upperDirection,lowerDirection).normalize();
  const sourceNormal=v().crossVectors(b.clone().sub(a),c.clone().sub(b));
  if(sourceNormal.lengthSq()<EPSILON)sourceNormal.copy(bendNormal);else sourceNormal.normalize();
  const upperHinge=options.hingeAxis||sourceNormal.clone().applyQuaternion(upperWorld.clone().invert());
  const lowerHinge=options.hingeAxis||sourceNormal.clone().applyQuaternion(lowerWorld.clone().invert());
  // Align the hinge as well as the bone direction: a from/to swing alone can
  // leave a correct elbow point with the actual joint twisted sideways.
  setWorldRotation(upper,frameRotation(upperAxis,upperHinge,upperDirection,bendNormal));
  setWorldRotation(lower,frameRotation(lowerAxis,lowerHinge,lowerDirection,bendNormal));
  const upperSolved=upper.quaternion.clone(),lowerSolved=lower.quaternion.clone();
  upper.quaternion.slerpQuaternions(upperStart,upperSolved,weight);
  lower.quaternion.slerpQuaternions(lowerStart,lowerSolved,weight);
  upper.updateWorldMatrix(false,true);
  return end.getWorldPosition(v()).distanceTo(target);
}

export class HandReach {
  constructor(vrm){this.vrm=vrm;this.saved=[];}
  get(name){return this.vrm.humanoid.getNormalizedBoneNode(name);}
  save(node){if(node&&!this.saved.some(([n])=>n===node))this.saved.push([node,node.quaternion.clone()]);}
  restore(){for(const [node,rotation] of this.saved)node.quaternion.copy(rotation);this.saved=[];this.tip=null;}
  bodyFrame(side){
    const left=this.get('leftUpperArm'),right=this.get('rightUpperArm'),hips=this.get('hips');
    const chest=this.get('upperChest')||this.get('chest')||this.get('spine');
    const parent=(chest||this.get(side+'UpperArm')?.parent),rotation=parent?.getWorldQuaternion(q())||q();
    let across=left&&right?left.getWorldPosition(v()).sub(right.getWorldPosition(v())):new THREE.Vector3(1,0,0).applyQuaternion(rotation);
    if(across.lengthSq()<EPSILON)across.set(1,0,0);across.normalize();
    let up=hips&&chest?chest.getWorldPosition(v()).sub(hips.getWorldPosition(v())):new THREE.Vector3(0,1,0).applyQuaternion(rotation);
    up=perpendicular(across,up);
    const forward=v().crossVectors(across,up).normalize();
    return {outward:across.multiplyScalar(side==='left'?1:-1),up,forward};
  }
  options(side,arm=true){
    const {outward,up,forward}=this.bodyFrame(side);
    return arm?{
      // Elbows stay below/outside the shoulder, slightly behind the chest.
      // Depth avoids a singular pole when reaching upward toward a control.
      pole:outward.multiplyScalar(.72).addScaledVector(up,-.45).addScaledVector(forward,-.35),
      hingeAxis:new THREE.Vector3(0,side==='left'?-1:1,0),minBend:ARM_MIN_BEND,maxBend:ARM_MAX_BEND,
    }:{pole:forward,hingeAxis:new THREE.Vector3(1,0,0),minBend:.08,maxBend:2.65};
  }
  pinLimb(name,target,weight=1){
    const side=name.startsWith('left')?'left':'right',arm=name.endsWith('Hand');
    const upper=this.get(side+(arm?'UpperArm':'UpperLeg')),lower=this.get(side+(arm?'LowerArm':'LowerLeg')),end=this.get(name);
    if(!upper||!lower||!end)return Infinity;
    this.save(upper);this.save(lower);
    const orientation=end.getWorldQuaternion(q()),error=solveChain(upper,lower,end,target,weight,this.options(side,arm));
    if(!arm){this.save(end);setWorldRotation(end,orientation);}
    return error;
  }
  reachRange(side='right',grasp=0){
    const upper=this.get(side+'UpperArm'),lower=this.get(side+'LowerArm'),hand=this.get(side+'Hand');
    if(!upper||!lower||!hand)return null;
    const upperLength=upper.getWorldPosition(v()).distanceTo(lower.getWorldPosition(v()));
    const forearm=lower.getWorldPosition(v()).distanceTo(hand.getWorldPosition(v()));
    let pointerLength=0,previous=hand;
    for(const part of ['Proximal','Intermediate','Distal']){
      const next=this.get(side+'Index'+part);if(!next)break;
      const length=next.getWorldPosition(v()).distanceTo(previous.getWorldPosition(v()));
      pointerLength+=length*(part==='Distal'?1.65:1);previous=next;
    }
    const middle=this.get(side+'MiddleProximal')||this.get(side+'IndexProximal');
    const palmLength=middle?middle.getWorldPosition(v()).distanceTo(hand.getWorldPosition(v()))*.5:0;
    const lowerLength=forearm+THREE.MathUtils.lerp(pointerLength,palmLength,THREE.MathUtils.clamp(grasp,0,1));
    const at=bend=>Math.sqrt(upperLength**2+lowerLength**2+2*upperLength*lowerLength*Math.cos(bend));
    return {upper:upperLength,lower:lowerLength,min:at(ARM_MAX_BEND),max:at(ARM_MIN_BEND)};
  }
  hold(target,weight=1,side='right',grasp=1){
    const upper=this.get(side+'UpperArm'),lower=this.get(side+'LowerArm'),hand=this.get(side+'Hand');
    if(!upper||!lower||!hand)return Infinity;
    const fingers=['Index','Middle','Ring','Little'].flatMap(finger=>['Proximal','Intermediate','Distal'].map(part=>[this.get(side+finger+part),part])).filter(([node])=>node);
    const nodes=[upper,lower,hand,...fingers.map(([node])=>node)];
    const originals=nodes.map(node=>{this.save(node);return node.quaternion.clone();});
    grasp=THREE.MathUtils.clamp(grasp,0,1);hand.quaternion.identity();
    for(const [node,part] of fingers){
      const bend=part==='Proximal'?.45:part==='Intermediate'?.65:.35;
      node.quaternion.setFromAxisAngle(new THREE.Vector3(0,0,1),(side==='left'?-1:1)*bend*grasp);
    }
    upper.updateWorldMatrix(true,true);
    const middle=this.get(side+'MiddleProximal')||this.get(side+'IndexProximal');
    const palm=()=>{const p=hand.getWorldPosition(v());return middle?p.lerp(middle.getWorldPosition(v()),.5):p;};
    const distal=this.get(side+'IndexDistal'),intermediate=this.get(side+'IndexIntermediate');
    const contact=()=>{
      const p=palm();if(!distal||!intermediate||grasp===1)return p;
      const fingertip=distal.getWorldPosition(v()),previous=intermediate.getWorldPosition(v());
      fingertip.add(fingertip.clone().sub(previous).multiplyScalar(.65));return p.lerp(fingertip,1-grasp);
    };
    // One continuous solve changes the initial fingertip touch into a palm
    // grasp. Switching two different solvers on the same arm caused a snap.
    const endpoint={getWorldPosition:out=>out.copy(contact())};
    solveChain(upper,lower,endpoint,target,1,this.options(side));
    weight=THREE.MathUtils.clamp(weight,0,1);
    nodes.forEach((node,index)=>node.quaternion.slerpQuaternions(originals[index],node.quaternion.clone(),weight));
    upper.updateWorldMatrix(false,true);this.holdPoint=contact();this.holdName=side+'Hand';
    return this.holdPoint.distanceTo(target);
  }
  aim(target,weight=1,preferredSide=null){
    const sides=['left','right'].filter(side=>this.get(side+'UpperArm'));
    const side=sides.includes(preferredSide)?preferredSide:sides.sort((a,b)=>this.get(a+'UpperArm').getWorldPosition(v()).distanceTo(target)-this.get(b+'UpperArm').getWorldPosition(v()).distanceTo(target))[0];
    if(!side)return Infinity;
    const upper=this.get(side+'UpperArm'),lower=this.get(side+'LowerArm'),hand=this.get(side+'Hand');this.handName=side+'Hand';
    if(!upper||!lower||!hand)return Infinity;
    const distal=this.get(side+'IndexDistal'),intermediate=this.get(side+'IndexIntermediate');
    const nodes=[upper,lower,hand,...['Proximal','Intermediate','Distal'].map(part=>this.get(side+'Index'+part))].filter(Boolean);
    const originals=nodes.map(node=>{this.save(node);return node.quaternion.clone();});
    const tip=()=>{
      const p=distal.getWorldPosition(v()),previous=intermediate.getWorldPosition(v());
      return p.add(p.clone().sub(previous).multiplyScalar(.65));
    };
    // Keep the wrist neutral and solve to the straight index fingertip itself.
    // Forcing the finger into world -Z kinked the wrist while the forearm was
    // still pointing sideways toward a control.
    hand.quaternion.identity();
    if(distal&&intermediate)for(const node of nodes.slice(3))node.quaternion.identity();
    upper.updateWorldMatrix(true,true);
    const endpoint=distal&&intermediate?{getWorldPosition:out=>out.copy(tip())}:hand;
    solveChain(upper,lower,endpoint,target,1,this.options(side));
    weight=THREE.MathUtils.clamp(weight,0,1);
    nodes.forEach((node,index)=>node.quaternion.slerpQuaternions(originals[index],node.quaternion.clone(),weight));
    upper.updateWorldMatrix(false,true);this.tip=endpoint.getWorldPosition(v());
    return this.tip.distanceTo(target);
  }
}
