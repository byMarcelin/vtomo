import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { MotionController } from './motions.js';
import { HeadGaze } from './head-gaze.js';
import { MusicMode } from './music-mode.js';
import { HandReach } from './hand-reach.js';
import { InteractionShape } from './interaction-shape.js';
import { PcmSpeech } from './pcm-speech.js';
import { listenToMicrophone, SpeechDetector } from './microphone.js';
import { MagicGrip } from './magic-grip.js';
import { annotateScreenshot } from './screenshot-grid.js';
import {onboard} from './onboarding.js';
import {CharacterPreview,renderModelGrid} from './character-picker.js';
import {ModelPortraits} from './model-portraits.js';
import {ObsExporter} from './obs-exporter.js';
import companionState from '../shared/companion-state.cjs';
import wardrobePhysics from '../shared/wardrobe-walk.cjs';
import scrollMotion from '../shared/scroll-gesture.cjs';
const {ScrollGesture}=scrollMotion;
const {WardrobeWalk}=wardrobePhysics;
const {isUpset,canDance,attentionWeight,DanceIntent}=companionState;
import desktopPhysics from '../shared/desktop-walker.cjs';
const {DesktopWalker}=desktopPhysics;
import motionPolicy from '../shared/motion-policy.cjs';
const {catalog:motionCatalog}=motionPolicy;

const api=window.marcy;
const obsExporter=new ObsExporter(bytes=>api.obsFrame(bytes));
const $=id=>document.getElementById(id);
const isSettings=new URLSearchParams(location.search).has('settings');
let preferences={},telemetry={},mood='neutral',moodUntil=0,thinking=false,voiceState='loading';
let speaking=false,mouth=0,audioContext,analyser,audio,systemUtterance,audioQueue=[],audioBusy=false,playbackEpoch=0,playingItem=null;
let currentPcm=null,lastSpeechEndedAt=-Infinity;const speechStreams=new Map();
let hover=false,pinned=false,bubbleTimer,leaveTimer,lastReply='';
let vrm,renderer,scene,camera,clock,gazeX=0,gazeY=0,elapsed=0,nextBlink=3,blinkAt=-10;
let dragGesture=null;
let poses,headGaze,energy=0,visualMood='neutral',stool;
let musicMode=null,keyLight=null,rimLight=null,lastMusicActive=false;
let savedDanceCount=-1;
const danceIntent=new DanceIntent();
let baselineMood='neutral',booting=true,settingsPreview=null,portraitForStartup=null;
let wardrobeChange=null,selectedSettingsModel=null;
let modelPortraits,modelAnalysisChain=Promise.resolve();
let desktop={},walker,actor,handReach,magicGrip,pixelsPerUnit=300,avatarHeight=1.6,avatarMinY=0,soleOffset=.1,taskState=null,dragged=false,refitCamera,wasTaskBusy=false,queuedDesktopAction=null;
let reachSide=null,lastReachId=null,holdSide=null,holdSupportId=null,interactionShape,armCapture=null,bendSettle=0;
let scrollGesture=null;
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2(),avatarMeshes=[];
const diagnostics=window.__marcyDiagnostics={avatarLoaded:false,errors:[],frames:0,expressionNames:[]};
diagnostics.annotateScreenshot=annotateScreenshot;
let taskListState={items:[],activeId:null,daily:{completed:0,due:0,overdue:0}};
const settingsKeys=['personality','ambient','ambientScreen','ambientMinutes','typingReactions','voice','voiceEngine','voiceStyle','voiceReference','studioWarmth','volume','focusTracking','screenWithChat','desktopControl','scale','model','autoAnalyzeModels','obsEnabled','focusGuard','focusGuardMinutes','focusGuardMode','tasksEnabled'];

function showBubble(text,emotion='neutral',note='',keep=false){
  clearTimeout(bubbleTimer);$('speech-text').textContent=text;$('speech-note').textContent=note;$('speech').classList.remove('hidden');
  setMood(emotion,Math.max(5000,text.length*75));
  if(!keep)bubbleTimer=setTimeout(()=>{if(!hover&&!thinking&&!speaking)$('speech').classList.add('hidden');},Math.max(7500,Math.min(20000,text.length*90)));
}
function setMood(value,duration=5000){mood=value;moodUntil=performance.now()+duration;const marks={happy:'✦',amazed:'✧',shocked:'!',confused:'?',okay:'♪',thinking:'…',soft:'♡'};const el=$('mood-mark');el.textContent=marks[value]||'';el.classList.toggle('visible',!!el.textContent);}
function expand(value){const open=value||pinned||document.activeElement===$('chat-input');$('dock').classList.toggle('expanded',open);document.body.classList.toggle('chat-open',open);}
function updatePreferences(data){
  preferences={...preferences,...data};
  const name=preferences.onboarded?preferences.name:'';document.title=name||'Companion';$('speaker').textContent=name.toLocaleUpperCase();$('companion-name').textContent=name;
  $('companion').setAttribute('aria-label',`${name||'Your'} desktop companion`);$('chat-input').setAttribute('aria-label',`Message ${name||'your companion'}`);$('pose').setAttribute('aria-label',`Play with ${name||'her'}`);
  $('settings-identity').textContent=name?`YOUR DESKTOP COMPANION · ${name.toLocaleUpperCase()}`:'YOUR DESKTOP COMPANION';$('settings-subtitle').textContent=name?`${name}’s personality, voice, and little corner of your world.`:'Her personality, her voice, your little corner.';
  $('name-initial').textContent=name?Array.from(name)[0]:'✦';$('locked-name').textContent=name||'Your companion';$('desktop-control-label').textContent=`Let ${name||'her'} do desktop tasks`;$('hide-companion').textContent=`Bring ${name||'her'} forward`;$('quit').textContent=`Quit ${name||'companion'}`;
  $('startup-title').textContent=name?`${name} is loading.`:'One little moment.';
  renderDockTasks(taskListState);
  if(currentPcm)currentPcm.gain.gain.value=preferences.volume;
  if(isSettings){
    for(const key of settingsKeys){const el=$('s-'+key);if(!el)continue;if(el.type==='checkbox')el.checked=!!preferences[key];else el.value=preferences[key];}
    void refreshVoiceProfiles(preferences.voiceReference);
    $('connection-status').textContent=preferences.hasKey?'KEY CONNECTED':'KEY NEEDED';$('api-key').placeholder=preferences.hasKey?'Key saved · enter a new one to replace it':'Paste your DeepSeek API key';
    if(preferences.silent){$('s-voice').disabled=true;$('preview-voice').disabled=true;$('voice-status').textContent='SILENT PREVIEW';}
  }else{
    $('screen-toggle').checked=!!preferences.screenWithChat;document.body.classList.toggle('muted',!preferences.voice);$('mute').textContent=preferences.voice?'♫':'♩';
    if(preferences.silent){$('mute').disabled=true;$('mute').title='Silent preview · no audio';}
    if(preferences.mock){$('screen-toggle').checked=false;$('screen-toggle').disabled=true;$('screen-toggle').closest('label').querySelector('span:nth-of-type(2)').textContent='Silent preview · local reactions';}
  }
}
function errorMessage(message){if(isSettings){$('save-status').textContent=message;$('save-status').classList.add('error-text');}else showBubble(message,'confused','',false);}
function showObsInfo(info){
  diagnostics.obs=info;if(!isSettings)return;
  $('obs-source-url').value=info.url||'';$('copy-obs-url').disabled=!info.url;
  $('obs-source-help').textContent=info.error||(!info.enabled?'Enable this to get your local Browser Source link.':`In OBS: add Browser Source, paste this link, and set ${info.width} × ${info.height}. Transparent character only · ${info.clients} connected. Use Application Audio Capture for the voice.`);
}
let micSending=false,speechGenerating=false;
function setBusy(value){thinking=value;document.body.classList.toggle('busy',value);$('send').disabled=value||micSending;$('look').disabled=value||micSending;if(value)setMood('thinking',45000);}

async function sendChat(text){
  const withScreen=$('screen-toggle').checked;
  pauseDanceForConversation();
  setBusy(true);
  $('speech-note').textContent=withScreen?'Sharing one screenshot':'Thinking';
  try{
    const result=await api.chat({text,withScreen});
    if(result.ok===false)errorMessage(result.error);
  }catch(error){errorMessage(error.message);}
  finally{setBusy(false);}
}

