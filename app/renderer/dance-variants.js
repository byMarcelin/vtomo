import * as THREE from 'three';
import { VRMHumanBoneName } from '@pixiv/three-vrm';

export function createDanceVariant(source,vrm,style){
  const clip=source.clone(),bones=new Map();
  for(const name of Object.values(VRMHumanBoneName)){
    const node=vrm.humanoid.getNormalizedBoneNode(name);
    if(node)bones.set(node.name,{name,node});
  }
  const q=new THREE.Quaternion(),delta=new THREE.Quaternion(),identity=new THREE.Quaternion();
  for(const track of clip.tracks){
    const dot=track.name.lastIndexOf('.'),bone=bones.get(track.name.slice(0,dot));
    if(!bone)continue;
    const property=track.name.slice(dot+1);
    const opposite=bone.name.replace(/^(left|right)/,side=>side==='left'?'right':'left');
    const target=(style.mirror&&vrm.humanoid.getNormalizedBoneNode(opposite))||bone.node;
    track.name=target.name+'.'+property;
    if(property==='quaternion'){
      const rest=bone.node.quaternion,inv=rest.clone().invert();
      const lower=/Leg|Foot|Toes/.test(bone.name),scale=lower?style.lower:style.upper;
      for(let i=0;i<track.values.length;i+=4){
        q.fromArray(track.values,i);delta.copy(inv).multiply(q);
        identity.identity().slerp(delta,scale);
        if(style.mirror){identity.y*=-1;identity.z*=-1;}
        q.copy(target.quaternion).multiply(identity).normalize().toArray(track.values,i);
      }
    }else if(property==='position'&&style.mirror){
      for(let i=0;i<track.values.length;i+=3)track.values[i]*=-1;
    }
  }
  return clip;
}
