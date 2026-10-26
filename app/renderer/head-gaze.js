import * as THREE from 'three';

const LIMITS={head:{pitch:.42,yaw:.55,roll:.20},neck:{pitch:.16,yaw:.16,roll:.10}};

// PropertyMixer can skip writing a constant keyframe. Restore the exact animated
// pose before its next update, otherwise procedural gaze accumulates on that pose.
export class HeadGaze {
  constructor(vrm){
    this.parts=Object.entries(LIMITS).map(([name,limits])=>{
      const bone=vrm.humanoid.getNormalizedBoneNode(name);
      return bone?{bone,limits,base:bone.quaternion.clone(),name}:null;
    }).filter(Boolean);
    this.euler=new THREE.Euler(0,0,0,'YXZ');
  }
  restore(){for(const part of this.parts)part.bone.quaternion.copy(part.base);}
  apply({x=0,y=0,tilt=0,nod=0}={}){
    const diagnostics={};
    for(const part of this.parts){
      const {bone,base,limits,name}=part;
      base.copy(bone.quaternion);
      this.euler.setFromQuaternion(base,'YXZ');
      const head=name==='head';
      this.euler.x=THREE.MathUtils.clamp(this.euler.x-y*(head?.32:.05)+(head?nod:0),-limits.pitch,limits.pitch);
      this.euler.y=THREE.MathUtils.clamp(this.euler.y+x*(head?.48:.08),-limits.yaw,limits.yaw);
      this.euler.z=THREE.MathUtils.clamp(this.euler.z+(head?tilt:0),-limits.roll,limits.roll);
      bone.quaternion.setFromEuler(this.euler);
      diagnostics[name]={pitch:this.euler.x,yaw:this.euler.y,roll:this.euler.z};
    }
    return diagnostics;
  }
}