async function prepareAvatarRig(url){
  const loader=new GLTFLoader();loader.register(parser=>new VRMLoaderPlugin(parser));const gltf=await loader.loadAsync(url),model=gltf.userData.vrm;
  if(!model){VRMUtils.deepDispose(gltf.scene);throw new Error('That file did not contain a VRM character.');}
  try{
    VRMUtils.rotateVRM0(model);VRMUtils.removeUnnecessaryVertices(gltf.scene);const group=new THREE.Group();group.add(model.scene);const materials=new Set(),meshes=[];
    model.scene.traverse(obj=>{obj.frustumCulled=false;if(obj.isMesh){meshes.push(obj);for(const material of Array.isArray(obj.material)?obj.material:[obj.material])materials.add(material);}});
    for(const material of materials)if(material.isMToonMaterial){material.matcapFactor?.multiplyScalar(.08);material.parametricRimColorFactor?.multiplyScalar(.25);material.giEqualizationFactor=.5;material.shadingToonyFactor=.55;material.shadingShiftFactor=-.08;material.needsUpdate=true;}
    const node=name=>model.humanoid.getNormalizedBoneNode(name);
    node('leftUpperArm')?.rotation.set(0,0,-1.16);node('rightUpperArm')?.rotation.set(0,0,1.16);node('leftLowerArm')?.rotation.set(0,-.15,.15);node('rightLowerArm')?.rotation.set(0,.15,-.15);
    const bounds=new THREE.Box3().setFromObject(model.scene),controller=new MotionController(model),motions=await controller.load({deferDances:true});
    if(!controller.actions.has('taskWalk'))throw new Error('The walking motion did not load for this look.');
    if(model.lookAt)model.lookAt.autoUpdate=false;
    return {vrm:model,actor:group,poses:controller,headGaze:new HeadGaze(model),handReach:new HandReach(model),height:bounds.max.y-bounds.min.y,minY:bounds.min.y,soleOffset:Math.min(...['leftFoot','rightFoot'].map(name=>node(name).getWorldPosition(new THREE.Vector3()).y))-bounds.min.y,meshes,motions};
  }catch(error){VRMUtils.deepDispose(model.scene);throw error;}
}
function disposeAvatarRig(rig){if(!rig||rig.disposed)return;rig.disposed=true;rig.poses.mixer.stopAllAction();rig.poses.mixer.uncacheRoot(rig.vrm.scene);VRMUtils.deepDispose(rig.vrm.scene);}
function installAvatarRig(rig,{disposePrevious=true}={}){
  const previous=actor?{vrm,actor,poses,headGaze,handReach,height:avatarHeight,minY:avatarMinY,soleOffset,meshes:[...avatarMeshes],motions:diagnostics.motions}:null;
  if(previous){rig.actor.position.copy(actor.position);rig.actor.rotation.copy(actor.rotation);scene.remove(actor);if(disposePrevious)disposeAvatarRig(previous);}
  vrm=rig.vrm;actor=rig.actor;poses=rig.poses;headGaze=rig.headGaze;handReach=rig.handReach;avatarHeight=rig.height;avatarMinY=rig.minY;soleOffset=rig.soleOffset;avatarMeshes.splice(0,avatarMeshes.length,...rig.meshes);scene.add(actor);
  diagnostics.motions=rig.motions;diagnostics.height=avatarHeight;diagnostics.expressionNames=vrm.expressionManager?.expressions.map(x=>x.expressionName)||[];
  return previous;
}
function loadDanceLibrary(){const controller=poses;diagnostics.danceLibraryReady=false;$('dance-toggle').disabled=true;void controller.loadDances().then(loaded=>{if(poses!==controller)return;diagnostics.motions=loaded;diagnostics.danceLibraryReady=true;$('dance-toggle').disabled=false;$('dance-toggle').title='Dance when you choose';}).catch(error=>diagnostics.errors.push(error.message));}
async function setupAvatar(){
  diagnostics.stage='renderer';
  const canvas=$('avatar');scene=new THREE.Scene();
  renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});renderer.setClearColor(0,0);renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NeutralToneMapping;renderer.toneMappingExposure=1;
  interactionShape=new InteractionShape(renderer,rects=>{diagnostics.interactionRegions=rects.length;api.interactionShape(rects);});
  camera=new THREE.OrthographicCamera(-1,1,1,-1,.05,50);scene.add(new THREE.HemisphereLight(0xffeee0,0x716678,.55));
  const key=new THREE.DirectionalLight(0xffe3c8,2.1);key.position.set(-2,3,4);scene.add(key);keyLight=key;const rim=new THREE.DirectionalLight(0xd0c2e8,.22);rim.position.set(1,1,-2);scene.add(rim);rimLight=rim;
  const descriptor=await api.getAvatar();if(!descriptor.exists)throw new Error('Choose a VRM character to get started.');
  diagnostics.stage='avatar';
  installAvatarRig(await prepareAvatarRig(descriptor.url));const height=avatarHeight;
  magicGrip=new MagicGrip(scene);
  diagnostics.danceAudit=motionCatalog.filter(item=>item.dance&&(!item.variation||!item.variation.suffix)).map(item=>{
    const clip=poses.actions.get(item.id)?.getClip(),root=clip?.tracks.find(t=>t.name===bone('hips').name+'.position');
    return {id:item.id,source:item.source,enabled:!!clip,ranges:poses.danceRanges.get(item.id),maxRootX:root?Math.max(...Array.from(root.values).filter((_,i)=>i%3===0).map(Math.abs)):0};
  });
  if(danceIntent.manual)poses.startDance(null,0.6);
  try{const used=JSON.parse(localStorage.getItem('marcy.dancesUsed.v1')||'[]');if(Array.isArray(used))for(const id of used)if(poses.actions.has(id)&&motionCatalog.some(m=>m.id===id&&m.dance))poses.usedDances.add(id);}catch{}
  stool=new THREE.Group();
  const seat=new THREE.Mesh(new THREE.CylinderGeometry(.21,.21,.065,32),new THREE.MeshStandardMaterial({color:0x6c526e,roughness:.95}));
  seat.position.y=poses.seatHeight;seat.scale.z=.8;stool.add(seat);
  for(const x of [-.135,.135])for(const z of [-.10,.10]){
    const leg=new THREE.Mesh(new THREE.CylinderGeometry(.017,.022,Math.max(.1,poses.seatHeight),12),new THREE.MeshStandardMaterial({color:0x342834,roughness:.8}));
    leg.position.set(x,poses.seatHeight/2-.02,z);stool.add(leg);
  }
  stool.position.z=-.035;stool.visible=false;scene.add(stool);
  function fitCamera(){
    const heightPx=Math.min(520*(desktop.scale||1),innerHeight*.72);
    pixelsPerUnit=heightPx/avatarHeight;
    const distance=10;
    camera.left=-innerWidth/pixelsPerUnit/2;camera.right=-camera.left;camera.top=innerHeight/pixelsPerUnit/2;camera.bottom=-camera.top;
    camera.position.set(0,0,distance);camera.lookAt(0,0,0);
    actor.updateWorldMatrix(true,true);
    const reachHeight=Math.min(...['left','right'].map(side=>(bone(side+'UpperArm').getWorldPosition(new THREE.Vector3()).y-actor.position.y-avatarMinY+handReach.reachRange(side).max*.91)*pixelsPerUnit));
    const shoulders=['left','right'].map(side=>bone(side+'UpperArm').getWorldPosition(new THREE.Vector3())),ranges=['left','right'].map(side=>handReach.reachRange(side));
    const layout={width:innerWidth,height:innerHeight,floor:desktop.floor??innerHeight,avatarHeight:heightPx,reachHeight,shoulderHeight:((shoulders[0].y+shoulders[1].y)/2-actor.position.y-avatarMinY)*pixelsPerUnit,shoulderOffset:shoulders[0].distanceTo(shoulders[1])*pixelsPerUnit/2,armMin:Math.max(...ranges.map(r=>r.min))*pixelsPerUnit,armMax:Math.min(...ranges.map(r=>r.max))*pixelsPerUnit};
    if(!walker)walker=new DesktopWalker({...layout,x:Math.min(145,innerWidth*.18)});
    else walker.configure(layout);
    diagnostics.framing={height:avatarHeight,distance,aspect:camera.aspect,pixelsPerUnit,fixed:true};
  }
  if(vrm.lookAt)vrm.lookAt.autoUpdate=false;
  refitCamera=()=>{fitCamera();camera.updateProjectionMatrix();};
  fitCamera();camera.updateProjectionMatrix();
  diagnostics.avatarLoaded=true;diagnostics.height=height;diagnostics.expressionNames=vrm.expressionManager?.expressions.map(x=>x.expressionName)||[];
  diagnostics.materials=[];vrm.scene.traverse(obj=>{if(obj.isMesh)for(const material of Array.isArray(obj.material)?obj.material:[obj.material])diagnostics.materials.push({name:material.name,type:material.type,color:material.color?.getHexString(),map:!!material.map,image:material.map?.image?{width:material.map.image.width,height:material.map.image.height}:null});});
  $('loading').hidden=true;clock=new THREE.Clock();
  new ResizeObserver(()=>{const width=canvas.clientWidth,height=canvas.clientHeight;renderer.setSize(width,height,false);camera.aspect=width/height;fitCamera();camera.updateProjectionMatrix();}).observe(canvas);
  diagnostics.setPose=name=>poses.choose(name);
  diagnostics.previewPose=(name,at)=>{headGaze.restore();poses.preview(name,at);headGaze.apply();stool.visible=poses.posture==='seated';vrm.update(.016);renderer.render(scene,camera);recordBodyPoints();};
  diagnostics.allMotions=()=>motionCatalog.filter(x=>!x.internal);
  diagnostics.resumeAuto=()=>{poses.mixer.timeScale=1;poses.manualUntil=0;poses.pending=null;poses.posture='standing';poses.direct('idle',0);poses.nextReaction=0;poses.nextIdle=elapsed+100;poses.nextRest=elapsed+100;};
  diagnostics.setTelemetry=data=>{telemetry=data;};
  diagnostics.clearPresentation=()=>{expand(false);$('speech').classList.add('hidden');mood='neutral';moodUntil=0;};
  diagnostics.setEmotion=value=>setMood(value,12000);
  diagnostics.walkPreview=(target,id='preview',options={})=>{if(!walker)return false;lastReachId=null;holdSide=null;holdSupportId=null;danceIntent.manual=false;const marker=$('click-target');marker.hidden=false;marker.style.left=`${target.x}px`;marker.style.top=`${target.y}px`;return walker.start({id,target,...options});};
  diagnostics.beginArmCapture=()=>{armCapture={frames:[],keys:new Set()};};
  diagnostics.endArmCapture=()=>{const frames=armCapture?.frames||[];armCapture=null;return frames;};
  diagnostics.releasePreview=()=>walker.release();
  diagnostics.walkState=()=>({...taskState,handError:diagnostics.handError,reachInfo:diagnostics.reachInfo,freeHandState:diagnostics.freeHandState,supportHand:diagnostics.supportHand,gripError:diagnostics.gripError,scrollGesture:diagnostics.scrollGesture});
  diagnostics.cancelWalk=()=>walker?.cancel();
  diagnostics.peekFrom=x=>{danceIntent.manual=false;poses.stopDance();musicMode?.stop();walker.drop(x,walker.floor);poses.choose('edgeLean');};
  diagnostics.desktopLayout=()=>({...desktop});
  const required=['taskWalk','taskRun','taskBend','taskKneel','taskReach','taskLaunch','taskAir','taskLand','taskHang','taskTouch','taskFall'];
  if(required.every(id=>poses.actions.has(id)))await api.desktopReady();
  else throw new Error(`A walking or reaching motion failed to load. Restart ${preferences.name} after restoring the motion files.`);
  diagnostics.stage='ready';animate();
}
function screenWorld(x,y,z=0){
  if(camera.isOrthographicCamera){const p=new THREE.Vector3(x/innerWidth*2-1,1-y/innerHeight*2,0).unproject(camera);p.z=z;return p;}
  const p=new THREE.Vector3(x/innerWidth*2-1,1-y/innerHeight*2,.5).unproject(camera);
  p.sub(camera.position);return p.multiplyScalar((z-camera.position.z)/p.z).add(camera.position);
}
function placeActor(state,dt){
  const p=screenWorld(state.x,state.y);actor.position.set(p.x,p.y-avatarMinY,0);
  const flying=['wall-rise','wall-kick','hop','transfer','fall'].includes(state.phase);
  const travel=state.phase==='wall-kick'?Math.sign(walker.goal.x-state.wallX):state.direction;
  const finalApproach=['hop','wall-kick','transfer'].includes(state.phase)&&state.age/(walker.flight?.duration||1)>.5;
  const facingInput=!!state.target&&(['reach','contact','holding','hop'].includes(state.phase)||state.phase==='anticipate'&&!state.wall||finalApproach);
  const peeking=poses.name==='edgeLean'&&state.phase==='idle';
  const yaw=state.phase==='wall-plant'?(state.wall==='left'?-1:1)*Math.PI/2:facingInput?Math.PI:state.phase==='walk'||state.phase==='stroll'||flying?travel*Math.PI/2:peeking?Math.PI*.28:0;
  const turn=THREE.MathUtils.euclideanModulo(yaw-actor.rotation.y+Math.PI,Math.PI*2)-Math.PI;
  actor.rotation.y+=turn*(1-Math.exp(-12*dt));
  const lean=state.grip?.025*Math.sin((walker.holdTime||0)*2.2):state.phase==='wall-kick'&&state.motion!=='taskTouch'?-travel*.08:0;
  actor.rotation.z=THREE.MathUtils.damp(actor.rotation.z,lean,10,dt);
  actor.updateWorldMatrix(true,true);
  // Physics follows the lowest sole in every phase, avoiding a body pop when
  // a crouched takeoff becomes airborne or when a short jump lands.
  {
    const soles=['leftFoot','rightFoot'].map(name=>{const foot=bone(name).getWorldPosition(new THREE.Vector3());foot.y-=soleOffset;return foot;});
    const sole=soles.sort((a,b)=>a.clone().project(camera).y-b.clone().project(camera).y)[0];
    const projected=(1-sole.clone().project(camera).y)*innerHeight/2;
    actor.position.y+=(projected-state.y)/pixelsPerUnit;actor.updateWorldMatrix(true,true);
  }
  stool.position.set(actor.position.x,actor.position.y,-.035);
  const dock=$('dock'),speech=$('speech');
  const panelWidth=Math.min(330,innerWidth-24),panelX=THREE.MathUtils.clamp(state.x+90,12,innerWidth-panelWidth-12);
  dock.style.left=`${panelX}px`;dock.style.width=`${panelWidth}px`;dock.style.bottom=`${Math.max(12,innerHeight-walker.floor+18)}px`;
  speech.style.left=`${panelX}px`;speech.style.width=`${panelWidth}px`;speech.style.top=`${Math.max(12,walker.floor-walker.avatarHeight-15)}px`;
  const shadow=$('ground-shadow');shadow.style.left=`${state.x}px`;shadow.style.top=`${walker.floor-5}px`;shadow.style.opacity=String(Math.max(.06,.28-(walker.floor-state.y)/1800));
  shadow.style.transform=`translateX(-50%) scale(${Math.max(.45,1-(walker.floor-state.y)/1500)})`;
  diagnostics.desktop={x:state.x,y:state.y,floor:walker.floor,phase:state.phase,kind:state.kind};
}
function bone(name){return vrm?.humanoid?.getNormalizedBoneNode(name);}
function expression(name,value){vrm?.expressionManager?.setValue(name,THREE.MathUtils.clamp(value,0,1));}
function recordBodyPoints(){
  const screenPoint=name=>{const p=bone(name)?.getWorldPosition(new THREE.Vector3()).project(camera);return p?{x:p.x,y:p.y}:null;};
  diagnostics.bodyPoints={head:screenPoint('head'),leftFoot:screenPoint('leftFoot'),rightFoot:screenPoint('rightFoot'),leftHand:screenPoint('leftHand'),rightHand:screenPoint('rightHand')};
  diagnostics.poseWorld=Object.fromEntries(['hips','leftHand','rightHand'].map(name=>{const p=bone(name).getWorldPosition(new THREE.Vector3());return [name,{x:p.x,y:p.y,z:p.z}];}));
}
function spawnMusicSpark(vibe){
  const container=$('music-sparks');if(!container)return;
  const chars=vibe==='chorus'?['💥','✨','✦','✧','★','🔥','♫']:vibe==='rocking'?['♫','✦','★','♪','✧']:['♪','♩','♡','✦'];
  const count=vibe==='chorus'?3:vibe==='rocking'?2:1;
  const rect=$('avatar').getBoundingClientRect();
  for(let i=0;i<count;i++){
    const el=document.createElement('span');el.className='music-spark';
    el.textContent=chars[Math.floor(Math.random()*chars.length)];
    const x=rect.width*(.22+Math.random()*.56);const y=rect.height*(.38+Math.random()*.4);
    el.style.left=`${x}px`;el.style.top=`${y}px`;
    el.style.setProperty('--dx',`${(Math.random()-.5)*60}px`);
    if(vibe==='chorus'){el.style.color=Math.random()>.5?'#ffd255':'#ff5599';el.style.fontSize='18px';}
    else if(vibe==='rocking'){el.style.color=Math.random()>.5?'#e2aaff':'#55eeff';el.style.fontSize='15px';}
    else {el.style.color='#dfcaff';el.style.fontSize='12px';}
    container.appendChild(el);setTimeout(()=>el.remove(),1600);
  }
}
function animate(){
  requestAnimationFrame(animate);if(!vrm)return;
  const animationDt=clock.getDelta(),dt=Math.min(animationDt,.06);elapsed=clock.elapsedTime;diagnostics.frames++;
  const now=performance.now();if(now>moodUntil&&!thinking){mood=baselineMood;$('mood-mark').classList.remove('visible');}
  const typing=!telemetry.paused&&!telemetry.focus?.password&&telemetry.typingReactions!==false&&preferences.typingReactions!==false&&(telemetry.idleMs??9999)<1600&&telemetry.focusAgeMs<2000;
  const burst=Math.max(telemetry.instantWpm||0,telemetry.burstWpm||0);
  energy=typing?THREE.MathUtils.clamp((burst-36)/85,0,1):0;
  visualMood=isUpset(baselineMood)?baselineMood:typing&&burst>=115?'shocked':typing&&burst>=78?'amazed':typing&&burst>=48?'happy':mood;
  document.body.classList.toggle('excited',typing&&burst>=78);
  headGaze.restore();
  handReach.restore();
  const activeUser=(telemetry.idleMs??0)<6000;
  if(activeUser&&walker.phase==='stroll'&&!poses.edgeRequest?.manual){walker.cancel();poses.cancelEdge();}
  const change=wardrobeChange,outfitState=change?.walk.update(animationDt);
  if(outfitState?.event==='hidden')void completeOutfitSwap(change);
  if(outfitState?.event==='done'){wardrobeChange=null;document.body.classList.remove('outfit-changing');walker.x=change.walk.home;walker.y=walker.floor;walker.phase='idle';void api.outfitFinished(change.id);poses.choose(isUpset(baselineMood)?'handsOnHips':'blush');}
  if(outfitState)taskState=outfitState;
  else if(!dragged)taskState=walker.update(animationDt);
  else taskState={x:walker.x,y:walker.y,phase:'drag',motion:'idle',busy:true};
  if(taskState.phase==='idle'&&queuedDesktopAction){walker.start(queuedDesktopAction);queuedDesktopAction=null;taskState=walker.update(0);}
  const userIdle=(telemetry.idleMs??0)>=6000;
  if(taskState.phase==='idle'&&poses.edgeRequest&&!queuedDesktopAction&&!dragged&&(!poses.edgeRequest.manual&&!userIdle?(poses.cancelEdge(),false):true)){
    const edgeX=Math.max(48,walker.avatarHeight*.2);
    if(Math.abs(walker.x-edgeX)>2){walker.strollTo(edgeX);taskState=walker.update(0);}
    else poses.completeEdge();
  }
  const taskBusy=taskState.busy;
  document.body.classList.toggle('desktop-busy',taskBusy);
  const musicInput=performance.now()-lastSpeechEndedAt<900?{playing:false,peak:0}:telemetry.audio;
  const musicState=(musicMode&&!speaking)?musicMode.update(musicInput,dt):{active:false,vibrationLevel:0,danceSpeed:.8,songVibe:'chill',isBeat:false,beatPulse:0};
  danceIntent.observeMusic(!!musicMode?.musicDetected);
  const isDancing=!!diagnostics.danceLibraryReady&&danceIntent.requested(musicState.active)&&canDance({mood:baselineMood,speaking:speaking||audioBusy,thinking,taskBusy,conversationUntil:danceIntent.conversationUntil,now});
  const danceEnergy=musicState.active?musicState.vibrationLevel:0.5;
  const danceIntensity=musicState.active?musicState.vibrationLevel:0.5;
  const danceSpeed=musicState.active?THREE.MathUtils.clamp(musicState.danceSpeed,.8,1.0):1.0;
  const pose=poses.update(Math.min(animationDt,.25),elapsed,{energy,paused:telemetry.paused,mood:visualMood,streakMs:telemetry.typingStreakMs||0,keys:telemetry.streakKeys||0,idleMs:telemetry.idleMs??30000,dancing:isDancing,musicEnergy:danceEnergy,musicIntensity:danceIntensity,musicSpeed:danceSpeed,beatPulse:musicState.beatPulse,isBeat:musicState.isBeat,taskMotion:taskBusy?taskState.motion:null,taskEffort:taskState.effort,taskPhaseDuration:taskState.phaseDuration,taskPhaseProgress:taskState.phaseDuration?taskState.age/taskState.phaseDuration:null,taskFlightProgress:taskState.flightProgress});
  placeActor(taskState,dt);
  if(wasTaskBusy&&!taskBusy){$('click-target').hidden=true;void api.desktopReady();}
  wasTaskBusy=taskBusy;
  const count=$('dance-count');count.textContent=`Dances used: ${pose.dancesUsed} / ${pose.dancesLoaded}`;
  count.title=`${pose.dancesLoaded} loaded variations from 37 original dances${pose.dancing?' · '+pose.label:''}`;
  if(savedDanceCount!==pose.dancesUsed){savedDanceCount=pose.dancesUsed;try{localStorage.setItem('marcy.dancesUsed.v1',JSON.stringify([...poses.usedDances]));}catch{}}
  if(stool)stool.visible=pose.seated;
  if(pose.emotion==='sad'&&!isUpset(baselineMood))visualMood='sad';
  diagnostics.animation={...pose,mood:visualMood,burstWpm:burst,music:musicState,danceIntent:{...danceIntent},danceLibraryReady:!!diagnostics.danceLibraryReady};diagnostics.outfit=wardrobeChange?{id:change.id,phase:change.walk.phase,x:change.walk.x,path:change.outfit.path}:null;
  if(isDancing){
    if(!lastMusicActive){
      lastMusicActive=true;
      $('dance-toggle')?.classList.add('dancing-active');
    }
    $('activity').textContent=musicState.active?(musicState.songVibe==='chorus'?'rocking out with you ✦':musicState.songVibe==='rocking'?'grooving to the beat ♫':'listening to a chill song ♪'):'dancing with you ✦';
    if(rimLight&&keyLight){
      const p=musicState.beatPulse;
      if(musicState.songVibe==='chorus'){rimLight.color.setHex(0xff33aa);rimLight.intensity=.45+p*.7;keyLight.intensity=2.1+p*.6;}
      else if(musicState.songVibe==='rocking'){rimLight.color.setHex(0x33e5ff);rimLight.intensity=.32+p*.4;keyLight.intensity=2.1+p*.3;}
      else {rimLight.color.setHex(0xdfc2e8);rimLight.intensity=.22+p*.15;keyLight.intensity=2.1+p*.1;}
    }
  }else if(lastMusicActive){
    lastMusicActive=false;
    $('dance-toggle')?.classList.remove('dancing-active');
    $('activity').textContent=telemetry.focus?.password?'giving you privacy':telemetry.wpm>65?'watching you fly':telemetry.wpm>15?'in the flow with you':'right here with you';
    if(rimLight){rimLight.color.setHex(0xd0c2e8);rimLight.intensity=.22;}if(keyLight)keyLight.intensity=2.1;
  }
  let tx=.08,ty=.04;
  if(telemetry.target&&telemetry.overlay&&!telemetry.paused&&!telemetry.focus?.password){
    // Map a distant desktop point onto a comfortable head turn from her face.
    const o=telemetry.overlay,rect=$('avatar').getBoundingClientRect();
    const headPoint=bone('head').getWorldPosition(new THREE.Vector3()).project(camera);
    const faceX=o.x+rect.left+(headPoint.x+1)*rect.width*.5,faceY=o.y+rect.top+(1-headPoint.y)*rect.height*.5;
    const isDoing=(telemetry.idleMs??9999)<6000;
    const attention=attentionWeight(telemetry.idleMs??9999,elapsed);
    tx=THREE.MathUtils.clamp((telemetry.target.x-faceX)/(isDoing?360:650),-1,1)*attention;
    ty=THREE.MathUtils.clamp((faceY-telemetry.target.y)/(isDoing?340:600),-.85,.85)*attention;
  }
  if(document.activeElement===$('chat-input')){tx=0;ty=-.3;}
  else if(musicState.active){tx=THREE.MathUtils.clamp(tx+Math.sin(elapsed*.65)*.12,-1,1);ty+=Math.sin(elapsed*.85)*.045;}
  if(pose.peeking&&!taskBusy){tx=.55;ty=-.04;}
  if(taskState.target&&(['reach','contact','holding'].includes(taskState.phase)||taskState.motion==='taskTouch')){
    const headPoint=bone('head').getWorldPosition(new THREE.Vector3()).project(camera);
    tx=THREE.MathUtils.clamp(-((taskState.target.x-(headPoint.x+1)*innerWidth/2)/250),-.8,.8);
    ty=THREE.MathUtils.clamp(((1-headPoint.y)*innerHeight/2-taskState.target.y)/250,-.75,.75);
  }
  const ease=1-Math.exp(-dt*(((telemetry.idleMs??9999)<6000)?7.5:5));gazeX=THREE.MathUtils.lerp(gazeX,tx,ease);gazeY=THREE.MathUtils.lerp(gazeY,ty,ease);
  let tilt=Math.sin(elapsed*.65)*.025;if(visualMood==='confused')tilt+=.17;if(visualMood==='okay')tilt-=.11;
  const head=bone('head');
  const danceNod=musicState.active?Math.sin(elapsed*(musicState.songVibe==='chorus'?12:8))*(musicState.songVibe==='chorus'?.038:.02):(speaking?Math.sin(elapsed*5)*.014:0);
  const jointAngles=headGaze.apply({x:gazeX,y:gazeY,tilt,nod:danceNod});
  if(taskState.phase==='wall-plant'){
    const side=taskState.wall==='left'?'right':'left',edge=taskState.wall==='left'?12:innerWidth-12;
    handReach.pinLimb(side+'Foot',screenWorld(edge,taskState.y-walker.avatarHeight*.12,0),THREE.MathUtils.smoothstep(taskState.age,0,.12));
  }
  const gripPoint=taskState.grip?{x:taskState.grip.x,y:taskState.grip.y}:null;
  const reaching=taskState.target&&(['reach','contact','holding'].includes(taskState.phase)||taskState.motion==='taskTouch');
  if(!reaching||taskState.kind!=='bend'){bendSettle=THREE.MathUtils.damp(bendSettle,0,16,dt);actor.position.y-=bendSettle;actor.updateWorldMatrix(true,true);}
  if(reaching&&lastReachId!==walker.task.id){
    lastReachId=walker.task.id;reachSide=taskState.target.x>=taskState.x?'right':'left';
    if(taskState.grip&&holdSupportId===taskState.grip.supportId&&holdSide)reachSide=holdSide==='left'?'right':'left';
  }
  if(taskState.grip&&holdSupportId!==taskState.grip.supportId){holdSupportId=taskState.grip.supportId;holdSide=reachSide;}
  if(taskState.phase==='holding'&&holdSide){poses.relaxTaskArm(holdSide==='left'?'right':'left');actor.updateWorldMatrix(true,true);}
  const grasp=taskState.phase==='contact'&&reachSide===holdSide?THREE.MathUtils.smoothstep(taskState.age,.045,.30):1;
  if(taskState.grip?.touchX!==undefined){gripPoint.x=THREE.MathUtils.lerp(taskState.grip.touchX,taskState.grip.x,grasp);gripPoint.y=THREE.MathUtils.lerp(taskState.grip.touchY,taskState.grip.y,grasp);}
  if(taskState.grip&&holdSide&&grasp>0){
    const shoulder=bone(holdSide+'UpperArm').getWorldPosition(new THREE.Vector3()),range=handReach.reachRange(holdSide,grasp),target=screenWorld(gripPoint.x,gripPoint.y,shoulder.z),delta=target.sub(shoulder),distance=delta.length();
    const desired=THREE.MathUtils.clamp(distance,range.min*1.05,range.max*.96),correction=THREE.MathUtils.clamp(distance-desired,-avatarHeight*.08,avatarHeight*.08)*grasp;
    actor.position.add(delta.normalize().multiplyScalar(correction));actor.updateWorldMatrix(true,true);
  }
  if(taskState.target&&(['reach','contact','holding'].includes(taskState.phase)||taskState.motion==='taskTouch')){
    const handZ=bone('rightUpperArm').getWorldPosition(new THREE.Vector3()).z;
    const target=screenWorld(taskState.target.x,taskState.target.y,handZ);
    if(taskState.kind==='bend'){
      // Settle the authored crouch lower when needed, keeping its soles planted.
      const feet=['leftFoot','rightFoot'].map(name=>{
        const p=bone(name).getWorldPosition(new THREE.Vector3()),projected=p.clone().project(camera);
        const ankleY=walker.floor-soleOffset*pixelsPerUnit;
        return [name,screenWorld((projected.x+1)*innerWidth/2,ankleY,p.z)];
      });
      const side=reachSide;
      const upper=bone(side+'UpperArm').getWorldPosition(new THREE.Vector3()),lower=bone(side+'LowerArm').getWorldPosition(new THREE.Vector3()),hand=bone(side+'Hand').getWorldPosition(new THREE.Vector3());
      const reach=handReach.reachRange(side).max*.96;
      const horizontal=(upper.x-target.x)**2;
      const desiredY=target.y+Math.sqrt(Math.max(.005,reach*reach-horizontal));
      // Taskbar controls sit below the soles. Allow the crouch to finish lowering
      // the shoulder so the wrist and extended finger can both reach the pixel.
      const hip=bone('hips').getWorldPosition(new THREE.Vector3()),floorY=screenWorld(taskState.x,walker.floor).y;
      const safeLowering=Math.max(0,hip.y-floorY-avatarHeight*.09);
      const wanted=THREE.MathUtils.clamp(upper.y-desiredY,0,Math.min(avatarHeight*.20,safeLowering))*taskState.reachProgress;
      const settle=bendSettle=THREE.MathUtils.damp(bendSettle,wanted,16,dt);
      actor.position.y-=settle;actor.updateWorldMatrix(true,true);
      for(const [name,position] of feet)handReach.pinLimb(name,position);
    }
    if(taskState.y<walker.floor-5&&taskState.phase!=='holding'&&!(taskState.grip&&reachSide===holdSide&&grasp>0)){
      // Settle only on the final approach, using the complete fingertip reach.
      // Keep a little elbow bend without dragging the jumping body to the hand.
      const shoulder=bone(reachSide+'UpperArm').getWorldPosition(new THREE.Vector3()),range=handReach.reachRange(reachSide),delta=target.clone().sub(shoulder),distance=delta.length();
      const desired=THREE.MathUtils.clamp(distance,range.min*1.05,range.max*.96);
      const correction=THREE.MathUtils.clamp(distance-desired,-avatarHeight*.06,avatarHeight*.06)*taskState.reachProgress;
      actor.position.add(delta.normalize().multiplyScalar(correction));actor.updateWorldMatrix(true,true);
    }
    // One steady fingertip touch; the native action focuses and types at contact.
    let touchWeight=taskState.reachProgress;
    if(taskState.phase==='holding'&&!taskState.typing)touchWeight=0;
    else if(taskState.phase==='contact'&&reachSide===holdSide&&taskState.grip&&taskState.age>.045)touchWeight=0;
    else if(taskState.phase==='contact')touchWeight=1-THREE.MathUtils.smoothstep(taskState.age,.045,walker.holdAfterContact?.28:.095);
    const solveError=touchWeight>.005?handReach.aim(target,touchWeight,reachSide):null;
    diagnostics.freeHandState=touchWeight>.005?'touching':'relaxed';
    const a=bone(reachSide+'UpperArm').getWorldPosition(new THREE.Vector3()),b=bone(reachSide+'LowerArm').getWorldPosition(new THREE.Vector3()),c=bone(reachSide+'Hand').getWorldPosition(new THREE.Vector3());
    diagnostics.reachInfo={side:reachSide,length:a.distanceTo(b)+b.distanceTo(c),distance:a.distanceTo(target),solveError,shoulder:a.toArray(),wrist:c.toArray(),target:target.toArray(),actor:actor.position.toArray()};
    diagnostics.handError=Infinity;
    if(touchWeight>.995){const tip=(handReach.tip||bone(handReach.handName).getWorldPosition(new THREE.Vector3())).clone().project(camera);diagnostics.handError=Math.hypot((tip.x+1)*innerWidth/2-taskState.target.x,(1-tip.y)*innerHeight/2-taskState.target.y);}
  }
  if(taskState.grip&&holdSide){
    // The hand that first touched becomes the one holding on. A later touch
    // uses her free hand; both hands never click the same control together.
    const touching=reachSide===holdSide&&taskState.phase==='contact'&&taskState.age<=.045;
    if(!touching){
      const z=bone(holdSide+'UpperArm').getWorldPosition(new THREE.Vector3()).z;
      handReach.hold(screenWorld(gripPoint.x,gripPoint.y,z),1,holdSide,grasp);
      const held=handReach.holdPoint.clone().project(camera);diagnostics.supportHand=holdSide;
      diagnostics.gripError=Math.hypot((held.x+1)*innerWidth/2-gripPoint.x,(1-held.y)*innerHeight/2-gripPoint.y);
    }
  }
  if(scrollGesture&&walker.task?.id===scrollGesture.id&&taskState.busy){
    const stroke=scrollGesture.update(animationDt);diagnostics.scrollGesture={...stroke,sent:scrollGesture.sent};
    if(stroke.weight>.005){
      const shoulder=bone(stroke.side+'UpperArm').getWorldPosition(new THREE.Vector3());
      const target=screenWorld(stroke.target.x,stroke.target.y,shoulder.z);
      if(stroke.weight>.99){
        const range=handReach.reachRange(stroke.side),delta=target.clone().sub(shoulder),distance=delta.length(),desired=THREE.MathUtils.clamp(distance,range.min*1.05,range.max*.96);
        actor.position.add(delta.normalize().multiplyScalar(THREE.MathUtils.clamp(distance-desired,-avatarHeight*.06,avatarHeight*.06)));actor.updateWorldMatrix(true,true);
        if(taskState.grip&&holdSide){const z=bone(holdSide+'UpperArm').getWorldPosition(new THREE.Vector3()).z;handReach.hold(screenWorld(gripPoint.x,gripPoint.y,z),1,holdSide,grasp);}
      }
      handReach.aim(target,stroke.weight,stroke.side);
      const tip=handReach.tip.clone().project(camera),error=Math.hypot((tip.x+1)*innerWidth/2-stroke.target.x,(1-tip.y)*innerHeight/2-stroke.target.y);diagnostics.scrollGesture.error=error;
      if(stroke.ready&&stroke.weight>.99&&error<5){scrollGesture.sent=true;diagnostics.scrollGesture.sent=true;void api.desktopContact(scrollGesture.id);}
    }
    if(stroke.done&&!scrollGesture.sent){scrollGesture.sent=true;void api.cancelDesktop('reach');errorMessage('I could not reach that scroll point.');}
  }else if(scrollGesture){scrollGesture=null;diagnostics.scrollGesture=null;}
  magicGrip.update(taskState,elapsed,screenWorld,gripPoint);
  const happy=['happy','amazed'].includes(visualMood)?1:0,shock=visualMood==='shocked'?1:0;
  if(elapsed>nextBlink){blinkAt=elapsed;nextBlink=elapsed+2.8+Math.random()*4;}
  const blinkPhase=elapsed-blinkAt;const blink=blinkPhase<.17?Math.sin(blinkPhase/.17*Math.PI):0;
  let measured=0;
  if(analyser&&speaking){const data=new Uint8Array(analyser.fftSize);analyser.getByteTimeDomainData(data);let sum=0;for(const n of data)sum+=((n-128)/128)**2;measured=Math.min(1,Math.sqrt(sum/data.length)*5);}
  else if(speaking)measured=.22+Math.max(0,Math.sin(elapsed*17))*.34;
  mouth=THREE.MathUtils.lerp(mouth,measured,1-Math.exp(-dt*17));
  if(isDancing){
    expression('happy',musicState.songVibe==='chorus'?.18:.1);expression('surprised',0);expression('relaxed',0);expression('sad',0);expression('angry',0);
    expression('blinkLeft',0);expression('blinkRight',0);expression('blink',blink);
    expression('aa',mouth);expression('oh',0);expression('ee',0);expression('ih',0);expression('ou',0);
  }else{
    expression('happy',happy*(speaking?.18:.48));expression('surprised',shock*.8+(visualMood==='amazed'?.28:0));expression('relaxed',visualMood==='soft'?.22:visualMood==='okay'?.2:0);expression('sad',visualMood==='sad'?.55:visualMood==='confused'?.26:0);expression('angry',visualMood==='angry'?.6:0);expression('blink',blink);expression('aa',mouth);expression('oh',shock&&!speaking?.24:0);
  }
  if(vrm.lookAt){vrm.lookAt.yaw=gazeX*(((telemetry.idleMs??9999)<6000)?20:16);vrm.lookAt.pitch=-gazeY*(((telemetry.idleMs??9999)<6000)?14:12);}
  diagnostics.gaze={x:gazeX,y:gazeY,joints:jointAngles,source:telemetry.target?.source};
  vrm.update(dt);renderer.render(scene,camera);
  if(!booting)obsExporter.capture(renderer.domElement,performance.now(),innerWidth,innerHeight);
  if(armCapture){
    const flight=taskState.flightProgress,phase=taskState.phase,key=flight!=null?`${phase}-${Math.floor(flight*5)}`:phase==='holding'?`holding-${Math.min(2,Math.floor(taskState.age))}`:phase;
    if(!armCapture.keys.has(key)&&['anticipate','wall-plant','hop','wall-kick','reach','contact','holding','fall'].includes(phase)){
      armCapture.keys.add(key);
      const arms=Object.fromEntries(['left','right'].map(side=>{const points=['UpperArm','LowerArm','Hand'].map(part=>bone(side+part).getWorldPosition(new THREE.Vector3()));const bend=Math.acos(THREE.MathUtils.clamp(points[1].clone().sub(points[0]).normalize().dot(points[2].clone().sub(points[1]).normalize()),-1,1));return [side,{bend:bend*180/Math.PI,points:points.map(p=>{p.project(camera);return{x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2};})}];}));
      armCapture.frames.push({key,phase,flight,reachProgress:taskState.reachProgress,effort:taskState.effort,supportHand:taskState.grip?holdSide:null,reachSide,gripError:diagnostics.gripError,handError:diagnostics.handError,target:taskState.target,body:{x:taskState.x,y:taskState.y},arms,image:renderer.domElement.toDataURL('image/png')});
    }
  }
  const interactionPoints=['head','hips','leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm','leftHand','rightHand','leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg','leftFoot','rightFoot'].map(name=>{
    const p=bone(name).getWorldPosition(new THREE.Vector3()).project(camera);return {x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2};
  });
  if(taskState.target)interactionPoints.push(taskState.target);
  for(const p of magicGrip.history){const s=p.clone().project(camera);interactionPoints.push({x:(s.x+1)*innerWidth/2,y:(1-s.y)*innerHeight/2});}
  if(!booting)interactionShape.update(interactionPoints,taskState,[$('dock'),$('speech'),$('task-dock'),$('task-status'),$('click-target')]);
  if(taskState.contact){
    diagnostics.lastContact={...taskState.contact,error:diagnostics.handError,preview:taskState.contact.id==='preview'};
    if(taskState.contact.id!=='preview'){
      if(diagnostics.handError<5&&taskState.inputKind==='scroll')scrollGesture=new ScrollGesture({id:taskState.contact.id,target:taskState.target,amount:taskState.scrollAmount,avatarHeight:walker.avatarHeight,side:taskState.grip?(holdSide==='left'?'right':'left'):reachSide});
      else if(diagnostics.handError<5)void api.desktopContact(taskState.contact.id);
      else {void api.cancelDesktop('reach');errorMessage('I could not reach that point. Click cancelled.');}
    }
  }
  if(diagnostics.frames%5===0)recordBodyPoints();
}

