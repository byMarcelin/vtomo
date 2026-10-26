import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from '@pixiv/three-vrm-animation';
const motions=new Map();
export async function posePreview(vrm,model){
  const hash=Array.from(model.path).reduce((value,c)=>value+c.codePointAt(0),0),poses=[['Goodbye',1.5],['overte-happy',1.4],['overte-world-point-hold',1.4]], [file,time]=poses[model.previewPoseIndex??hash%2];
  if(!motions.has(file)){
    const loader=new GLTFLoader();loader.register(parser=>new VRMAnimationLoaderPlugin(parser));
    const pending=loader.loadAsync('marcy://app/motions/'+file+'.vrma').then(gltf=>gltf.userData.vrmAnimations[0]);motions.set(file,pending);pending.catch(()=>motions.delete(file));
  }
  try{const clip=createVRMAnimationClip(await motions.get(file),vrm);clip.tracks=clip.tracks.filter(track=>!track.name.includes('.weight')&&!track.name.includes('lookAt'));const mixer=new THREE.AnimationMixer(vrm.scene);mixer.clipAction(clip).play();mixer.update(time);}
  catch{for(const [side,z] of [['left',-1.12],['right',1.02]])vrm.humanoid.getNormalizedBoneNode(side+'UpperArm')?.rotation.set(0,0,z);}
  vrm.expressionManager?.setValue('happy',.2);vrm.expressionManager?.setValue('blink',0);vrm.update(0);
}
