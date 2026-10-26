import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm';
import {VRMAnimationLoaderPlugin,createVRMAnimationClip} from '@pixiv/three-vrm-animation';
async function actor(file){
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(1.5);renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NeutralToneMapping;
  const scene=new THREE.Scene();scene.add(new THREE.HemisphereLight(0xfff8f2,0x93849f,1.2));const key=new THREE.DirectionalLight(0xfff6ee,2.5);key.position.set(-2,3,4);scene.add(key);const rim=new THREE.DirectionalLight(0xcdb0ff,1.1);rim.position.set(2,2,-2);scene.add(rim);
  const loader=new GLTFLoader();loader.register(parser=>new VRMLoaderPlugin(parser));const gltf=await loader.loadAsync('marcy://app/'+file),vrm=gltf.userData.vrm;VRMUtils.rotateVRM0(vrm);vrm.scene.traverse(object=>object.frustumCulled=false);vrm.update(0);scene.add(vrm.scene);
  const bounds=new THREE.Box3().setFromObject(vrm.scene),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());vrm.scene.position.set(-center.x,-bounds.min.y,-center.z);const originalYaw=vrm.scene.rotation.y,bodyHeight=size.y,camera=new THREE.OrthographicCamera(),mixer=new THREE.AnimationMixer(vrm.scene),clips=new Map();
  async function clip(name){
    if(clips.has(name))return clips.get(name);const loader=new GLTFLoader();loader.register(parser=>new VRMAnimationLoaderPlugin(parser));const model=await loader.loadAsync('marcy://app/motions/'+name+'.vrma'),data=createVRMAnimationClip(model.userData.vrmAnimations[0],vrm);data.tracks=data.tracks.filter(track=>!track.name.includes('.weight')&&!track.name.includes('lookAt'));const hips=vrm.humanoid.getNormalizedBoneNode('hips');for(const track of data.tracks)if(track.name===hips.name+'.position'){const x=track.values[0],z=track.values[2];for(let i=0;i<track.values.length;i+=3){track.values[i]-=x;track.values[i+2]-=z;}}clips.set(name,data);return data;
  }
  return {async draw(stage,motion,time,yaw=0){
    stage.replaceChildren(renderer.domElement);const {width,height}=stage.getBoundingClientRect();if(!width||!height)throw Error('The character stage has no size.');renderer.setSize(width,height,false);const half=bodyHeight*.61;camera.left=-half*width/height;camera.right=-camera.left;camera.top=half;camera.bottom=-half;camera.near=.05;camera.far=20;camera.position.set(0,bodyHeight*.53,5);camera.lookAt(0,bodyHeight*.53,0);camera.updateProjectionMatrix();
    mixer.stopAllAction();vrm.humanoid.resetNormalizedPose();const action=mixer.clipAction(await clip(motion));action.reset().play();mixer.update(time);vrm.scene.rotation.y=originalYaw+yaw;vrm.expressionManager?.setValue('happy',.22);vrm.expressionManager?.setValue('blink',0);if(vrm.lookAt){vrm.lookAt.autoUpdate=false;vrm.lookAt.yaw=0;vrm.lookAt.pitch=-1;}vrm.update(0);await renderer.compileAsync(scene,camera);renderer.render(scene,camera);await new Promise(resolve=>requestAnimationFrame(resolve));renderer.render(scene,camera);return {motion,time:action.time,modelHeight:bodyHeight,canvas:{width,height}};
  }};
}
const primaryStage=document.getElementById('avatar-stage'),secondaryStage=document.getElementById('alternate-stage');
const white=await actor('model.vrm'),black=await actor('model-alt.vrm');
window.demo={async render(name,time=1.4){
  document.body.dataset.scene=name;await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(resolve));
  const useBlack=name==='desktop'||name==='dancing',pair=name==='overview',motion=name==='dancing'?'mate-dance_03':name==='onboarding'||pair?'Goodbye':name==='desktop-ui'?'overte-world-point-hold':name==='wardrobe'?'overte-happy':'overte-idle';
  const state=await (useBlack?black:white).draw(primaryStage,motion,time,useBlack&&name==='desktop'?-.18:0);
  if(pair)await black.draw(secondaryStage,'overte-world-point-hold',1.4,-.12);
  return {scene:name,...state,looks:pair?2:1,model:useBlack?'alternate':'primary'};
}};
await window.demo.render('desktop');window.demoReady=true;