function stopAudio({keepFiller=false,keepSpeech=false,keepQueue=false}={}){
  if(audioBusy&&(keepSpeech||keepFiller&&playingItem?.filler)){if(!keepQueue){audioQueue=[];for(const id of speechStreams.keys())if(id!==playingItem?.streamId)speechStreams.delete(id);}return;}
  currentPcm?.stop();currentPcm=null;speechStreams.clear();
  playbackEpoch++;audioQueue=[];audioBusy=false;if(audio){audio.pause();audio.src='';audio=null;}window.speechSynthesis.cancel();systemUtterance=null;speaking=false;analyser=null;mouth=0;
  lastSpeechEndedAt=performance.now();
  playingItem=null;
}
async function playNext(){
  if(audioBusy||!audioQueue.length||!preferences.voice||poses?.dancing||danceIntent.manual){if(poses?.dancing||danceIntent.manual)audioQueue=[];return;}
  const item=audioQueue.shift();playingItem=item;audioBusy=true;const epoch=playbackEpoch;speaking=true;
  if(item.text&&!item.filler)showBubble(item.text,item.emotion||'happy','',false);
  if(item.streamId){
    try{
      audioContext??=new AudioContext();await audioContext.resume();if(epoch!==playbackEpoch)return;
      (diagnostics.speechPlayback??=[]).push({id:item.streamId,phase:'start',at:performance.now()});
      analyser=audioContext.createAnalyser();analyser.fftSize=256;
      currentPcm=item.pcm=new PcmSpeech(audioContext,{volume:preferences.volume,analyser,onDone:()=>{speechStreams.delete(item.streamId);if(epoch!==playbackEpoch)return;(diagnostics.speechPlayback??=[]).push({id:item.streamId,phase:'end',at:performance.now()});lastSpeechEndedAt=performance.now();currentPcm=null;playingItem=null;speaking=false;audioBusy=false;analyser=null;playNext();}});
      for(const chunk of item.chunks.splice(0))item.pcm.push(chunk.data,chunk.sampleRate);
      if(item.done)item.pcm.end();
    }catch(error){speechStreams.delete(item.streamId);if(epoch===playbackEpoch){playingItem=null;speaking=false;audioBusy=false;diagnostics.errors.push('Speech stream: '+error.message);playNext();}}
    return;
  }
  if(item.engine==='system'){
    const u=new SpeechSynthesisUtterance(item.text);systemUtterance=u;
    const voices=window.speechSynthesis.getVoices();
    const femaleVoice=voices.find(v=>/zira|aria|jenny|samantha|female|eva|hazel|susan|catherine|linda|heera|ayumi|haruka|sayaka/i.test(v.name));
    if(!femaleVoice){
      console.warn('No female system voice found. Staying silent to prevent male voice playback.');
      lastSpeechEndedAt=performance.now();playingItem=null;speaking=false;audioBusy=false;playNext();return;
    }
    u.voice=femaleVoice;u.rate=1.04;u.pitch=1.18;u.volume=preferences.volume;
    const done=()=>{if(epoch!==playbackEpoch)return;lastSpeechEndedAt=performance.now();playingItem=null;speaking=false;audioBusy=false;playNext();};u.onend=done;u.onerror=done;window.speechSynthesis.speak(u);return;
  }
  try{
    const bytes=Uint8Array.from(atob(item.data),x=>x.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
    audio=new Audio(url);audio.volume=preferences.volume;
    audioContext??=new AudioContext();await audioContext.resume();const source=audioContext.createMediaElementSource(audio);analyser=audioContext.createAnalyser();analyser.fftSize=256;source.connect(analyser);analyser.connect(audioContext.destination);
    const done=()=>{URL.revokeObjectURL(url);if(epoch!==playbackEpoch)return;lastSpeechEndedAt=performance.now();playingItem=null;speaking=false;audioBusy=false;analyser=null;playNext();};audio.onended=done;audio.onerror=done;await audio.play();
  }catch(error){if(epoch===playbackEpoch){speaking=false;audioBusy=false;}diagnostics.errors.push('Audio: '+error.message);playNext();}
}
function bindOverlay(){
  document.addEventListener('mousemove',event=>{
    if(event.target.closest('#task-status')){api.hit(true,true);return;}
    if(dragGesture){if(Math.hypot(event.screenX-dragGesture.x,event.screenY-dragGesture.y)>4){dragGesture.moved=true;dragged=true;walker.x=dragGesture.actorX+event.screenX-dragGesture.x;walker.y=Math.min(walker.floor,dragGesture.actorY+event.screenY-dragGesture.y);}return;}
    if(taskState?.busy){api.hit(false);return;}
    const bottom=walker&&Math.abs(event.clientX-walker.x)<95&&Math.abs(event.clientY-walker.floor)<50;
    const overPanel=!!event.target.closest('.dock')&&$('dock').classList.contains('expanded');
    const hit=overPanel||bottom||!!event.target.closest('.speech:not(.hidden)')||avatarHit(event.clientX,event.clientY);
    api.hit(hit||document.activeElement===$('chat-input'));
    if((bottom||overPanel)&&!hover){hover=true;clearTimeout(leaveTimer);expand(true);}
    else if(!bottom&&!overPanel&&hover){hover=false;leaveTimer=setTimeout(()=>expand(false),800);}
  });
  document.addEventListener('mouseleave',()=>{hover=false;leaveTimer=setTimeout(()=>expand(false),700);api.hit(document.activeElement===$('chat-input'));});
  document.addEventListener('pointerdown',event=>{if(taskState?.busy||!walker||event.button!==0||event.target.closest('.dock,.speech,#task-status')||!avatarHit(event.clientX,event.clientY))return;dragGesture={x:event.screenX,y:event.screenY,actorX:walker.x,actorY:walker.y,moved:false};document.documentElement.setPointerCapture(event.pointerId);});
  const endDrag=event=>{if(!dragGesture)return;const moved=dragGesture.moved;dragGesture=null;dragged=false;if(document.documentElement.hasPointerCapture(event.pointerId))document.documentElement.releasePointerCapture(event.pointerId);if(moved)walker.drop(walker.x,walker.y);else interact();};
  document.addEventListener('pointerup',endDrag);document.addEventListener('pointercancel',endDrag);
  document.addEventListener('contextmenu',event=>{event.preventDefault();api.action('menu');});
  $('chat-input').addEventListener('focus',()=>{pinned=true;expand(true);api.hit(true);});
  $('chat-input').addEventListener('blur',()=>{pinned=false;if(!hover)expand(false);});
  $('chat-input').addEventListener('keydown',e=>{if(e.key==='Escape'){pinned=false;$('chat-input').blur();expand(false);api.hit(false);}});
  $('chat-form').addEventListener('submit',e=>{
    e.preventDefault();
    const text=$('chat-input').value.trim();
    if(!text||thinking||micSending)return;
    $('chat-input').value='';
    void sendChat(text);
  });
  const mic=$('microphone');
  let listening=null;
  function showMicStatus(status){
    if($('mic-status').textContent!==status)$('mic-status').textContent=status;
    mic.classList.toggle('recording',status==='Hearing you');
  }
  function stopListening(){
    const session=listening;
    listening=null;
    session?.close?.();
    mic.setAttribute('aria-pressed','false');
    showMicStatus('');
    void api.stopMic().catch(()=>{});
  }
  mic.onclick=async()=>{
    if(listening){stopListening();return;}
    const session={detector:new SpeechDetector()};
    listening=session;
    mic.setAttribute('aria-pressed','true');
    showMicStatus('Starting mic');
    try{
      const ready=await api.prepareMic();
      if(listening!==session)return;
      if(!ready.ok)throw new Error(ready.error);
      session.close=await listenToMicrophone(frame=>{
        if(listening!==session||micSending)return;
        if(thinking||speechGenerating||audioBusy||performance.now()-lastSpeechEndedAt<350){
          session.detector.reset();
          showMicStatus('Mic paused');
          return;
        }
        const pcm=session.detector.push(frame);
        if(pcm){
          micSending=true;
          setBusy(thinking);
          showMicStatus('Transcribing');
          void submitSpeech(session,pcm);
        }else{
          showMicStatus(session.detector.recording?'Hearing you':'Listening');
        }
      },()=>{
        if(listening!==session)return;
        stopListening();
        errorMessage('The microphone disconnected.');
      });
      if(listening!==session)session.close();
    }catch(error){
      if(listening!==session)return;
      stopListening();
      errorMessage(error.name==='NotAllowedError'?'Allow microphone access in Windows settings and try again.':error.message);
    }
  };
  async function submitSpeech(session,pcm){
    try{
      const result=await api.transcribeMic(pcm);
      if(listening!==session)return;
      if(!result.ok)throw new Error(result.error);
      if(result.text){
        showMicStatus('Mic paused');
        await sendChat(result.text);
      }
    }catch(error){
      if(listening===session){
        stopListening();
        errorMessage(error.message);
      }
    }finally{
      micSending=false;
      setBusy(thinking);
    }
  }
  window.addEventListener('pagehide',stopListening,{once:true});
  $('look').onclick=async()=>{if(thinking||micSending)return;pauseDanceForConversation();setBusy(true);$('speech-note').textContent='Sharing one screenshot';try{await api.look();}catch(error){errorMessage(error.message);}finally{setBusy(false);}};
  $('settings-button').onclick=()=>api.openSettings();$('mute').onclick=()=>api.action('mute');$('pause').onclick=()=>api.action('pause');$('stop').onclick=()=>{api.action('stop');stopAudio();$('speech').classList.add('hidden');};
  $('task-stop').onclick=()=>api.action('stop');
  $('pose').onclick=interact;
  $('dance-toggle')?.addEventListener('click',()=>{
    if(!diagnostics.danceLibraryReady)return;
    if(isUpset(baselineMood)){setMood(baselineMood,5000);return;}
    danceIntent.toggle(!!poses?.dancing,performance.now());
    if(!danceIntent.manual&&poses?.dancing)poses.stopDance();
    else if(danceIntent.manual&&!poses?.dancing){stopAudio();$('speech').classList.add('hidden');poses?.startDance(null,0.6);}
    $('dance-toggle')?.classList.toggle('dancing-active',danceIntent.manual);
  });
  document.addEventListener('dragover',e=>e.preventDefault());
  document.addEventListener('drop',async e=>{
    e.preventDefault();
    const file=e.dataTransfer?.files?.[0];
    if(file&&(/audio/i.test(file.type)||/\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(file.name))){
      showBubble(`Playing ${file.name.replace(/\.[^/.]+$/, '')}! ♫`,'happy');
      try{danceIntent.musicPaused=false;await musicMode?.playFile(file);}catch{errorMessage('I could not play that audio file. Try an MP3 or WAV.');}
    }
  });
}
function interact(){
  diagnostics.interactionCount=(diagnostics.interactionCount||0)+1;
  if(poses?.dancing){
    poses.nextDanceRoutine();
    spawnMusicSpark('chorus');
    return;
  }
  if(isUpset(baselineMood))poses?.choose(baselineMood==='sad'?'sad':'handsOnHips');else poses?.interact();
  void api.tap();
}
function pauseDanceForConversation(){danceIntent.conversation(performance.now());poses?.stopDance();poses?.cancelEdge();}
function avatarHit(x,y){
  if(!vrm||!camera)return false;
  const rect=$('avatar').getBoundingClientRect();if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom)return false;
  pointer.set((x-rect.left)/rect.width*2-1,-(y-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);
  return raycaster.intersectObjects(avatarMeshes,false).length>0;
}
async function refreshVoiceProfiles(selected){
  const engine=$('s-voiceEngine')?.value||preferences.voiceEngine||'phonon';
  const refEl=$('s-voiceReference');
  if(!refEl)return;
  try{
    const voices=await api.listVoices(engine);
    refEl.innerHTML='';
    const activeRef=selected||preferences.voiceReference||(engine==='phonon'?'Zoey':'alba');
    for(const v of voices){
      const opt=document.createElement('option');
      opt.value=v.id;
      opt.textContent=v.name+(v.description?' · '+v.description:'');
      if(v.id===activeRef)opt.selected=true;
      refEl.appendChild(opt);
    }
    if(activeRef&&![...refEl.options].some(o=>o.value===activeRef)){
      const opt=document.createElement('option');
      opt.value=activeRef;opt.textContent=activeRef;opt.selected=true;
      refEl.appendChild(opt);
    }
  }catch(e){console.warn('Could not list voices:',e);}
}
function bindSettings(){
  void api.getTasks().then(renderTasks);
  $('s-tasksEnabled').onchange=()=>api.saveSettings({tasksEnabled:$('s-tasksEnabled').checked});
  $('task-form').onsubmit=async event=>{event.preventDefault();const result=await api.manageTask({operation:'add_task',title:$('task-title').value,workApp:$('task-work-app').value,...($('task-due-at').value?{dueAt:new Date($('task-due-at').value).toISOString()}:{})});if(result.ok){$('task-title').value='';$('task-work-app').value='';$('task-due-at').value='';renderTasks(result.tasks);}else $('tasks-status').textContent=result.error;};
  $('pause-focus').onclick=async()=>{const result=await api.manageTask({operation:'pause_focus'});if(result.ok)renderTasks(result.tasks);};
  for(const key of ['focusGuard','focusGuardMinutes','focusGuardMode'])$('s-'+key).onchange=async()=>{await api.saveSettings({focusGuard:$('s-focusGuard').checked,focusGuardMinutes:Number($('s-focusGuardMinutes').value),focusGuardMode:$('s-focusGuardMode').value});$('tasks-status').textContent=$('s-focusGuard').checked?'Focus companion is on for your active task.':'Focus companion is off.';};
  void api.appInfo().then(info=>{$('app-version').textContent=`Vtomo ${info.version}`;});
  $('open-models-folder').onclick=()=>api.openModelsFolder();
  void api.getMemories().then(renderMemories);
  $('memory-form').onsubmit=async event=>{event.preventDefault();const text=$('memory-input').value.trim();if(!text)return;const result=await api.addMemory(text);if(result.ok){$('memory-input').value='';renderMemories(result.memories);}else $('memory-status').textContent=result.error;};
  $('s-autoAnalyzeModels').onchange=async()=>{await api.saveSettings({autoAnalyzeModels:$('s-autoAnalyzeModels').checked});$('model-analysis-status').textContent=$('s-autoAnalyzeModels').checked?'Watching your models folder. New looks will be described automatically.':'Automatic descriptions are off.';};
  $('save-settings').onclick=async()=>{try{const patch={};for(const key of settingsKeys){const el=$('s-'+key);patch[key]=el.type==='checkbox'?el.checked:el.type==='range'||key==='ambientMinutes'?Number(el.value):el.value;}await api.saveSettings(patch);$('save-status').classList.remove('error-text');$('save-status').textContent=`${preferences.name}’s preferences are saved.`;}catch(error){errorMessage(error.message);}};
  $('save-key').onclick=async()=>{const value=$('api-key').value;if(!value)return;const result=await api.setKey(value);if(result.ok){$('api-key').value='';$('save-status').textContent='Key encrypted and saved.';}};
  $('s-obsEnabled').onchange=async()=>{await api.saveSettings({obsEnabled:$('s-obsEnabled').checked});showObsInfo(await api.obsInfo());};
  $('copy-obs-url').onclick=async()=>{const result=await api.copyObsUrl();if(result.ok){showObsInfo(result);$('save-status').textContent='OBS Browser Source link copied.';}else errorMessage(result.error);};
  void api.obsInfo().then(showObsInfo);
  $('s-voiceEngine').onchange=async()=>{
    await refreshVoiceProfiles($('s-voiceReference')?.value);
    await api.saveSettings({voiceEngine:$('s-voiceEngine').value,voiceReference:$('s-voiceReference')?.value});
  };
  if($('s-voiceReference'))$('s-voiceReference').onchange=()=>api.saveSettings({voiceReference:$('s-voiceReference').value});
  if($('s-studioWarmth'))$('s-studioWarmth').onchange=()=>api.saveSettings({studioWarmth:$('s-studioWarmth').checked});

  let selectedVoiceAudioBase64=null,selectedVoiceFilename='';
  $('btn-pick-voice-file')?.addEventListener('click',()=>$('custom-voice-file')?.click());
  $('custom-voice-file')?.addEventListener('change',e=>{
    const file=e.target.files?.[0];
    if(!file)return;
    selectedVoiceFilename=file.name;
    $('custom-voice-file-label').textContent=file.name;
    if(!$('custom-voice-name').value.trim())$('custom-voice-name').value=file.name.replace(/\.[^/.]+$/,'').replace(/[_\-]/g,' ');
    const reader=new FileReader();
    reader.onload=()=>{selectedVoiceAudioBase64=reader.result.split(',')[1];};
    reader.readAsDataURL(file);
  });
  $('btn-save-custom-voice')?.addEventListener('click',async()=>{
    const name=$('custom-voice-name').value.trim();
    const transcript=$('custom-voice-transcript').value.trim();
    const statusEl=$('custom-voice-status');
    if(!selectedVoiceAudioBase64){statusEl.textContent='Choose an audio file first.';return;}
    statusEl.textContent='Saving custom voice…';
    try{
      const res=await api.uploadCustomVoice({name:name||'Custom Voice',audioBase64:selectedVoiceAudioBase64,filename:selectedVoiceFilename,transcript});
      if(res){
        statusEl.textContent=`Saved "${res.name}"! Set as active voice.`;
        await refreshVoiceProfiles(res.id||res.audioPath);
        await api.saveSettings({voiceReference:res.id||res.audioPath});
      }
    }catch(err){statusEl.textContent='Error: '+err.message;}
  });

  $('preview-voice').onclick=async()=>{
    await api.saveSettings({
      voice:true,
      voiceEngine:$('s-voiceEngine').value,
      voiceStyle:$('s-voiceStyle').value,
      voiceReference:$('s-voiceReference')?.value||'Zoey',
      studioWarmth:$('s-studioWarmth')?.checked??true,
      volume:Number($('s-volume').value)
    });
    await api.voicePreview();
    $('save-status').textContent='Preparing a little hello…';
  };
  $('import-avatar').onclick=async()=>{const result=await api.uploadModel();if(result.ok&&!result.canceled)await refreshSettingsModels(result.paths[0]);};$('clear-chat').onclick=()=>{api.action('clear');$('save-status').textContent='Conversation cleared.';};$('hide-companion').onclick=()=>api.action('hide');$('quit').onclick=()=>api.action('quit');
}
async function refreshSettingsModels(selected){
  const list=await api.listModels();
  const choose=async model=>{
    selectedSettingsModel=model.path;$('character-description').textContent=model.appearance||'Describing this look…';$('s-outfit-name').value=model.name;$('s-outfit-notes').value=model.description;
    renderModelGrid($('settings-models'),list,model.path,choose);$('settings-model-preview').hidden=false;settingsPreview??=new CharacterPreview($('settings-avatar'),$('settings-preview-status'));$('use-model').disabled=true;
    try{await settingsPreview.load(model);if(selectedSettingsModel!==model.path)return;$('use-model').disabled=!!model.active;$('use-model').textContent=model.active?'Wearing this model':'Use this model ↗';$('use-model').onclick=async()=>{const result=await api.selectModel(model.path);if(!result.ok)errorMessage(result.error);else{$('save-status').textContent='Her new look is loading.';await refreshSettingsModels();}};
      $('save-outfit').onclick=async()=>{const result=await api.updateModel({path:model.path,name:$('s-outfit-name').value,description:$('s-outfit-notes').value});if(!result.ok)errorMessage(result.error);else{$('save-status').textContent='Outfit details saved. You can ask for it by name.';await refreshSettingsModels(model.path);}};
      if(!model.appearance){const result=await api.describeModel({path:model.path,portrait:settingsPreview.portrait()});if(selectedSettingsModel===model.path)$('character-description').textContent=result.ok?result.model.appearance:result.error;}
    }catch(error){if(selectedSettingsModel===model.path)errorMessage(error.message);}
  };
  selected=selected||selectedSettingsModel||preferences.avatarPath;
  renderModelGrid($('settings-models'),list,selected,choose);if(selected){const model=list.find(m=>m.path===selected);if(model)await choose(model);}
}
async function completeOutfitSwap(change){
  if(change.swapping)return;change.swapping=true;
  try{
    const hidden=await api.outfitHidden(change.id),hiddenAt=performance.now();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(change.cancelled){change.walk.return();return;}
    change.prepared=prepareAvatarRig('marcy://app/model-preview?file='+encodeURIComponent(change.outfit.path)).then(rig=>({rig}),error=>({error}));
    const prepared=await change.prepared;if(prepared.error)throw prepared.error;
    if(wardrobeChange!==change||change.cancelled){disposeAvatarRig(prepared.rig);change.walk.return();return;}
    prepared.rig.motions=await prepared.rig.poses.loadDances();
    if(change.cancelled){disposeAvatarRig(prepared.rig);change.walk.return();return;}
    await renderer.compileAsync(prepared.rig.actor,camera,scene);
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,(hidden.minHiddenMs||1800)-(performance.now()-hiddenAt))));
    if(change.cancelled){disposeAvatarRig(prepared.rig);change.walk.return();return;}
    change.installed=prepared.rig;change.previous=installAvatarRig(prepared.rig,{disposePrevious:false});refitCamera?.();
    const result=await api.outfitSwapped({id:change.id,portrait:renderCharacterPortrait()});if(!result.ok)throw new Error(result.error);
    change.committed=true;disposeAvatarRig(change.previous);change.previous=null;diagnostics.avatarPath=change.outfit.path;loadDanceLibrary();
    change.walk.return();
  }catch(error){
    if(change.previous&&!change.committed){installAvatarRig(change.previous);change.previous=null;refitCamera?.();loadDanceLibrary();}
    else if(!change.installed&&change.prepared)void change.prepared.then(({rig})=>disposeAvatarRig(rig));
    void api.outfitFailed({id:change.id,message:error.message});if(wardrobeChange===change){change.cancelled=true;change.walk.return();}errorMessage(error.message);
  }
}
api.on('outfit-change',data=>{
  if(isSettings)return;
  if(data.phase==='start'){
    if(wardrobeChange||!walker){void api.outfitFailed({id:data.id,message:'Her character is not ready to change.'});return;}
    pauseDanceForConversation();walker.cancel();walker.phase='idle';walker.y=walker.floor;
    wardrobeChange={id:data.id,outfit:data.outfit,prepared:null,walk:new WardrobeWalk({width:innerWidth,floor:walker.floor,avatarHeight:walker.avatarHeight,x:walker.x})};
    document.body.classList.add('outfit-changing');
  }else if(data.phase==='cancel'&&wardrobeChange?.id===data.id){const change=wardrobeChange;change.cancelled=true;if(!change.swapping||change.committed)change.walk.return();if(data.message)errorMessage(data.message);}
});
function renderTasks(state){
  taskListState=state;$('task-daily-summary').textContent=`Today: ${state.daily.completed} completed · ${state.daily.due} still due · ${state.daily.overdue} overdue`;
  const container=$('task-list');container.replaceChildren();
  if(!state.items.length){const empty=document.createElement('p');empty.className='help';empty.textContent='No tasks yet. “I’m working on…” is a good place to start.';container.append(empty);}
  for(const task of state.items){const row=document.createElement('div');row.className='task-row'+(task.status==='done'?' complete':'')+(state.activeId===task.id?' focused':'');const text=document.createElement('div');const title=document.createElement('strong');title.textContent=task.title;const detail=document.createElement('small');detail.textContent=task.status==='done'?'Completed':(state.activeId===task.id?'Focusing · ':'')+(task.workApp||'Pending')+(task.dueAt?' · '+new Date(task.dueAt).toLocaleString():'');text.append(title,detail);row.append(text);if(task.status!=='done')row.append(dueInput(task));
    const action=(label,operation)=>{const button=document.createElement('button');button.type='button';button.className='subtle-button';button.textContent=label;button.onclick=async()=>{const result=await api.manageTask({operation,id:task.id});if(result.ok)renderTasks(result.tasks);else $('tasks-status').textContent=result.error;};row.append(button);};
    if(task.status!=='done'){action(state.activeId===task.id?'Active':'Focus','focus_task');action('Done','complete_task');}action('×','remove_task');container.append(row);
  }
}
function dueInput(task,compact=false){const date=document.createElement('input');date.type='datetime-local';date.className=compact?'dock-task-date':'task-due-date';date.setAttribute('aria-label','Due date for '+task.title);if(task.dueAt){const local=new Date(task.dueAt);local.setMinutes(local.getMinutes()-local.getTimezoneOffset());date.value=local.toISOString().slice(0,16);}date.onchange=async()=>{const result=await api.manageTask({operation:'update_task',id:task.id,dueAt:date.value?new Date(date.value).toISOString():null});if(!result.ok){if(isSettings)$('tasks-status').textContent=result.error;else $('task-dock-note').textContent=result.error;}};return date;}
function renderDockTasks(state){
  taskListState=state;const panel=$('task-dock');panel.hidden=!preferences.tasksEnabled||!state.items.length;if(panel.hidden||isSettings)return;
  $('task-dock-today').textContent=state.daily.completed+' done today';const list=$('task-dock-list');list.replaceChildren();
  const pending=state.items.filter(task=>task.status==='pending').sort((a,b)=>Number(b.id===state.activeId)-Number(a.id===state.activeId));
  if(!pending.length){const empty=document.createElement('p');empty.className='dock-tasks-empty';empty.textContent='All caught up for now.';list.append(empty);}
  for(const task of pending){const row=document.createElement('div');row.className='dock-task'+(task.id===state.activeId?' active':'');const name=document.createElement('strong');name.textContent=task.title;row.append(name);const controls=document.createElement('div');controls.className='dock-task-controls';const focus=document.createElement('button');focus.type='button';focus.textContent=task.id===state.activeId?'Working on it':'Work on it';focus.disabled=task.id===state.activeId;focus.onclick=()=>api.manageTask({operation:'focus_task',id:task.id});const done=document.createElement('button');done.type='button';done.textContent='Done ✓';done.onclick=()=>api.manageTask({operation:'complete_task',id:task.id});controls.append(focus,done);row.append(controls,dueInput(task,true));list.append(row);}
}
api.on('tasks:updated',state=>{if(isSettings)renderTasks(state);else renderDockTasks(state);});
api.on('task-celebration',()=>{if(isSettings||booting)return;setTimeout(()=>{if(taskState?.busy||wardrobeChange||!poses)return;pauseDanceForConversation();setMood('happy',4500);poses.play('raise2',true);document.body.classList.add('task-celebrating');setTimeout(()=>document.body.classList.remove('task-celebrating'),4200);},350);});
function renderMemories(list){
  const container=$('memory-list');container.replaceChildren();
  if(!list.length){const empty=document.createElement('p');empty.className='help memory-empty';empty.textContent='No saved memories yet. Let them happen naturally, or add one below.';container.append(empty);}
  for(const memory of list){const row=document.createElement('div');row.className='memory-row';const input=document.createElement('input');input.value=memory.text;input.maxLength=400;input.setAttribute('aria-label','Saved memory');const save=document.createElement('button');save.type='button';save.className='subtle-button';save.textContent='Save';save.onclick=async()=>{const result=await api.updateMemory({id:memory.id,text:input.value});$('memory-status').textContent=result.ok?'Memory updated.':result.error;};const remove=document.createElement('button');remove.type='button';remove.className='memory-remove';remove.textContent='×';remove.setAttribute('aria-label','Forget this memory');remove.onclick=async()=>{const result=await api.removeMemory(memory.id);if(result.ok)renderMemories(result.memories);};row.append(input,save,remove);container.append(row);}
}
api.on('memories:updated',list=>{if(isSettings)renderMemories(list);});
api.on('models-updated',model=>{if(isSettings){if(selectedSettingsModel===model.path)$('character-description').textContent=model.appearance;void refreshSettingsModels();}});
api.on('models-changed',()=>{if(isSettings)void refreshSettingsModels();});
api.on('model-analysis',data=>{
  if(isSettings)return;
  const run=()=>new Promise(resolve=>{
    const check=async()=>{
    if(!preferences.autoAnalyzeModels){try{await api.completeModelAnalysis({id:data.id,error:'Automatic descriptions are off.'});}finally{resolve();}return;}
    if(booting||thinking||speaking||audioBusy||taskState?.busy||wardrobeChange){setTimeout(check,800);return;}
    try{if(!(await api.modelAnalysisCurrent(data.id)).active)return;modelPortraits??=new ModelPortraits();const portrait=await modelPortraits.portrait(data.model);await api.completeModelAnalysis({id:data.id,portrait});}
    catch(error){await api.completeModelAnalysis({id:data.id,error:error.message});}finally{resolve();}
    };
    setTimeout(check,900);
  });
  modelAnalysisChain=modelAnalysisChain.catch(()=>{}).then(run);
});
api.on('obs-demand',data=>{if(!isSettings){obsExporter.demand(data);diagnostics.obsDemand=data;}});
api.on('settings',updatePreferences);
api.on('error',({message})=>errorMessage(message));
api.on('stop-audio',options=>{if(!options?.keepQueue)speechGenerating=false;stopAudio(options);});
api.on('audio',item=>{
  if(isSettings||!preferences.voice||booting)return;
  if(item.filler&&(poses?.dancing||danceIntent.manual||isUpset(baselineMood)))return;
  if(!item.filler)pauseDanceForConversation();
  if(item.stream){
    if(item.type==='audio-start'){const entry={streamId:item.id,engine:item.engine||'phonon',text:item.text,emotion:item.emotion,chunks:[],done:false};speechStreams.set(item.id,entry);audioQueue.push(entry);playNext();}
    else if(item.type==='audio-chunk'){const entry=speechStreams.get(item.id);if(entry?.pcm)entry.pcm.push(item.data,item.sampleRate);else entry?.chunks.push(item);diagnostics.speechStream={id:item.id,chunks:item.sequence+1,firstAudioMs:item.firstAudioMs};}
    else if(item.type==='audio-done'){const entry=speechStreams.get(item.id);if(entry){entry.done=true;entry.pcm?.end();}}
    else if(item.type==='stream-error'){for(const entry of speechStreams.values()){entry.done=true;entry.pcm?.end();}}
    return;
  }
  if(!(item.filler&&audioBusy)){audioQueue.push(item);playNext();}
});
api.on('mood',data=>{baselineMood=data.emotion;if(isUpset(baselineMood)){danceIntent.manual=false;poses?.stopDance();poses?.cancelEdge();}setMood(baselineMood,8000);});
api.on('reaction',data=>{if(isSettings||booting||taskState?.busy&&!data.outfitReveal)return;if(data.greeting)pauseDanceForConversation();if(poses?.dancing||danceIntent.manual)return;if(data.text)showBubble(data.text,data.emotion);else if(!isUpset(baselineMood))setMood(data.emotion,4500);});
api.on('reply-part',data=>{if(isSettings||poses?.dancing||danceIntent.manual)return;lastReply=data.text;showBubble(data.text,data.emotion,'',true);});
api.on('reply',data=>{if(isSettings)return;diagnostics.lastReply={...data,receivedAt:Date.now()};setBusy(false);lastReply=data.text;pauseDanceForConversation();showBubble(data.text,data.emotion,data.hadScreenshot?'One screenshot · shared just now':'',false);if(data.pose&&!taskState?.busy)poses?.play(data.pose);});
api.on('desktop-layout',data=>{
  if(isSettings)return;
  const changed=desktop.displayId!==data.displayId;desktop=data;
  if(walker){walker.cancel();walker.configure({...data,avatarHeight:Math.min(520*(data.scale||1),data.height*.72)});if(changed){walker.x=145;walker.y=data.floor;}else walker.drop(walker.x,walker.y);}
  refitCamera?.();
});
api.on('desktop-action',data=>{
  if(isSettings)return;
  const marker=$('click-target');
  if(data.phase==='start'){
    lastReachId=null;
    danceIntent.manual=false;poses?.stopDance();poses?.cancelEdge();expand(false);$('speech').classList.add('hidden');
    if(walker?.phase==='holding'&&walker.retarget(data)){}
    else if(walker?.phase!=='idle'&&data.holdAfterContact){walker.cancel();queuedDesktopAction=data;}
    else if(!walker?.start(data)){void api.cancelDesktop('target');return;}
    marker.hidden=false;marker.style.left=`${data.target.x}px`;marker.style.top=`${data.target.y}px`;
    $('activity').textContent='on my way · Esc to cancel';
  }else if(data.phase==='cancel'){
    queuedDesktopAction=null;poses?.cancelEdge();walker?.cancel();marker.hidden=true;if(data.message)errorMessage(data.message);if(walker?.phase==='idle')void api.desktopReady();
  }else if(data.phase==='release'){
    walker?.release();
  }else if(data.phase==='typing'){
    if(walker)walker.typing=!!data.active;
  }else if(data.phase==='result'){
    marker.hidden=true;$('activity').textContent=data.ok?'clicked ✦':'click cancelled';if(!data.ok)errorMessage(data.message);
  }
});
api.on('status',data=>{
  if(data.obs)showObsInfo(data.obs);
  if(data.modelAnalysis){
    diagnostics.modelAnalysis=data.modelAnalysis;
    if(isSettings){const s=data.modelAnalysis;$('model-analysis-status').textContent=s.phase==='ready'?`${s.name} is described and ready to wear.`:s.phase==='error'?s.message:`${s.phase==='queued'?'Waiting to describe':s.phase==='describing'?'Describing':'Preparing a portrait of'} ${s.name}…`;}
  }
  if(data.identityRefresh&&!isSettings&&vrm){
    if(booting&&diagnostics.startupOutcome?.phraseError)$('startup-retry').click();
    else if(!booting)void api.prepareStartup({portrait:renderCharacterPortrait(),retry:true}).then(result=>{diagnostics.startupOutcome=result;if(result.ok&&!result.phraseError)return api.presentStartup();}).catch(error=>errorMessage(error.message));
  }
  if(isSettings&&data.focusGuard)$('tasks-status').textContent=data.focusGuard.phase==='error'?data.focusGuard.message:data.focusGuard.phase==='reminded'?'A little nudge to get back to your task.':data.focusGuard.phase==='acted'?(data.focusGuard.ok?'Helped you return to your task.':'The target changed; no action completed.'):'Focus check: '+data.focusGuard.status;
  if(data.startup){$('startup-message').textContent=data.startup.message;diagnostics.startup=data.startup;}
  if(!isSettings&&data.desktopTask){
    const el=$('task-status');clearTimeout(el.hideTimer);document.body.classList.toggle('agent-active',data.desktopTask.active);
    if(data.desktopTask.active){el.hidden=false;$('task-label').textContent=`${preferences.name} is working on your request`;}
    else if(!el.hidden){$('task-label').textContent='Task finished or stopped';el.hideTimer=setTimeout(()=>el.hidden=true,1500);}
  }
  if(data.connection){
    diagnostics.connection=data.connection;
    if(isSettings){$('connection-status').textContent=data.connection.connected?'CONNECTED':'KEY REJECTED';$('save-status').textContent=data.connection.message;}
    else if(!preferences.mock)$('chat-input').placeholder=data.connection.connected?'Psst… talk to me':'DeepSeek needs a valid key · Settings';
  }
  if(data.voice){voiceState=data.voice;if(isSettings)$('voice-status').textContent=data.voice==='ready'?'VOICE READY':data.voice==='loading'?'WARMING UP':'VOICE '+data.voice.toUpperCase();}
  if(isSettings){if(data.message)$('save-status').textContent=data.message;return;}
  if(data.thinking!==undefined)setBusy(data.thinking);
  if(data.openChat){pinned=true;expand(true);$('chat-input').focus();}
  if(data.paused!==undefined){document.body.classList.toggle('paused',data.paused);$('activity').textContent=data.paused?'taking a little breather':'right here with you';$('pause').textContent=data.paused?'▷':'Ⅱ';}
  if(data.speech)speechGenerating=data.speech==='generating';
  if(data.speech==='generating')$('speech-note').textContent=voiceState==='loading'?'Her local voice is warming up…':'Preparing her local voice…';
  if(data.speech==='failed')$('speech-note').textContent=data.message;
  if(data.speech==='idle'&&lastReply)$('speech-note').textContent='';
  if(data.tracking==='unavailable')$('tracking').textContent='Tracking unavailable · check settings';
});
api.on('telemetry',data=>{
  telemetry=data;if(isSettings)return;
  $('wpm').textContent=Math.round(data.wpm||0)+' WPM'+(data.instantWpm>=48?' · '+data.instantWpm+' burst':'');
  const source=data.target?.source;const line=data.editor?.line;
  $('tracking').textContent=data.focus?.password?'Private input · taking a pause':source==='caret'?`Following your caret${line?' · line '+line:''}`:source==='focus'?'Following your focused input':'Following your mouse';
  if(!thinking&&!data.paused)$('activity').textContent=data.focus?.password?'giving you privacy':data.wpm>65?'watching you fly':data.wpm>15?'in the flow with you':'right here with you';
  diagnostics.tracking={source,wpm:data.wpm,instantWpm:data.instantWpm,line,target:data.target,mouse:data.mouse,focusAgeMs:data.focusAgeMs};
  diagnostics.audio=data.audio;
});
window.addEventListener('error',event=>diagnostics.errors.push(event.message));
window.addEventListener('unhandledrejection',event=>diagnostics.errors.push(String(event.reason)));

