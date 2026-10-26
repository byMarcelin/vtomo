import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm';
import {posePreview} from './preview-pose.js';
// A dedicated character-only canvas. Desktop pixels are never captured here.
export class ModelPortraits {
  constructor(){
    this.renderer=new THREE.WebGLRenderer({canvas:document.createElement('canvas'),antialias:true,alpha:true,preserveDrawingBuffer:true});this.renderer.setSize(480,640);this.renderer.setClearColor(0x24212b);this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.NeutralToneMapping;
    this.scene=new THREE.Scene();this.scene.add(new THREE.HemisphereLight(0xfff0e8,0x736080,1.1));const light=new THREE.DirectionalLight(0xffe8df,2);light.position.set(-2,3,4);this.scene.add(light);this.camera=new THREE.PerspectiveCamera(29,.75,.05,40);
  }
  async portrait(model,{posed=false}={}){
    const loader=new GLTFLoader();loader.register(parser=>new VRMLoaderPlugin(parser));let vrm;
    try{
      const gltf=await loader.loadAsync('marcy://app/model-preview?file='+encodeURIComponent(model.path)+'&revision='+encodeURIComponent(model.revision));vrm=gltf.userData.vrm;
      if(!vrm){VRMUtils.deepDispose(gltf.scene);throw new Error('This file has no VRM character.');}
      VRMUtils.rotateVRM0(vrm);
      for(const [side,z] of [['left',-1.16],['right',1.16]])vrm.humanoid.getNormalizedBoneNode(side+'UpperArm')?.rotation.set(0,0,z);
      if(posed)await posePreview(vrm,model);
      this.renderer.setClearColor(0x24212b,posed?0:1);
      vrm.update(0);this.scene.add(vrm.scene);vrm.scene.updateWorldMatrix(true,true);
      const bounds=new THREE.Box3().setFromObject(vrm.scene),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
      this.camera.position.copy(center).add(new THREE.Vector3(0,0,Math.max(size.y*.56,size.x*.75)/Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))));this.camera.lookAt(center);
      await this.renderer.compileAsync(this.scene,this.camera);this.renderer.render(this.scene,this.camera);return this.renderer.domElement.toDataURL(posed?'image/webp':'image/png',.9);
    }finally{if(vrm){this.scene.remove(vrm.scene);VRMUtils.deepDispose(vrm.scene);}}
  }
}
