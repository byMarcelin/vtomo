import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm';
import {ModelPortraits} from './model-portraits.js';
import {posePreview} from './preview-pose.js';
const portraits=new Map();let portraitQueue=Promise.resolve(),portraitRenderer;
function thumbnail(model,index){
  const key=model.path+':'+model.revision;
  if(!portraits.has(key)){
    const pending=portraitQueue.catch(()=>{}).then(async()=>{portraitRenderer??=new ModelPortraits();return portraitRenderer.portrait({...model,previewPoseIndex:index},{posed:true});});
    portraits.set(key,pending);portraitQueue=pending;
    pending.catch(()=>portraits.delete(key));
  }
  return portraits.get(key);
}

// This canvas contains only the character. Its portrait never includes the desktop.
export class CharacterPreview {
  constructor(canvas,status){
    this.canvas=canvas;this.status=status;this.sequence=0;
    this.renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.NeutralToneMapping;
    this.scene=new THREE.Scene();this.scene.add(new THREE.HemisphereLight(0xfff0e8,0x736080,1.1));const light=new THREE.DirectionalLight(0xffe8df,2);light.position.set(-2,3,4);this.scene.add(light);
    this.camera=new THREE.PerspectiveCamera(29,1,.05,40);this.clock=new THREE.Clock();
    this.resize=new ResizeObserver(()=>this.fit());this.resize.observe(canvas);
    this.renderer.setAnimationLoop(()=>{const dt=Math.min(this.clock.getDelta(),.05),time=this.clock.elapsedTime;if(this.vrm){this.vrm.scene.rotation.y=Math.sin(time*.35)*.07;this.vrm.expressionManager?.setValue('blink',time%4<.14?Math.sin(time%4/.14*Math.PI):0);this.vrm.update(dt);}this.renderer.render(this.scene,this.camera);});
  }
  fit(){const width=this.canvas.clientWidth,height=this.canvas.clientHeight;if(!width||!height)return;this.renderer.setSize(width,height,false);this.camera.aspect=width/height;
    if(this.height){const distance=this.height*.56/Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))*Math.max(1,1/this.camera.aspect*.55);this.camera.position.set(0,this.height*.53,distance);this.camera.lookAt(0,this.height*.50,0);}this.camera.updateProjectionMatrix();}
  async load(model){
    const ticket=++this.sequence;this.ready=false;this.status.textContent='Bringing her into view…';
    const loader=new GLTFLoader();loader.register(parser=>new VRMLoaderPlugin(parser));
    try{const gltf=await loader.loadAsync('marcy://app/model-preview?file='+encodeURIComponent(model.path));
      if(!gltf.userData.vrm){VRMUtils.deepDispose(gltf.scene);throw new Error('This file has no VRM character.');}
      VRMUtils.rotateVRM0(gltf.userData.vrm);await posePreview(gltf.userData.vrm,model);
      if(ticket!==this.sequence){VRMUtils.deepDispose(gltf.scene);return;}
      if(this.vrm){this.scene.remove(this.vrm.scene);VRMUtils.deepDispose(this.vrm.scene);}this.vrm=gltf.userData.vrm;
      const bounds=new THREE.Box3().setFromObject(this.vrm.scene);this.height=bounds.max.y-bounds.min.y;this.vrm.scene.position.y-=bounds.min.y;this.scene.add(this.vrm.scene);this.fit();this.ready=true;this.status.textContent='';
    }catch(error){if(ticket===this.sequence){this.status.textContent=error.message;throw error;}}
  }
  portrait(){if(!this.ready)return null;this.vrm.scene.rotation.y=0;this.vrm.expressionManager?.setValue('blink',0);this.vrm.update(0);this.renderer.render(this.scene,this.camera);const copy=document.createElement('canvas');copy.width=480;copy.height=640;const ctx=copy.getContext('2d');ctx.fillStyle='#24212b';ctx.fillRect(0,0,480,640);const scale=Math.min(480/this.canvas.width,640/this.canvas.height),w=this.canvas.width*scale,h=this.canvas.height*scale;ctx.drawImage(this.canvas,(480-w)/2,(640-h)/2,w,h);return copy.toDataURL('image/png');}
  dispose(){this.sequence++;this.resize.disconnect();this.renderer.setAnimationLoop(null);if(this.vrm)VRMUtils.deepDispose(this.vrm.scene);this.renderer.dispose();}
}

export function renderModelGrid(container,models,selected,onSelect){
  container.replaceChildren();
  if(!models.length){const empty=document.createElement('p');empty.className='model-empty';empty.textContent='Your first character belongs here. Add a VRM to begin.';container.append(empty);}
  for(const [index,model] of models.entries()){
    const button=document.createElement('button');button.type='button';button.className='model-card'+(model.path===selected?' selected':'');button.setAttribute('aria-pressed',String(model.path===selected));
    const art=document.createElement('span');art.className='model-art';art.style.setProperty('--model-hue',String(260+index*28%95));
    const loading=document.createElement('span');loading.className='model-loading';loading.textContent='Loading preview';art.append(loading);
    void thumbnail(model,index).then(source=>{if(!button.isConnected)return;const image=document.createElement('img');image.src=source;image.alt='';image.className='model-thumbnail';art.replaceChildren(image);}).catch(()=>{});
    const name=document.createElement('strong');name.textContent=model.name;
    const detail=document.createElement('small');detail.textContent=(model.active?'Current look · ':'')+(model.size/1048576).toFixed(1)+' MB';
    const check=document.createElement('span');check.className='model-check';check.textContent=model.path===selected?'✓':'↗';
    button.append(art,name,detail,check);button.onclick=()=>onSelect({...model,previewPoseIndex:index});container.append(button);
  }
}