async function init(){
  $('startup-quit').onclick=()=>api.action('quit');
  if(isSettings){booting=false;$('startup-screen').hidden=true;document.body.classList.add('settings');$('companion').hidden=true;$('settings-page').hidden=false;bindSettings();}
  else{document.body.classList.add('booting');bindOverlay();const updateLoadingShape=()=>{if(booting&&!document.body.classList.contains('onboarding-open')){const r=$('startup-screen').getBoundingClientRect();api.interactionShape([{x:r.x-10,y:r.y-10,width:r.width+20,height:r.height+20}]);}};new ResizeObserver(updateLoadingShape).observe($('startup-screen'));window.addEventListener('resize',updateLoadingShape);updateLoadingShape();}
  const result=await api.ready();desktop=result.desktop||{};updatePreferences(result.settings);if(result.tasks){if(isSettings)renderTasks(result.tasks);else renderDockTasks(result.tasks);}if(!isSettings)setInterval(()=>{if(preferences.tasksEnabled)void api.getTasks().then(renderDockTasks);},60000);voiceState=result.voiceState;baselineMood=result.mood?.emotion||'neutral';
  if(result.obs){showObsInfo(result.obs);if(!isSettings)obsExporter.demand({active:result.obs.clients>0,fps:result.obs.fps});}
  if(isSettings){$('character-description').textContent=result.appearance||'';await refreshSettingsModels();window.scrollTo(0,0);return;}
  try{
    if(result.needsOnboarding&&!result.smoke){const chosen=await onboard(api,preferences);updatePreferences(chosen.settings);portraitForStartup=chosen.portrait;desktop=await api.enterOverlay();}
    document.documentElement.style.setProperty('--taskbar-inset',`${Math.max(0,(desktop.height||innerHeight)-(desktop.floor||innerHeight))}px`);
    $('startup-message').textContent=`Bringing ${preferences.name} into view…`;
    await setupAvatar();
    musicMode=new MusicMode();diagnostics.musicMode=musicMode;
    diagnostics.startDance=(id,energy)=>poses.startDance(id,energy);diagnostics.stopDance=()=>poses.stopDance();
    if(!portraitForStartup)portraitForStartup=renderCharacterPortrait();
    async function finishStartup(retry=false){
      $('startup-actions').hidden=true;
      const prepared=await api.prepareStartup({portrait:portraitForStartup,retry});
      diagnostics.startupOutcome=prepared;
      if(prepared.ok===false)throw new Error(prepared.error);
      if(prepared.phraseError){$('startup-message').textContent='Her first words need a connection.';$('startup-detail').textContent=prepared.phraseError;$('startup-actions').hidden=false;return;}
      await reveal();
    }
    async function reveal(){
      $('startup-actions').hidden=true;
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)await $('startup-screen').animate([{opacity:1},{opacity:0}],{duration:450,fill:'forwards'}).finished;
      $('startup-screen').hidden=true;document.body.classList.remove('booting');booting=false;await api.presentStartup();
      loadDanceLibrary();
      if(result.smoke){expand(true);diagnostics.smokeReady=true;}
    }
    $('startup-retry').onclick=()=>finishStartup(true).catch(error=>{$('startup-detail').textContent=error.message;$('startup-actions').hidden=false;});
    $('startup-quiet').onclick=reveal;$('startup-settings').onclick=()=>api.openSettings();
    await finishStartup();
  }catch(error){diagnostics.errors.push(error.message);$('startup-message').textContent='Something needs a little attention.';$('startup-detail').textContent=error.message;$('startup-actions').hidden=false;$('startup-quiet').hidden=true;$('startup-retry').onclick=()=>location.reload();$('startup-settings').onclick=()=>api.openSettings();}
}
function renderCharacterPortrait(){
  const oldPosition=actor.position.clone(),oldRotation=actor.quaternion.clone();actor.position.set(0,0,0);actor.quaternion.identity();actor.updateWorldMatrix(true,true);vrm.update(0);
  const canvas=document.createElement('canvas'),portraitRenderer=new THREE.WebGLRenderer({canvas,antialias:true});portraitRenderer.setSize(480,640);portraitRenderer.setClearColor(0x24212b);portraitRenderer.outputColorSpace=THREE.SRGBColorSpace;portraitRenderer.toneMapping=THREE.NeutralToneMapping;
  const bounds=new THREE.Box3().setFromObject(vrm.scene),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3()),portraitCamera=new THREE.PerspectiveCamera(30,.75,.05,40);
  portraitCamera.position.copy(center).add(new THREE.Vector3(0,0,Math.max(size.y*.56,size.x*.75)/Math.tan(Math.PI/12)));portraitCamera.lookAt(center);portraitRenderer.render(scene,portraitCamera);const image=canvas.toDataURL('image/png');portraitRenderer.dispose();actor.position.copy(oldPosition);actor.quaternion.copy(oldRotation);actor.updateWorldMatrix(true,true);vrm.update(0);return image;
}
init();
