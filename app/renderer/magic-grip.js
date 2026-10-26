import * as THREE from 'three';
// Only contact effects are procedural; body movement comes from authored clips.
export class MagicGrip {
  constructor(scene){
    this.material=new THREE.MeshBasicMaterial({color:0xaceee7,transparent:true,opacity:.7,depthWrite:false,side:THREE.DoubleSide});
    this.grip=new THREE.Mesh(new THREE.RingGeometry(.045,.051,32),this.material);scene.add(this.grip);
    this.wall=new THREE.Mesh(new THREE.RingGeometry(.10,.108,6),this.material.clone());scene.add(this.wall);
    this.spell=new THREE.Group();scene.add(this.spell);
    const gold=new THREE.MeshBasicMaterial({color:0xffdb9d,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide});
    this.spell.add(new THREE.Mesh(new THREE.RingGeometry(.028,.033,6),gold),new THREE.Mesh(new THREE.RingGeometry(.045,.048,24),gold));
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(18*3),3));
    this.trail=new THREE.Points(geometry,new THREE.PointsMaterial({color:0xdfc9ff,size:.014,transparent:true,opacity:.55,depthWrite:false}));scene.add(this.trail);this.history=[];
  }
  update(state,time,world,gripPoint){
    if(state.inputKind==='type'){this.grip.visible=false;this.spell.visible=false;this.wall.visible=false;this.trail.visible=false;this.history=[];return;}
    this.grip.visible=!!state.grip;
    if(this.grip.visible){this.grip.position.copy(world(gripPoint.x,gripPoint.y,-.04));this.grip.rotation.z=time*.5;this.grip.scale.setScalar(.9+Math.sin(time*3)*.08);this.material.opacity=state.grip.weight*.65;}
    this.spell.visible=!!state.target&&(state.motion==='taskTouch'||['reach','contact'].includes(state.phase)||state.typing);
    if(this.spell.visible){this.spell.position.copy(world(state.target.x,state.target.y,.015));this.spell.rotation.z=-time*1.4;this.spell.children[0].rotation.z=time*2.2;this.spell.scale.setScalar(.7+.3*state.reachProgress+Math.sin(time*9)*.04);}
    this.wall.visible=['wall-plant','wall-kick'].includes(state.phase)&&state.age<.45;
    if(this.wall.visible){this.wall.position.copy(world(state.wall==='left'?10:innerWidth-10,state.y-110,-.1));this.wall.scale.setScalar(1+state.age*2);this.wall.material.opacity=Math.max(0,.8-state.age*1.6);}
    const flying=['wall-kick','wall-rise','hop','transfer'].includes(state.phase);this.trail.visible=flying;
    if(flying){this.history.unshift(world(state.x,state.y-140,-.09));this.history.length=Math.min(this.history.length,18);const p=this.trail.geometry.attributes.position;for(let i=0;i<18;i++){const v=this.history[Math.min(i,this.history.length-1)];p.setXYZ(i,v.x,v.y,v.z);}p.needsUpdate=true;}else this.history=[];
  }
}
