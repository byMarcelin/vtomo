const {app,BrowserWindow,ipcMain,screen,Tray,Menu,nativeImage,protocol,desktopCapturer,safeStorage,dialog,globalShortcut,session,net,clipboard,shell}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const http=require('node:http');
const crypto=require('node:crypto');
const {Settings}=require('./settings.cjs');
const {Brain}=require('./brain.cjs');
const {TaskManager,taskTopic}=require('./tasks.cjs');
const {FocusGuard}=require('./focus-guard.cjs');
const {textOnlyConversation,outfitTopic}=require('./character.cjs');
const {OutfitChanger}=require('./outfit-change.cjs');
const {MemoryManager}=require('./memory.cjs');
const {Voice}=require('./voice.cjs');
const {Whisper}=require('./whisper.cjs');
const {CustomVoiceManager}=require('./custom-voices.cjs');
const {PhraseBook}=require('./phrases.cjs');
const {ModelLibrary}=require('./models.cjs');
const {ModelObserver}=require('./model-observer.cjs');
const {ObsSource}=require('./obs-source.cjs');
const {DesktopAgent}=require('./desktop-agent.cjs');
const {DesktopRules}=require('./desktop-rules.cjs');
const {isTaskCorrection,isDesktopRequest}=require('./app-guides.cjs');
const {windowRegion}=require('../shared/window-region.cjs');
const {selectReaction,GazeTracker}=require('./behavior.cjs');
const ROOT=path.resolve(__dirname,'../..');
const {runtimePaths}=require('./runtime-paths.cjs');
const runtime=runtimePaths({packaged:app.isPackaged,sourceRoot:ROOT,resourcesPath:process.resourcesPath,appData:app.getPath('appData'),testData:process.argv.includes('--package-check')?process.env.VTOMO_TEST_DATA_DIR:undefined});
const DATA=runtime.data,LOCAL=runtime.local;
const whisper=new Whisper(path.join(app.isPackaged?LOCAL:path.join(ROOT,'.local'),'whisper'));
fs.mkdirSync(LOCAL,{recursive:true});
const qaProfile=process.argv.some(arg=>['--task-ui-check','--ui-check','--package-check','--obs-check','--smoke-test','--pose-check','--standing-check','--walk-check','--arm-check','--wardrobe-check','--peek-check','--input-check','--agent-check','--interaction-check','--learning-check','--api-check','--onboarding-check','--personality-check'].includes(arg));
app.setPath('userData',path.join(LOCAL,qaProfile?'qa-electron':'electron'));
app.setPath('sessionData',path.join(LOCAL,qaProfile?'qa-session':'session'));
app.setName('Vtomo');
if(process.platform==='win32')app.setAppUserModelId('io.github.bymarcelin.vtomo');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
if(qaProfile)app.commandLine.appendSwitch('force-renderer-accessibility','complete');
if(qaProfile)app.commandLine.appendSwitch('enable-features','UiaProvider');
protocol.registerSchemesAsPrivileged([{scheme:'marcy',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
if(!app.requestSingleInstanceLock())app.exit(0);
let win,settingsWin,tray,settings,brain,voice,helper,editorServer,memory,models,phrases,outfits,obsSource,tasks,focusGuard,customVoices;
let startupPromise=null,startupResult=null,startupGreeting=null,greetingSent=false,presented=false,onboardingActive=false;
let modelObserver;const modelAnalysis={queue:new Map(),active:null};
let lastTelemetry={},lastReaction=0,lastAmbient=Date.now(),ambientDue=Date.now()+30000,quietUntil=0,editor=null,paused=false,hidden=false,quitting=false;
let servicesStarted=false,apiConnection=null;
let desktopAgent,agentCursor=null,agentMovingCursor=false,agentMonitor=null,lastDesktopPoint=null;
let agentTargetWindow=null;
let qaTaskWindow=null,qaNativeTarget=null;const qaTaskFrames=[];
let dragStart=null;
let desktopTask=null,nativeInputReady=false,desktopReady=false,desktopReturning=false,lastDesktopResult=null,overlayDisplay=null;
let interactionRects=[],interactionHole=null,unexpectedHides=0;
const inputRequests=new Map();
const gazeTracker=new GazeTracker();
const standingCheck=process.argv.includes('--standing-check');
const walkCheck=process.argv.includes('--walk-check');
const armCheck=process.argv.includes('--arm-check');
const wardrobeCheck=process.argv.includes('--wardrobe-check');
const peekCheck=process.argv.includes('--peek-check');
const inputCheck=process.argv.includes('--input-check');
const agentCheck=process.argv.includes('--agent-check');
const interactionCheck=process.argv.includes('--interaction-check');
const learningCheck=process.argv.includes('--learning-check');
const obsCheck=process.argv.includes('--obs-check');
const poseCheck=process.argv.includes('--pose-check')||standingCheck;
const smoke=process.argv.includes('--smoke-test')||process.argv.includes('--task-ui-check')||poseCheck||walkCheck||armCheck||wardrobeCheck||peekCheck||inputCheck||agentCheck||interactionCheck||learningCheck||obsCheck;
const silent=process.argv.includes('--silent');
const mock=process.argv.includes('--mock');
const send=(type,data)=>{for(const w of [win,settingsWin])if(w&&!w.isDestroyed())w.webContents.send(type,data);};
const wrap=(fn)=>async(...args)=>{try{return {ok:true,...await fn(...args)};}catch(error){send('error',{message:error.message});return {ok:false,error:error.message};}};
function validSender(event){return [win,settingsWin].some(w=>w&&!w.isDestroyed()&&w.webContents===event.sender);}
function handle(channel,fn){ipcMain.handle(channel,async(event,...args)=>{if(!validSender(event))throw new Error('Unknown window');return fn(...args);});}
function desktopLayout(){
  const display=overlayDisplay||screen.getPrimaryDisplay(),b=display.bounds,a=display.workArea;
  return {width:b.width,height:b.height,floor:a.y+a.height-b.y,left:a.x-b.x,right:a.x+a.width-b.x,scale:settings.data.scale,displayId:display.id};
}
function learningPage(){
  const styles=Array.from({length:28},(_,i)=>i===27?'Moon Bob':'Hair '+(i+1));
  return `<!doctype html><html><body style="margin:0;background:#171a29;color:#f4effa;font:22px Segoe UI"><h1 style="margin:35px">VRoid Studio · disposable practice window</h1><button id="hair-tab" style="position:absolute;left:320px;top:115px;font:24px Segoe UI;padding:18px">Hairstyle</button><section id="panel" hidden style="position:absolute;left:600px;top:170px"><h2>Hairstyle Sets</h2><p>Choose a preset. More are below.</p><div id="hair-grid" style="width:480px;height:280px;overflow-y:auto;border:3px solid #aa91ec;background:#292b41">${styles.map(name=>`<button data-style="${name}" style="display:block;width:95%;margin:10px;padding:14px;font:22px Segoe UI">${name}</button>`).join('')}</div><p id="selected">Selected: none</p><label for="color">Main Color</label><div style="display:flex;align-items:center;margin-top:12px"><span>#</span><input id="color" value="#ABCDEF" style="font:24px Segoe UI;padding:15px;width:230px"></div><p>Color value: <b id="color-value">#ABCDEF</b></p></section><script>window.selected='';document.getElementById('hair-tab').onclick=()=>document.getElementById('panel').hidden=false;document.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{window.selected=b.dataset.style;document.getElementById('selected').textContent='Selected: '+window.selected;});document.getElementById('color').oninput=e=>document.getElementById('color-value').textContent=e.target.value;</script></body></html>`;
}
function dock(display=overlayDisplay||screen.getPrimaryDisplay()){
  if(!win||onboardingActive)return;overlayDisplay=display;win.setBounds(display.bounds);interactionRects=[{x:20,y:Math.max(0,desktopLayout().floor-600),width:390,height:600}];applyInteractionShape();send('desktop-layout',desktopLayout());
}
function applyInteractionShape(){
  if(!win||win.isDestroyed())return;const b=win.getBounds();
  win.setShape(windowRegion(onboardingActive?[{x:0,y:0,width:b.width,height:b.height}]:interactionRects,b.width,b.height,interactionHole));
}
function taskPassThrough(control=false){
  if(win&&!win.isDestroyed())win.setIgnoreMouseEvents(!control&&!!(desktopTask||desktopAgent?.running||desktopReturning),{forward:true});
}
function recordDesktopResult(result){lastDesktopResult={...result,at:new Date().toISOString()};fs.writeFileSync(path.join(LOCAL,'desktop-click-result.json'),JSON.stringify(lastDesktopResult,null,2));}
function nativeInput(command){
  return new Promise((resolve,reject)=>{
    if(!nativeInputReady||!helper?.stdin?.writable){reject(new Error('Desktop clicking is unavailable. Rebuild the Windows helper.'));return;}
    const timer=setTimeout(()=>{inputRequests.delete(command.id);reject(new Error('The desktop helper did not respond.'));},7000);
    inputRequests.set(command.id,{resolve,reject,timer});
    helper.stdin.write(JSON.stringify(command)+'\n',error=>{if(error){clearTimeout(timer);inputRequests.delete(command.id);reject(error);}});
  });
}
function inputScope(){const ignoreWindows=[Number(win.getNativeWindowHandle().readBigUInt64LE())];return qaNativeTarget?{ignoreWindows,excludePids:[],onlyWindow:qaNativeTarget.window}:qaTaskWindow?{ignoreWindows,excludePids:[],onlyWindow:Number(qaTaskWindow.getNativeWindowHandle().readBigUInt64LE())}:{ignoreWindows,excludePids:[process.pid,win.webContents.getOSProcessId(),settingsWin?.webContents.getOSProcessId()].filter(Boolean)};}
function cancelDesktop(message='Click cancelled.'){
  const task=desktopTask;if(!task)return;
  recordDesktopResult({id:task.id,ok:false,message,stage:task.phase,...(qaTaskWindow?{target:task.target,native:task.nativeResult,expectedWindow:inputScope().onlyWindow,overlayWindow:inputScope().ignoreWindows[0]}:{})});
  task.resolve?.(lastDesktopResult);
  desktopTask=null;clearTimeout(task.timeout);clearInterval(task.monitor);if(!desktopAgent?.running)globalShortcut.unregister('Escape');
  if(helper?.stdin?.writable)helper.stdin.write(JSON.stringify({command:'cancel',id:task.id})+'\n');
  send('desktop-action',{phase:'cancel',id:task.id,message});
}
async function walkAndClick(target=screen.getCursorScreenPoint(),options={}){
  if(desktopTask){cancelDesktop();return;}
  if(paused||!desktopReady){send('error',{message:paused?`Resume ${settings.data.name} before sending her to click.`:`${settings.data.name} is still loading her motions.`});return;}
  if(desktopReturning&&!options.agent){send('error',{message:'Returning to the taskbar.'});return {ok:false,message:`${settings.data.name} is returning to the taskbar.`};}
  const display=screen.getDisplayNearestPoint(target),id=crypto.randomUUID();
  const task=desktopTask={id,target,agent:!!options.agent,typeText:options.typeText,typeReplace:!!options.replace,scrollAmount:options.scrollAmount,guardFocus:options.guardFocus,guardTab:options.guardTab,started:Date.now(),phase:'prepare'};
  taskPassThrough();
  const completion=new Promise(resolve=>task.resolve=resolve);
  globalShortcut.register('Escape',()=>stopDesktopTask());
  task.timeout=setTimeout(()=>cancelDesktop('That took too long. Action paused.'),120000);
  try{
    const physical=screen.dipToScreenPoint(target);
    agentMovingCursor=!!options.agent;
    const result=await nativeInput({command:'prepare',id,x:physical.x,y:physical.y,concurrent:true,...((options.window||agentTargetWindow)&&options.agent?{window:options.window||agentTargetWindow}:{}),...inputScope()});
    if(options.agent)agentCursor={...target};agentMovingCursor=false;
    if(desktopTask!==task)return;
    task.nativeResult=result;if(!result.ok)throw new Error(result.message);
    if(options.agent)agentTargetWindow=result.window;
    if(display.id!==overlayDisplay?.id)dock(display);
    hidden=false;win.showInactive();win.moveTop();task.phase='walking';desktopReturning=true;
    send('desktop-action',{phase:'start',id,target:{x:target.x-display.bounds.x,y:target.y-display.bounds.y},holdAfterContact:!!options.agent&&!task.typeText,inputKind:task.typeText?'type':task.scrollAmount!==undefined?'scroll':'click',scrollAmount:task.scrollAmount});rebuildTray();
    return options.agent?await completion:{ok:true,id};
  }catch(error){agentMovingCursor=false;if(desktopTask===task)cancelDesktop(error.message);return {ok:false,message:error.message};}
}
async function finishDesktop(id){
  const task=desktopTask;
  if(!task||task.id!==id||task.phase!=='walking')return {ok:false};
  if(task.guardFocus&&(!settings.data.focusGuard||task.guardFocus!==JSON.stringify([lastTelemetry.focus?.pid,lastTelemetry.focus?.title]))){cancelDesktop('Focus changed. Leaving this to you.');return {ok:false};}
  if(task.guardTab){const target=await nativeInput({command:'browser-tab-target',id:crypto.randomUUID()}),point=screen.dipToScreenPoint(task.target);if(!target.ok||target.window!==task.nativeResult.window||Math.hypot(target.x-point.x,target.y-point.y)>4){cancelDesktop('The selected browser tab changed.');return {ok:false};}}
  task.phase='clicking';
  try{
    if(learningCheck&&task.scrollAmount!==undefined){
      fs.writeFileSync(path.join(LOCAL,'scroll-gesture.png'),(await win.webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(LOCAL,'scroll-gesture-check.json'),JSON.stringify(await win.webContents.executeJavaScript('window.__marcyDiagnostics.walkState()'),null,2));
    }
    const b=win.getBounds();interactionHole={x:task.target.x-b.x-5,y:task.target.y-b.y-5,width:10,height:10};applyInteractionShape();
    {
      // Chat requests keep their chosen target while the person moves the mouse.
      // Revalidate its original window just before sending the click.
      const p=screen.dipToScreenPoint(task.target);
      const proof=await nativeInput({command:'prepare',id,x:p.x,y:p.y,concurrent:true,window:task.nativeResult.window,...inputScope()});
      if(!proof.ok)throw new Error(proof.message);
    }
    // A tiny temporary opening lets this pixel reach the app underneath.
    // The avatar window stays visible and interactive throughout the action.
    const input={command:task.typeText?'type-at':task.scrollAmount!==undefined?'scroll':'click',id,...(task.typeText?{text:task.typeText,replace:task.typeReplace}:task.scrollAmount!==undefined?{amount:task.scrollAmount}:{})};
    let result=await nativeInput(input);
    while(result.deferred&&desktopTask===task&&!quitting){
      await new Promise(resolve=>setTimeout(resolve,350));if(desktopTask!==task)break;
      const p=screen.dipToScreenPoint(task.target),proof=await nativeInput({command:'prepare',id,x:p.x,y:p.y,concurrent:true,window:task.nativeResult.window,...inputScope()});if(!proof.ok)throw new Error(proof.message);
      result=await nativeInput(input);
    }
    if(!win.isDestroyed()){win.setAlwaysOnTop(true,'screen-saver');win.showInactive();win.moveTop();}
    await new Promise(resolve=>setTimeout(resolve,80));
    if(desktopTask!==task)return {ok:false};
    desktopTask=null;clearTimeout(task.timeout);clearInterval(task.monitor);if(!desktopAgent?.running)globalShortcut.unregister('Escape');
    if(result.ok)lastDesktopPoint={point:task.target,window:result.window};
    recordDesktopResult({id,...result});task.resolve?.(result);send('desktop-action',{phase:'result',id,...result});return result;
  }catch(error){if(desktopTask===task)cancelDesktop(error.message);return {ok:false};}
  finally{interactionHole=null;applyInteractionShape();}
}
function stopDesktopTask(){focusGuard?.cancel();outfits?.cancel();desktopAgent?.cancel();brain?.cancel();cancelDesktop();send('desktop-action',{phase:'cancel',message:''});agentCursor=null;globalShortcut.unregister('Escape');}
function releaseDesktop(){if(desktopTask)cancelDesktop();send('desktop-action',{phase:'release'});agentCursor=null;agentTargetWindow=null;}
async function checkVisibleInteraction(){
  for(let attempt=0;attempt<80;attempt++){
    if(await win.webContents.executeJavaScript('window.__marcyDiagnostics.walkState()?.phase === "idle"'))break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  await win.webContents.executeJavaScript('window.__marcyDiagnostics.previewPose("idle",1.4)');
  win.showInactive();win.moveTop();
  await new Promise(resolve=>setTimeout(resolve,250));
  const head=await win.webContents.executeJavaScript('window.__marcyDiagnostics.bodyPoints.head');
  const b=win.getBounds(),local={x:Math.round((head.x+1)*b.width/2),y:Math.round((1-head.y)*b.height/2)};
  const physical=screen.dipToScreenPoint({x:b.x+local.x,y:b.y+local.y});
  const overlayWindow=Number(win.getNativeWindowHandle().readBigUInt64LE());
  let captureExcluded=null;
  if(qaTaskWindow){
    const captured=await captureDisplay(overlayDisplay),size=nativeImage.createFromDataURL(captured.image).resize({width:b.width,height:b.height});
    const expected=await qaTaskWindow.webContents.capturePage();
    const actualPixels=size.toBitmap(),expectedPixels=expected.toBitmap(),i=(local.y*b.width+local.x)*4;
    const error=Math.max(...[0,1,2].map(c=>Math.abs(actualPixels[i+c]-expectedPixels[i+c])));
    captureExcluded=error<20;
  }
  const before=await win.webContents.executeJavaScript('window.__marcyDiagnostics.interactionCount || 0');
  const id=crypto.randomUUID(),prepared=await nativeInput({command:'prepare',id,...physical,move:true,ignoreWindows:[],excludePids:[],onlyWindow:overlayWindow});
  const probe=await nativeInput({command:'probe-window',id:crypto.randomUUID(),...physical});
  const click=prepared.ok?await nativeInput({command:'click',id}):prepared;
  await new Promise(resolve=>setTimeout(resolve,300));
  const after=await win.webContents.executeJavaScript('window.__marcyDiagnostics.interactionCount || 0');
  return {ok:win.isVisible()&&probe.window===overlayWindow&&!probe.transparent&&click.ok&&after>before&&captureExcluded!==false&&unexpectedHides===0,visible:win.isVisible(),opacity:win.getOpacity(),unexpectedHides,bodyHit:probe.window===overlayWindow,transparent:probe.transparent,bodyClick:click.ok&&after>before,captureExcluded,probe,prepared,click,overlayWindow,local};
}
async function taskSnapshot(){
  if(lastTelemetry.focus?.password)throw new Error('A private input is focused. I stopped sharing the screen.');
  const display=lastTelemetry.focus?.x!=null?screen.getDisplayNearestPoint(lastTelemetry.focus):overlayDisplay||screen.getPrimaryDisplay();
  {
    if(qaNativeTarget){
      const view=await nativeInput({command:'capture-window',id:crypto.randomUUID(),window:qaNativeTarget.window});if(!view.ok)throw new Error(view.message);
      const marked=await win.webContents.executeJavaScript(`window.__marcyDiagnostics.annotateScreenshot(${JSON.stringify(view.image)})`),origin=screen.screenToDipPoint({x:view.bounds.x,y:view.bounds.y}),end=screen.screenToDipPoint({x:view.bounds.x+view.bounds.width,y:view.bounds.y+view.bounds.height});
      return {...marked,window:qaNativeTarget.window,app:'VRoidStudio.exe',display:{id:display.id,bounds:{...origin,width:end.x-origin.x,height:end.y-origin.y}}};
    }
    if(qaTaskWindow){
      const background=process.argv.includes('--background-check')?await nativeInput({command:'capture-window',id:crypto.randomUUID(),window:Number(qaTaskWindow.getNativeWindowHandle().readBigUInt64LE())}):null;
      if(background&&!background.ok)throw new Error(background.message);
      const shot=background?nativeImage.createFromDataURL(background.image):await qaTaskWindow.webContents.capturePage(),size=shot.getSize();
      qaTaskFrames.push(await win.webContents.executeJavaScript('JSON.parse(JSON.stringify(window.__marcyDiagnostics.walkState()))'));
      if(qaTaskFrames.length===2){const shot=await Promise.race([win.webContents.capturePage(),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);if(shot)fs.writeFileSync(path.join(LOCAL,'agent-hold.png'),shot.toPNG());}
      const image=`data:image/png;base64,${shot.toPNG().toString('base64')}`;
      const marked=await win.webContents.executeJavaScript(`window.__marcyDiagnostics.annotateScreenshot(${JSON.stringify(image)})`);
      return {...marked,window:Number(qaTaskWindow.getNativeWindowHandle().readBigUInt64LE()),app:learningCheck?'VRoidStudio.exe':'Practice window',display:{id:display.id,bounds:qaTaskWindow.getContentBounds()}};
    }
    if(agentTargetWindow){
      const view=await nativeInput({command:'capture-window',id:crypto.randomUUID(),window:agentTargetWindow});if(!view.ok)throw new Error(view.message||'The task window could not provide a background view.');
      const marked=await win.webContents.executeJavaScript(`window.__marcyDiagnostics.annotateScreenshot(${JSON.stringify(view.image)})`),origin=screen.screenToDipPoint({x:view.bounds.x,y:view.bounds.y}),end=screen.screenToDipPoint({x:view.bounds.x+view.bounds.width,y:view.bounds.y+view.bounds.height});
      return {...marked,window:agentTargetWindow,app:view.app||'',display:{id:display.id,bounds:{...origin,width:end.x-origin.x,height:end.y-origin.y}}};
    }
    const {image}=await captureDisplay(display);
    const marked=await win.webContents.executeJavaScript(`window.__marcyDiagnostics.annotateScreenshot(${JSON.stringify(image)})`);
    return {...marked,app:lastTelemetry.focus?.process||'',display:{id:display.id,bounds:display.bounds}};
  }
}
async function executeDesktop(action,snapshot,signal){
  if(signal.aborted)throw new Error('Task stopped.');
  if(action.kind==='click'||action.kind==='type'||action.kind==='scroll'){
    const b=snapshot.display.bounds,target={x:Math.round(b.x+action.x*b.width/snapshot.width),y:Math.round(b.y+action.y*b.height/snapshot.height)};
    return walkAndClick(target,{agent:true,window:snapshot.window,...(action.kind==='type'?{typeText:action.text,replace:action.replace}:action.kind==='scroll'?{scrollAmount:action.amount}:{})});
  }
  if(!lastDesktopPoint)return {ok:false,message:'I need an input target before sending keys.'};
  const target=lastDesktopPoint.point;
  const id=crypto.randomUUID(),physical=screen.dipToScreenPoint(target);
  for(let attempt=0;attempt<340;attempt++){
    const prepared=await nativeInput({command:'prepare',id,x:physical.x,y:physical.y,concurrent:true,window:lastDesktopPoint.window,...inputScope()});if(!prepared.ok)return prepared;
    if(signal.aborted){helper.stdin.write(JSON.stringify({command:'cancel',id})+'\n');throw new Error('Task stopped.');}
    const result=await nativeInput({command:action.kind,id,key:action.key});if(!result.deferred)return result;
    await new Promise(resolve=>setTimeout(resolve,350));if(signal.aborted)throw new Error('Task stopped.');
  }
  return {ok:false,message:'The keyboard action is still waiting for an available input moment.'};
}
function createOverlay(){
  onboardingActive=!smoke&&(!settings.data.onboarded||!models.list(settings.data.avatarPath).some(m=>m.active));
  const area=screen.getPrimaryDisplay().workArea,width=Math.min(1060,area.width-60),height=Math.min(740,area.height-50);
  win=new BrowserWindow({icon:path.join(ROOT,'assets/brand/icon-256.png'),width:onboardingActive?width:520,height:onboardingActive?height:660,...(onboardingActive?{x:Math.round(area.x+(area.width-width)/2),y:Math.round(area.y+(area.height-height)/2),minWidth:Math.min(760,width),minHeight:Math.min(580,height)}:{}),frame:false,transparent:true,backgroundColor:onboardingActive?'#17151e':'#00000000',hasShadow:onboardingActive,resizable:onboardingActive,maximizable:false,minimizable:onboardingActive,skipTaskbar:!onboardingActive,alwaysOnTop:!onboardingActive,show:false,title:onboardingActive?'Meet your companion':settings.data.name+' — Desktop companion',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  if(!onboardingActive)win.setAlwaysOnTop(true,'screen-saver');win.setIgnoreMouseEvents(false);win.setContentProtection(true);
  const keepTop=setInterval(()=>{if(!onboardingActive&&!win.isDestroyed()&&win.isVisible())win.setAlwaysOnTop(true,'screen-saver');},750);
  win.on('closed',()=>clearInterval(keepTop));
  if(silent || !settings.data.voice)win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith('marcy://app/'))event.preventDefault();});
  win.webContents.on('render-process-gone',(_e,d)=>{whisper.stop();fs.appendFileSync(path.join(LOCAL,'app.log'),JSON.stringify(d)+'\n');});
  win.once('closed',()=>whisper.stop());
  win.webContents.on('console-message',event=>{if(event.level==='error'||event.level>=2)fs.appendFileSync(path.join(LOCAL,'renderer.log'),event.message+'\n');});
  win.once('ready-to-show',()=>{if(onboardingActive)win.show();else{dock();if(!poseCheck)win.showInactive();}});
  win.on('close',event=>{if(onboardingActive&&!quitting){quitting=true;app.quit();return;}if(!quitting){event.preventDefault();win.showInactive();}});
  win.on('hide',()=>{if(!quitting&&!onboardingActive){unexpectedHides++;win.showInactive();win.moveTop();}});
  win.webContents.on('did-start-loading',()=>{desktopReady=false;presented=false;cancelDesktop();const job=modelAnalysis.active;if(job){clearTimeout(job.timer);modelAnalysis.queue.set(job.model.path,job);modelAnalysis.active=null;}});
  win.loadURL('marcy://app/index.html');
}
function openSettings(){
  if(settingsWin&&!settingsWin.isDestroyed()){settingsWin.show();settingsWin.focus();return;}
  settingsWin=new BrowserWindow({icon:path.join(ROOT,'assets/brand/icon-256.png'),width:1060,height:850,minWidth:720,minHeight:620,backgroundColor:'#1b1423',title:settings.data.name+' — Make yourself at home',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  settingsWin.webContents.setWindowOpenHandler(()=>({action:'deny'}));settingsWin.loadURL('marcy://app/index.html?settings');settingsWin.on('closed',()=>settingsWin=null);
}
function context(){return {wpm:lastTelemetry.wpm||0,app:lastTelemetry.focus?.process||'',line:editor&&Date.now()-editor.at<5000?editor.line:undefined};}
function pause(value){paused=value;if(value)stopDesktopTask();voice.stop();brain.cancel();send('status',{paused});rebuildTray();}
function rebuildTray(){if(win&&!win.isDestroyed())win.webContents.setAudioMuted(silent||!settings.data.voice);if(!tray)return;const name=settings.data.onboarded?settings.data.name:'Companion';tray.setToolTip(name+' · right-click for settings');tray.setContextMenu(Menu.buildFromTemplate([
  {label:name+' · your companion',enabled:false},
  {label:'Bring '+name+' forward',click:()=>{hidden=false;win.showInactive();win.moveTop();}},
  {label:paused?'Resume reactions':'Pause reactions',click:()=>pause(!paused)},
  {label:silent?'Silent preview · voice off':settings.data.voice?'Mute voice':'Unmute voice',enabled:!silent,click:()=>{settings.save({voice:!settings.data.voice});voice.stop();if(settings.data.voice)voice.start();send('settings',settings.public());rebuildTray();}},
  {type:'separator'},{label:'What do you think?  Ctrl+Shift+Space',click:()=>void askLook()},
  {label:'Chat with '+name+'  Ctrl+Shift+M',click:()=>focusChat()},
  {label:'Point + Ctrl+Alt+Space · walk and click',enabled:false},
  {label:'Ctrl+Alt+Shift+Space · preview without clicking',enabled:false},
  {label:'Settings',click:openSettings},{type:'separator'},{label:'Quit '+name,click:()=>app.quit()}
 ]));}
function focusChat(){stopDesktopTask();hidden=false;win.show();win.focus();win.setIgnoreMouseEvents(false);send('status',{openChat:true});rebuildTray();}
function startNative(){
  const exe=app.isPackaged?runtime.native:path.join(ROOT,'native',inputCheck||agentCheck||interactionCheck||learningCheck?'bin-check':'bin','Marcy.Native.exe');
  if(!fs.existsSync(exe)){send('status',{tracking:'unavailable',message:'Build the native helper to enable focus and typing tracking.'});return;}
  helper=spawn(exe,[],{cwd:DATA,windowsHide:true,stdio:['pipe','pipe','pipe']});
  helper.on('error',()=>send('status',{tracking:'unavailable'}));
  helper.stderr.on('data',data=>fs.appendFileSync(path.join(LOCAL,'native.log'),data));
  readline.createInterface({input:helper.stdout}).on('line',line=>{
    let t;try{t=JSON.parse(line);}catch{return;}
    if(t.type==='ready'){nativeInputReady=!!t.desktopInput;send('status',{tracking:t.keyboard?'ready':'partial'});return;}
    if(t.type==='desktop-input'){
      const request=inputRequests.get(t.id);if(request){clearTimeout(request.timer);inputRequests.delete(t.id);request.resolve(t);}return;
    }
    if(t.type!=='telemetry')return;
    // Native coordinates are physical pixels. Electron works in per-monitor DIPs.
    const point=p=>screen.screenToDipPoint({x:Math.round(p.x),y:Math.round(p.y)});
    t.mouse=point(t.mouse);
    if(t.focus?.x!=null)Object.assign(t.focus,point(t.focus));
    const own=[process.pid,helper?.pid,win?.webContents.getOSProcessId(),settingsWin?.webContents.getOSProcessId()].includes(t.focus?.pid);
    if(!own)lastTelemetry=t;
    else {t={...lastTelemetry,...t,focus:lastTelemetry.focus,focusAgeMs:lastTelemetry.focusAgeMs};}
    const bounds=win.getBounds();const target=gazeTracker.target(t,Date.now(),settings.data.focusTracking);
    const area=screen.getDisplayNearestPoint(target?.x!=null?target:t.mouse).workArea;
    t.target=target;
    t.overlay=bounds;t.screen=area;t.paused=paused;t.typingReactions=settings.data.typingReactions;
    if(editor&&Date.now()-editor.at<8000&&/code|codium|antigravity/i.test(t.focus?.process||''))t.editor={line:editor.line,column:editor.column,language:editor.language};
    send('telemetry',t);
    if(!paused&&!desktopAgent?.running&&settings.data.typingReactions&&!own&&!brain.busy&&Date.now()>quietUntil){
      const reaction=selectReaction(t,Date.now(),lastReaction);
      if(reaction&&!['angry','sad'].includes(brain.emotions.snapshot().emotion)){lastReaction=Date.now();send('reaction',{emotion:reaction.emotion,cue:reaction.cue});}
    }
  });
  helper.on('exit',()=>{nativeInputReady=false;cancelDesktop('The Windows helper stopped. Click cancelled.');for(const request of inputRequests.values()){clearTimeout(request.timer);request.reject(new Error('The Windows helper stopped.'));}inputRequests.clear();if(!quitting)send('status',{tracking:'unavailable'});});
}
async function capture(){
  if(lastTelemetry.focus?.password)throw new Error('A private input is focused. Move to another window before sharing a screenshot.');
  const display=lastTelemetry.focus?.x!=null?screen.getDisplayNearestPoint(lastTelemetry.focus):screen.getPrimaryDisplay();
  return (await captureDisplay(display)).image;
}
async function captureDisplay(display){
  if(nativeInputReady){
    const p=screen.dipToScreenPoint({x:display.bounds.x,y:display.bounds.y});
    const result=await nativeInput({command:'capture',id:crypto.randomUUID(),x:p.x,y:p.y});
    if(result.ok&&result.image)return result;
  }
  const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:1600,height:1000}});
  const source=sources.find(s=>s.display_id===String(display.id))||(sources.length===1?sources[0]:null);
  if(!source||source.thumbnail.isEmpty())throw new Error('I could not capture that screen. Text chat still works.');
  const size=source.thumbnail.getSize();return {image:`data:image/jpeg;base64,${source.thumbnail.toJPEG(85).toString('base64')}`,...size};
}
async function ask(text,withScreen,kind='chat'){
  if(outfits?.busy)throw new Error('She’s getting changed—one moment.');
  if(mock){
    const response={emotion:'neutral',text:'Offline test preview.'};
    send('reply',{...response,kind,hadScreenshot:false,mock:true});return {reply:response};
  }
  const previous=kind==='chat'&&isTaskCorrection(text)&&desktopAgent?.task?.status!=='done'?desktopAgent?.task:null;
  if(kind==='chat'&&desktopAgent?.running){stopDesktopTask();await desktopAgent.done;}
  if(focusGuard?.busy){stopDesktopTask();brain.cancel();for(let i=0;i<30&&brain.busy;i++)await new Promise(resolve=>setTimeout(resolve,50));}
  if(brain.busy)throw new Error('I’m finishing a thought. One moment!');
  quietUntil=Date.now()+45000;lastAmbient=Date.now();voice.stop();send('status',{thinking:true,capturing:withScreen});
  try{
    if(kind==='chat')brain.desktopRules?.learn(text,lastTelemetry.focus?.process||'');
    const ownOutfit=outfitTopic(text,models.list(settings.data.avatarPath))&&(!/vroid/i.test(lastTelemetry.focus?.process||'')||/\b(?:your|ur|yourself|you wear|u wear)\b/i.test(text))&&!previous;
    if(kind==='chat'&&ownOutfit){
      let decision=await brain.desktopTurn({text,allowDesktop:false});
      if(!decision.reply.outfit&&!decision.toolCall&&isDesktopRequest(text)&&models.list(settings.data.avatarPath).some(m=>!m.active))decision=await brain.desktopTurn({text:'Actually carry out his outfit request now using change_outfit. Do not merely promise or open Settings.',task:{goal:text,intent:'outfit',requireTool:true},allowDesktop:false});
      send('reply',{...decision.reply,kind,hadScreenshot:false});
      if(decision.reply.outfit){stopDesktopTask();await outfits.start(decision.reply.outfit);}else voice.speak(decision.reply.text,decision.reply.emotion);return {reply:decision.reply};
    }
    if(kind==='chat'&&(taskTopic(text)&&!isDesktopRequest(text)&&!previous||textOnlyConversation(text))){
      voice.beginWaiting();const reply=await brain.ask({text,kind});voice.speak(reply.text,reply.emotion);return {reply};
    }
    if(kind==='chat'&&settings.data.desktopControl){return await desktopAgent.start(text,{withScreen,enabled:true,previous});}
    if(kind!=='ambient')voice.beginWaiting();
    const image=withScreen?await capture():null;send('status',{capturing:false});const reply=await brain.ask({text,image,context:context(),kind});voice.speak(reply.text,reply.emotion);return {reply};
  }
  finally{voice.endWaiting();send('status',{thinking:false,capturing:false});drainModelAnalysis();}
}
async function askLook(){try{await ask('What do you think about what I’m working on? React to this screenshot naturally. Mention one real detail you can see.',true,'look');}catch(error){send('error',{message:error.message});}}
function startEditorBridge(){
  const token=crypto.randomBytes(32).toString('hex');
  editorServer=http.createServer((req,res)=>{
    if(req.method!=='POST'||req.url!=='/caret'||req.headers.authorization!==`Bearer ${token}`){res.writeHead(403);res.end();return;}
    let body='';req.on('data',chunk=>{body+=chunk;if(body.length>2048)req.destroy();});req.on('end',()=>{try{const e=JSON.parse(body);editor={line:Math.max(1,Number(e.line)||1),column:Math.max(1,Number(e.column)||1),language:String(e.language||'').slice(0,40),at:Date.now()};res.writeHead(204);res.end();}catch{res.writeHead(400);res.end();}});
  });
  editorServer.listen(0,'127.0.0.1',()=>fs.writeFileSync(path.join(LOCAL,'editor-bridge.json'),JSON.stringify({port:editorServer.address().port,token})));
}
function startServices(){
  if(servicesStarted||smoke||!settings.data.onboarded||!startupResult)return;servicesStarted=true;startNative();startEditorBridge();
  if(!mock)void brain.checkConnection().then(result=>{apiConnection=result;send('status',{connection:result});fs.writeFileSync(path.join(LOCAL,'connection-check.json'),JSON.stringify(result));});
  setInterval(()=>{
    if(mock||outfits?.busy||desktopTask||desktopReturning||desktopAgent?.running||!apiConnection?.connected||paused||hidden||!settings.data.ambient||brain.busy||Date.now()<ambientDue||Date.now()<quietUntil||lastTelemetry.focus?.password)return;
    if((lastTelemetry.idleMs||0)>300000)return;
    ambientDue=Date.now()+settings.data.ambientMinutes*60000*(.8+Math.random()*.5);
    const withScreen=settings.data.ambientScreen;
    void ask(withScreen?'Keep me company as my girlfriend with a cute, witty, actually funny little tease or observation inspired by what I’m doing. No cringe tech puns or robotic commentary—just real girlfriend banter. Keep it short.':'Keep me company as my girlfriend with a cute, funny, or sweet little thought. No cringe puns, just honest girlfriend banter. Keep it short.',withScreen,'ambient').catch(e=>send('status',{message:e.message}));
  },10000);
}
let obsConfiguration=Promise.resolve();
function configureObs(){
  return obsConfiguration=obsConfiguration.catch(()=>{}).then(async()=>{
    if(!obsSource)return;
    try{
      if(settings.data.obsEnabled){await obsSource.start(settings.data.obsPort);if(obsSource.port!==settings.data.obsPort)settings.save({obsPort:obsSource.port});}
      else await obsSource.stop();
      send('status',{obs:obsSource.info()});
    }catch(error){send('status',{obs:{...obsSource.info(),error:error.message}});}
  });
}
function greetWhenReady(){
  if(smoke||greetingSent||!desktopReady||!startupResult||!startupGreeting)return;
  greetingSent=true;settings.save({greeted:true});send('reaction',{...startupGreeting,greeting:true});
  if(startupResult.voiceReady)voice.speak(startupGreeting.text,startupGreeting.emotion,'greeting');
  voice.warmCommonPhrases();
}
const describingOutfits=new Map();
async function refreshOutfitAppearance(modelPath,portrait,revision=null){
  const model=models.get(modelPath,settings.data.avatarPath),expected=revision||model.revision,key=modelPath+'@'+expected;
  if(model.analysisReady)return model;
  if(model.revision!==expected)throw new Error('This outfit changed while its portrait was preparing.');
  if(describingOutfits.has(key))return describingOutfits.get(key);
  const pending=(async()=>{const appearance=await brain.describeAppearance(portrait);if(models.revision(modelPath)!==expected)throw new Error('This outfit changed during its description.');const updated=models.update(modelPath,{appearance,appearanceSource:expected});if(settings.data.avatarPath===modelPath)brain.appearance=appearance;send('models-updated',updated);return updated;})().finally(()=>describingOutfits.delete(key));
  describingOutfits.set(key,pending);return pending;
}
function drainModelAnalysis(){
  if(quitting||smoke||!presented||!settings?.data.autoAnalyzeModels||!settings.key()||modelAnalysis.active||brain.busy||desktopAgent?.running||desktopTask||outfits?.busy||!win||win.isDestroyed())return;
  for(const [modelPath,job] of modelAnalysis.queue){
    modelAnalysis.queue.delete(modelPath);
    try{const model=models.get(modelPath);if(model.analysisReady)continue;if(model.revision!==job.revision)continue;}catch{continue;}
    modelAnalysis.active=job;job.timer=setTimeout(()=>{if(modelAnalysis.active!==job)return;modelAnalysis.active=null;send('status',{modelAnalysis:{phase:'error',name:job.model.name,message:'This look could not finish preparing. Re-enable automatic descriptions to retry.'}});drainModelAnalysis();},60000);job.timer.unref?.();
    send('status',{modelAnalysis:{phase:'preparing',name:job.model.name,queued:modelAnalysis.queue.size}});win.webContents.send('model-analysis',{id:job.id,model:job.model,revision:job.revision});return;
  }
}
function watchModelFolder(){
  if(smoke)return;
  if(!settings.data.autoAnalyzeModels){modelObserver?.close();modelAnalysis.queue.clear();clearTimeout(modelAnalysis.active?.timer);modelAnalysis.active=null;return;}
  modelObserver??=new ModelObserver({library:models,onModel:model=>{
    send('models-changed',{});
    if(!model.analysisReady){
      if(settings.data.avatarPath===model.path)brain.appearance='A new model revision is preparing. Do not guess your appearance until its portrait is described.';
      const job={id:crypto.randomUUID(),model,revision:model.revision};modelAnalysis.queue.set(model.path,job);
      send('status',{modelAnalysis:{phase:'queued',name:model.name,queued:modelAnalysis.queue.size}});drainModelAnalysis();
    }
  },onRemoved:modelPath=>{modelAnalysis.queue.delete(modelPath);send('models-changed',{});},onError:error=>send('status',{modelAnalysis:{phase:'error',message:error.message}})});
  modelObserver.start();
}
async function prepareStartup({portrait,retry=false}={}){
  if(retry&&startupResult){startupPromise=null;startupResult=null;}
  if(startupPromise)return startupPromise;
  startupPromise=(async()=>{
    const name=settings.data.name;send('status',{startup:{stage:'voice',message:`${name} is loading her voice…`}});
    const voiceReady=voice.ready().then(()=>true).catch(error=>{send('status',{voice:'unavailable',message:error.message});return false;});
    send('status',{startup:{stage:'phrases',message:`Finding ${name}’s first words…`}});
    let bank=null,phraseError=null;
    try{bank=await phrases.prepare(name,brain,{portrait,avatarPath:settings.data.avatarPath});voice.setPhrases(bank);const current=models.list(settings.data.avatarPath).find(m=>m.active);brain.appearance=current?.appearance||bank.appearance;if(!current?.appearance)models.update(settings.data.avatarPath,{appearance:bank.appearance});startupGreeting=phrases.greeting(brain.emotions.snapshot().emotion,!settings.data.greeted);}
    catch(error){phraseError=error.message;startupGreeting=null;}
    const ready=await voiceReady;
    if(startupGreeting&&ready&&settings.data.voice&&!silent){send('status',{startup:{stage:'cache',message:`Saving ${name}’s hello for next time…`}});try{await voice.cachePhrase(startupGreeting);}catch(error){send('status',{message:error.message});}}
    startupResult={voiceReady:ready,phrasesGenerated:!!bank,phraseError};send('status',{startup:{stage:'ready',message:`${name} is ready.`}});startServices();return startupResult;
  })();return startupPromise;
}
app.whenReady().then(async()=>{
  if(qaProfile)app.setAccessibilitySupportEnabled(true);
  session.defaultSession.setPermissionCheckHandler((_wc,permission)=>permission==='media');
  session.defaultSession.setPermissionRequestHandler((_wc,permission,cb)=>cb(permission==='media'));
  settings=new Settings(LOCAL,safeStorage,{vault:qaProfile?'credentials-qa.bin':'credentials.bin',file:process.argv.includes('--onboarding-check')?`settings-onboarding-${process.pid}.json`:qaProfile?'settings-qa.json':'settings.json'});
  if(obsCheck)settings.save({obsEnabled:true});
  if(process.argv.includes('--task-ui-check'))settings.save({tasksEnabled:true,focusGuard:false});
  obsSource=new ObsSource({directory:LOCAL,onDemand:data=>{if(win&&!win.isDestroyed())win.webContents.send('obs-demand',data);},onChange:info=>send('status',{obs:info})});
  await configureObs();
  app.setName('Vtomo');
  if(process.argv.includes('--enable-voice'))settings.save({voice:true});
  const voiceArgument=process.argv.indexOf('--voice');
  if(voiceArgument>=0){const reference=process.argv[voiceArgument+1];settings.save({voice:true,voiceEngine:'pocket',voiceReference:reference&&!reference.startsWith('--')?reference:'alba'});}
  if(process.argv.includes('--voice-kokoro'))settings.save({voice:true,voiceEngine:'kokoro',voiceStyle:'charming'});
  if(process.argv.includes('--enable-company'))settings.save({ambient:true,ambientScreen:true});
  if(process.env.MARCY_BOOTSTRAP_DEEPSEEK){settings.setKey(process.env.MARCY_BOOTSTRAP_DEEPSEEK);delete process.env.MARCY_BOOTSTRAP_DEEPSEEK;}
  if(process.argv.includes('--configure-key')){app.quit();return;}
  if(process.argv.includes('--personality-check')){
    const probeSettings={data:{...settings.data,name:'Nia'},key:()=>settings.key()},probe=new Brain(probeSettings,()=>{},{fetcher:net.fetch.bind(net)}),checks=[];
    try{
      const hi=await probe.ask({text:'hia',image:'not-a-real-screenshot',context:{app:'SQL editor'}});checks.push({kind:'greeting',reply:hi.text,ok:!hi.hadScreenshot&&!/sql|error|code|editor|screen|folder/i.test(hi.text)});
      const affection=await probe.ask({text:'do u love me'});checks.push({kind:'affection',reply:affection.text,ok:!/coding buddy|just (?:an? )?(?:ai|assistant|friend)|cannot (?:love|feel)|as an ai|prompt file/i.test(affection.text)});
      const unknown=await probe.ask({text:'do you know my name?'});checks.push({kind:'unknown-name',reply:unknown.text,ok:!/wisam|marcel+in|your name is|of course|yeah[ ,.!—-]/i.test(unknown.text)});
      const desktop=await probe.desktopTurn({text:'am i your boyfriend?',allowDesktop:false});checks.push({kind:'desktop-chat',reply:desktop.reply.text,ok:desktop.mode==='chat'&&!desktop.action&&!/coding buddy|just (?:an? )?(?:ai|assistant|friend)|prompt file/i.test(desktop.reply.text)});
      fs.writeFileSync(path.join(LOCAL,'personality-check.json'),JSON.stringify({ok:checks.every(c=>c.ok),checks},null,2));
    }catch(error){fs.writeFileSync(path.join(LOCAL,'personality-check.json'),JSON.stringify({ok:false,error:error.message,checks},null,2));}finally{app.quit();}return;
  }
  if(process.argv.includes('--api-check')){
    const events=[];const probe=new Brain(settings,(type,data)=>{if(type==='reply')events.push(data);},{fetcher:net.fetch.bind(net),memory:new MemoryManager(LOCAL,'memories-qa.json')});
    const connection=await probe.checkConnection(),checkedAt=new Date().toISOString();
    try{
      await probe.ask({text:'Say a brief friendly hello.',kind:'test'});
      await probe.ask({text:'My project codename is Moonleaf. Remember it and acknowledge briefly.',kind:'test'});
      const memory=await probe.ask({text:'What is my project codename? Reply only with the name.',kind:'test'});
      const bitmap=Buffer.alloc(128*128*4);for(let i=0;i<bitmap.length;i+=4){bitmap[i]=30;bitmap[i+1]=30;bitmap[i+2]=230;bitmap[i+3]=255;}
      const image='data:image/png;base64,'+nativeImage.createFromBitmap(bitmap,{width:128,height:128}).toPNG().toString('base64');
      await probe.ask({text:'This is a synthetic test image. What color is it? Answer in five words or fewer.',image,kind:'test'});
      await probe.ask({text:'Keep me company with one short funny joke inspired by this synthetic red image. This is conversation, not a desktop task.',image,kind:'ambient'});
      const snapshot={image,width:128,height:128};
      const conversation=await probe.desktopTurn({text:'What color is this image? I am just asking a question, not asking you to do anything on the computer.',snapshot,allowDesktop:true});
      const desktop=await probe.desktopTurn({text:'This synthetic 128 by 128 image is entirely the red square target. Click its center at image pixel 64,64 for this test.',snapshot,allowDesktop:true});
      fs.writeFileSync(path.join(LOCAL,'api-check.json'),JSON.stringify({ok:conversation.mode==='chat'&&desktop.action?.kind==='click'&&/Moonleaf/i.test(memory.text),checkedAt,connection,model:settings.data.model,memory:memory.text,events,planner:{conversation,desktop},request:probe.lastRequest},null,2));
    }catch(error){fs.writeFileSync(path.join(LOCAL,'api-check.json'),JSON.stringify({ok:false,checkedAt,connection,error:error.message,events},null,2));}
    app.quit();return;
  }
  voice=new Voice(DATA,settings,send,{silent,workerRoot:runtime.workerRoot,nativeBundle:app.isPackaged?path.join(process.resourcesPath,'voice'):path.join(ROOT,'.local/pocket-bundle')});voice.start();
  customVoices=new CustomVoiceManager(DATA);
  models=new ModelLibrary(DATA);
  for(const file of ['Marcy.vrm','Marcy6.vrm']){
    const source=path.join(ROOT,file),dest=path.join(DATA,'models',file);
    if(fs.existsSync(source)&&!fs.existsSync(dest))try{models.import([source]);}catch{}
  }
  if(smoke&&!settings.data.avatarPath)settings.save({name:'Preview',avatarPath:models.list()[0]?.path||''});
  // Preserve existing selections while moving legacy models into the library.
  if(settings.data.avatarPath&&!models.list(settings.data.avatarPath).some(m=>m.active)){
    const legacy=path.resolve(DATA,settings.data.avatarPath);
    if(fs.existsSync(legacy))try{settings.save({avatarPath:models.import([legacy])[0]});}catch{}
  }
  protocol.handle('marcy',request=>{
    const url=new URL(request.url),map={'/index.html':['dist/index.html','text/html'],'/style.css':['dist/style.css','text/css'],'/renderer.js':['dist/renderer.js','text/javascript'],'/mic-worklet.js':['dist/mic-worklet.js','text/javascript']};
    if(url.host!=='app')return new Response('Not found',{status:404});
    if(url.pathname==='/avatar.vrm'||url.pathname==='/model-preview'){
      try{const file=models.resolve(url.pathname==='/avatar.vrm'?settings.data.avatarPath:url.searchParams.get('file'));return new Response(fs.readFileSync(file),{headers:{'Content-Type':'model/gltf-binary','Cache-Control':'no-store'}});}catch{return new Response('Model not found',{status:404});}
    }
    if(/^\/motions\/[A-Za-z0-9_-]+\.vrma$/.test(url.pathname))map[url.pathname]=['assets'+url.pathname,'model/gltf-binary'];
    if(/^\/brand\/(?:icon|wordmark-light|wordmark-dark)\.svg$/.test(url.pathname))map[url.pathname]=['assets'+url.pathname,'image/svg+xml'];
    const entry=map[url.pathname];if(!entry)return new Response('Not found',{status:404});
    try{return new Response(fs.readFileSync(path.resolve(ROOT,entry[0])),{headers:{'Content-Type':entry[1],'Cache-Control':'no-store'}});}catch{return new Response('File not found',{status:404});}
  });
  memory=new MemoryManager(LOCAL,qaProfile?'memories-qa.json':'memories.json');
  tasks=new TaskManager(LOCAL,qaProfile?'tasks-qa.json':'tasks.json');
  brain=new Brain(settings,send,{tasks,fetcher:net.fetch.bind(net),historyFile:path.join(LOCAL,qaProfile?'chat-history-qa.json':'chat-history.json'),emotionFile:path.join(LOCAL,qaProfile?'emotions-qa.json':'emotions.json'),memory});
  brain.desktopRules=new DesktopRules(path.join(LOCAL,qaProfile?'desktop-rules-qa.json':'desktop-rules.json'));
  phrases=new PhraseBook(path.join(LOCAL,qaProfile?'phrases-qa.json':'phrases.json'));
  brain.wardrobe=()=>models.list(settings.data.avatarPath).map(({path,name,description,appearance,active,analysisReady})=>({path,name,description,appearance:analysisReady?appearance:'Awaiting a portrait of this file revision; do not guess.',active,ready:analysisReady}));
  if(phrases.bank?.avatarPath===settings.data.avatarPath){const current=models.list(settings.data.avatarPath).find(m=>m.active);brain.appearance=current?.appearance||phrases.bank.appearance;if(!current?.appearance)models.update(settings.data.avatarPath,{appearance:phrases.bank.appearance});}
  outfits=new OutfitChanger({library:models,settings,voice,send,onState:active=>{if(active)globalShortcut.register('Escape',()=>{outfits.cancel();voice.stop();});else {if(!desktopAgent?.running)globalShortcut.unregister('Escape');drainModelAnalysis();}},onChanged:(model,portrait)=>{brain.appearance=model.appearance||'New outfit selected; its visual description is not available yet. Do not guess.';void refreshOutfitAppearance(model.path,portrait).catch(error=>send('status',{message:error.message}));}});
  createOverlay();
  desktopAgent=new DesktopAgent({
    taskFile:path.join(LOCAL,qaProfile?'desktop-task-qa.json':'desktop-task.json'),
    decide:async input=>{voice.beginWaiting();try{return await brain.desktopTurn(input);}finally{voice.endWaiting();}},capture:taskSnapshot,execute:executeDesktop,release:releaseDesktop,
    say:(reply,hadScreenshot)=>{send('reply',{...reply,kind:'desktop',hadScreenshot});if(reply.outfit){stopDesktopTask();void outfits.start(reply.outfit).catch(error=>send('error',{message:error.message}));}else voice.speak(reply.text,reply.emotion,'desktop');},
    state:state=>{send('status',{desktopTask:state});taskPassThrough();if(state.active)globalShortcut.register('Escape',stopDesktopTask);else {if(!desktopTask)globalShortcut.unregister('Escape');drainModelAnalysis();}}
  });
  focusGuard=new FocusGuard({settings,tasks,
    available:()=>!mock&&!!startupResult&&!!apiConnection?.connected&&desktopReady&&!paused&&!hidden&&!brain.busy&&!desktopAgent?.running&&!desktopTask&&!desktopReturning&&!outfits.busy&&!lastTelemetry.focus?.password&&(lastTelemetry.idleMs||0)<180000,
    snapshot:async()=>{agentTargetWindow=null;const snapshot=await taskSnapshot();return {...snapshot,guardFocus:JSON.stringify([lastTelemetry.focus?.pid,lastTelemetry.focus?.title])};},
    assess:input=>brain.assessFocus(input),
    perform:async(action,snapshot,signal,decision)=>{
      if(signal.aborted||!settings.data.focusGuard||snapshot.guardFocus!==JSON.stringify([lastTelemetry.focus?.pid,lastTelemetry.focus?.title]))return {ok:false};
      const b=snapshot.display.bounds;let target={x:Math.round(b.x+action.x*b.width/snapshot.width),y:Math.round(b.y+action.y*b.height/snapshot.height)};
      const closing=decision.action==='close_tab';
      if(closing){const verified=await nativeInput({command:'browser-tab-target',id:crypto.randomUUID()});if(!verified.ok)return {ok:false};target=screen.screenToDipPoint({x:verified.x,y:verified.y});}
      if(signal.aborted)return {ok:false};const abort=()=>{if(desktopTask?.guardFocus)cancelDesktop('Focus check stopped.');releaseDesktop();};signal.addEventListener('abort',abort,{once:true});
      try{return await walkAndClick(target,{agent:true,guardFocus:snapshot.guardFocus,guardTab:closing});}finally{signal.removeEventListener('abort',abort);releaseDesktop();}
    },
    say:reply=>{send('reply',{...reply,kind:'focus',hadScreenshot:true});voice.speak(reply.text,reply.emotion);},state:focus=>send('status',{focusGuard:focus})});
  const guardTimer=setInterval(()=>void focusGuard.tick(),10000);guardTimer.unref();
  tray=new Tray(nativeImage.createFromPath(path.join(ROOT,'assets/brand/icon-32.png')));tray.setToolTip(settings.data.name+' · Vtomo');tray.on('double-click',focusChat);rebuildTray();
  handle('ready',()=>{return {obs:obsSource.info(),needsOnboarding:!settings.data.onboarded||!models.list(settings.data.avatarPath).some(m=>m.active),voiceState:voice.state,mood:brain.emotions.snapshot(),appearance:phrases.bank?.avatarPath===settings.data.avatarPath?phrases.bank.appearance:null,settings:{...settings.public(),silent,mock},mode:'overlay',smoke,desktop:desktopLayout(),tasks:tasks.snapshot(),memories:memory?memory.list():[]};});
  handle('startup:prepare',wrap(async input=>{
    if(smoke)return {voiceReady:false};
    if(process.argv.includes('--identity-check')){
      await new Promise(resolve=>setTimeout(resolve,150));
      fs.writeFileSync(path.join(LOCAL,'loading-panel.png'),(await win.webContents.capturePage({x:0,y:Math.max(0,desktopLayout().floor-300),width:420,height:300})).toPNG());
      const panel=await win.webContents.executeJavaScript('(()=>{const r=document.getElementById("startup-screen").getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,background:getComputedStyle(document.body).backgroundColor};})()');
      fs.writeFileSync(path.join(LOCAL,'loading-panel-check.json'),JSON.stringify({ok:panel.x<40&&panel.y+panel.height<desktopLayout().floor&&panel.width<400&&panel.background==='rgba(0, 0, 0, 0)',panel,floor:desktopLayout().floor},null,2));
    }
    return prepareStartup(input);
  }));
  handle('startup:present',()=>{presented=true;applyInteractionShape();greetWhenReady();voice.warmCommonPhrases();watchModelFolder();drainModelAnalysis();return {};});
  handle('startup:overlay',()=>{onboardingActive=false;win.setBackgroundColor('#00000000');win.setMinimumSize(1,1);win.setResizable(false);win.setMinimizable(false);win.setSkipTaskbar(true);win.setAlwaysOnTop(true,'screen-saver');dock();return desktopLayout();});
  handle('tasks:get',()=>tasks.snapshot());
  handle('tasks:manage',wrap(async({operation,...args})=>{focusGuard.cancel();const result=brain.applyTaskTool(operation,args);return {result,tasks:tasks.snapshot()};}));
  handle('memories:get',()=>memory?memory.list():[]);
  handle('memories:add',wrap(async text=>{const item=memory?.add(text);send('memories:updated',memory?memory.list():[]);return {ok:true,item,memories:memory?memory.list():[]};}));
  handle('memories:update',wrap(async({id,text})=>{const item=memory.update(id,text);send('memories:updated',memory.list());return {item,memories:memory.list()};}));
  handle('memories:remove',wrap(async id=>{memory?.remove(id);send('memories:updated',memory?memory.list():[]);return {ok:true,memories:memory?memory.list():[]};}));
  handle('memories:clear',wrap(async ()=>{memory?.clear();send('memories:updated',[]);return {ok:true,memories:[]};}));
  handle('desktop:ready',()=>{desktopReady=true;desktopReturning=false;taskPassThrough();startServices();greetWhenReady();if(!desktopTask&&!desktopAgent?.running)globalShortcut.unregister('Escape');return {};});
  handle('desktop:contact',id=>finishDesktop(id));
  handle('desktop:cancel',reason=>{cancelDesktop(reason==='reach'?'I could not reach that point. Click cancelled.':reason==='target'?'That point is outside my screen. Click cancelled.':'Click cancelled.');return {};});
  handle('app:info',()=>({name:'Vtomo',version:app.getVersion(),packaged:app.isPackaged,platform:process.platform}));
  handle('app:models-folder',async()=>({ok:!(await shell.openPath(models.dir))}));
  handle('settings:get',()=>settings.public());
  handle('obs:info',()=>obsSource.info());
  handle('obs:copy',wrap(async()=>{const info=obsSource.info();if(!info.url)throw new Error('Enable the OBS browser source first.');clipboard.writeText(info.url);return info;}));
  ipcMain.on('obs:frame',(event,data)=>{if(event.sender!==win?.webContents||(!(data instanceof ArrayBuffer)&&!ArrayBuffer.isView(data)))return;try{obsSource.publish(data);}catch{}});
  handle('settings:open',()=>{openSettings();return {};});
  handle('settings:save',patch=>{
    const {name,onboarded,greeted,avatarPath,...preferences}=patch||{};
    const onlyAnalysis=Object.keys(preferences).every(key=>['autoAnalyzeModels','obsEnabled'].includes(key));
    if(!onlyAnalysis)stopDesktopTask();
    const previous=JSON.stringify([settings.data.voiceEngine,settings.data.voiceReference,settings.data.voiceStyle,settings.data.studioWarmth]);
    const result=settings.save({...preferences,...(silent?{voice:settings.data.voice}:{})});
    if(!onlyAnalysis){win.webContents.setAudioMuted(silent||!settings.data.voice);if(!settings.data.voice||previous!==JSON.stringify([settings.data.voiceEngine,settings.data.voiceReference,settings.data.voiceStyle,settings.data.studioWarmth]))voice.dispose();voice.start();dock();}
    send('settings',{...result,silent,mock});void configureObs();watchModelFolder();drainModelAnalysis();rebuildTray();return result;
  });
  handle('key:set',wrap(async key=>{settings.setKey(key);apiConnection=await brain.checkConnection();send('settings',settings.public());send('status',{connection:apiConnection});fs.writeFileSync(path.join(LOCAL,'connection-check.json'),JSON.stringify(apiConnection));if(!apiConnection.connected)throw new Error(apiConnection.message);send('status',{identityRefresh:true});watchModelFolder();drainModelAnalysis();return {hasKey:true,connected:true};}));
  handle('avatar:get',()=>{let exists=false;try{models.resolve(settings.data.avatarPath);exists=true;}catch{}return {url:'marcy://app/avatar.vrm',exists,avatarPath:settings.data.avatarPath};});
  handle('models:list',()=>models.list(settings.data.avatarPath));
  handle('models:update',wrap(async({path:modelPath,name,description})=>({model:models.update(modelPath,{name,description})})));
  handle('models:describe',wrap(async({path:modelPath,portrait})=>({model:await refreshOutfitAppearance(modelPath,portrait)})));
  handle('models:analyzed',async({id,portrait,error}={})=>{
    const job=modelAnalysis.active;if(!job||job.id!==id)return {ok:false,error:'This outfit analysis is no longer active.'};
    try{
      if(!settings.data.autoAnalyzeModels)throw new Error('Automatic descriptions are off.');if(error)throw new Error(String(error));
      send('status',{modelAnalysis:{phase:'describing',name:job.model.name}});
      const model=await refreshOutfitAppearance(job.model.path,portrait,job.revision);
      brain.wardrobeUpdates=[...(brain.wardrobeUpdates||[]).filter(m=>m.path!==model.path),{path:model.path,name:model.name,appearance:model.appearance,ready:true}].slice(-6);
      send('status',{modelAnalysis:{phase:'ready',name:model.name,queued:modelAnalysis.queue.size}});return {ok:true,model};
    }catch(error){send('status',{modelAnalysis:{phase:'error',name:job.model.name,message:error.message}});return {ok:false,error:error.message};}
    finally{clearTimeout(job.timer);if(modelAnalysis.active===job)modelAnalysis.active=null;drainModelAnalysis();}
  });
  handle('models:analysis-current',id=>({active:settings.data.autoAnalyzeModels&&modelAnalysis.active?.id===id}));
  handle('outfit:swapped',wrap(async data=>outfits.swapped(data)));
  handle('outfit:hidden',id=>outfits.hidden(id));
  handle('outfit:finished',id=>outfits.finished(id));
  handle('outfit:failed',({id,message})=>{if(outfits.job?.id===id)outfits.cancel(message);return {};});
  handle('models:select',wrap(async modelPath=>{
    if(outfits.busy)throw new Error('Wait until she finishes changing.');const file=models.resolve(modelPath);models.validate(file);settings.save({avatarPath:modelPath});
    stopDesktopTask();voice.stop();startupPromise=null;startupResult=null;greetingSent=true;send('settings',settings.public());if(win&&!win.isDestroyed())win.reload();return {active:modelPath};
  }));
  const uploadModels=wrap(async()=>{
    const choice=await dialog.showOpenDialog(settingsWin||win,{title:'Add your characters',filters:[{name:'VRM characters',extensions:['vrm']}],properties:['openFile','multiSelections']});
    if(choice.canceled||!choice.filePaths.length)return {canceled:true};
    const imported=models.import(choice.filePaths);return {paths:imported,models:models.list(settings.data.avatarPath)};
  });
  handle('models:upload',uploadModels);handle('avatar:import',uploadModels);
  handle('onboarding:complete',wrap(async({name,avatarPath,voice:enableVoice}={})=>{
    if(!settings.data.onboarded&&(typeof name!=='string'||!name.trim()||name.trim().length>50||/[\x00-\x1f<>]/.test(name)))throw new Error('Give her a name of 1–50 characters.');
    models.validate(models.resolve(avatarPath));
    const patch={avatarPath,onboarded:true,...(!settings.data.onboarded?{name:name.trim(),greeted:false}:{})};
    if(typeof enableVoice==='boolean'&&!silent)patch.voice=enableVoice;
    settings.save(patch);app.setName(settings.data.name);win.setTitle(settings.data.name+' — Desktop companion');voice.start();startupPromise=null;startupResult=null;send('settings',{...settings.public(),silent,mock});rebuildTray();return {name:settings.data.name,settings:settings.public()};
  }));
  handle('chat',wrap(async({text,withScreen}={})=>{if(typeof text!=='string'||!text.trim())throw new Error('Type a message first.');return ask(text.slice(0,4000),!!withScreen);}));
  handle('mic:prepare',async()=>{try{await whisper.start();return {ok:true};}catch(error){return {ok:false,error:error.message};}});
  handle('mic:stop',()=>whisper.stop());
  handle('mic:transcribe',async audio=>{try{return {ok:true,text:await whisper.transcribe(audio)};}catch(error){return {ok:false,error:error.message};}});
  handle('look',wrap(async()=>ask('What do you think of what I’m working on? React naturally to one specific thing visible in this screenshot.',true,'look')));
  handle('audio:get-screen-source',wrap(async()=>{const sources=await desktopCapturer.getSources({types:['screen']});return {sourceId:sources[0]?.id||null};}));
  handle('voice:preview',wrap(async()=>{if(silent)return {};const line=phrases.pick('voicePreview');if(!line)throw new Error('Connect DeepSeek to create her voice samples first.');send('reaction',line);voice.speak(line.text,line.emotion);return {};}));
  handle('voice:list-voices', (engine) => customVoices ? customVoices.listVoices(engine || settings.data.voiceEngine) : []);
  handle('voice:upload-custom', wrap(async ({ name, audioBase64, filename, transcript }) => {
    if (!audioBase64) throw new Error('Provide audio file data.');
    const buffer = Buffer.from(audioBase64, 'base64');
    const result = customVoices.saveCustomVoice({ name, buffer, transcript, filename });
    return result;
  }));
  handle('voice:pick-and-upload', wrap(async () => {
    const choice = await dialog.showOpenDialog(settingsWin || win, {
      title: 'Select Voice Reference Audio',
      filters: [{ name: 'Audio Files', extensions: ['wav', 'mp3', 'm4a', 'flac', 'ogg'] }],
      properties: ['openFile']
    });
    if (choice.canceled || !choice.filePaths.length) return { canceled: true };
    const filePath = choice.filePaths[0];
    const buffer = fs.readFileSync(filePath);
    const parsed = path.parse(filePath);
    const result = customVoices.saveCustomVoice({
      name: parsed.name,
      buffer,
      filename: parsed.base
    });
    return { ok: true, ...result };
  }));
  handle('voice:setup-phonon', wrap(async () => {
    return new Promise((resolve) => {
      const script = path.join(runtime.workerRoot, 'app', 'voice', 'setup_phonon.py');
      const cp = spawn('python', ['-u', script, '--data-dir', DATA], {
        windowsHide: true,
        env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
      });
      let out = '', err = '';
      cp.stdout.on('data', d => out += d);
      cp.stderr.on('data', d => err += d);
      cp.on('close', code => {
        try {
          const info = JSON.parse(out.trim().split('\n').pop());
          resolve({ ok: code === 0, info });
        } catch {
          resolve({ ok: code === 0, message: out || err });
        }
      });
      cp.on('error', e => resolve({ ok: false, error: e.message }));
    });
  }));
  handle('character:tap',()=>{if(paused||!desktopReady)return {};const emotion=brain.emotions.snapshot().emotion,line=phrases.pick(['angry','sad'].includes(emotion)?emotion:'tap');if(line){send('reaction',line);voice.speak(line.text,line.emotion);}return {};});
  handle('action',action=>{if(action==='quit')app.quit();else if(action==='menu')tray.popUpContextMenu();else if(action==='pause')pause(!paused);else if(action==='mute'&&!silent){settings.save({voice:!settings.data.voice});voice.stop();voice.start();send('settings',settings.public());rebuildTray();}else if(action==='stop'){stopDesktopTask();voice.stop();brain.cancel();}else if(action==='hide'||action==='show'){hidden=false;win.showInactive();win.moveTop();rebuildTray();}else if(action==='clear'){brain.clearHistory();}else if(action==='reset')dock();return {};});
  ipcMain.on('hit',(event,hit,control)=>{if(event.sender===win?.webContents)taskPassThrough(control===true);});
  ipcMain.on('interaction-shape',(event,rectangles)=>{if(win&&event.sender===win.webContents&&Array.isArray(rectangles)){interactionRects=rectangles;applyInteractionShape();}});
  ipcMain.on('drag',(event,phase)=>{
    if(!win||event.sender!==win.webContents)return;
    if(phase==='start'){dragStart={point:screen.getCursorScreenPoint(),bounds:win.getBounds()};win.setIgnoreMouseEvents(false);}
    else if(phase==='move'&&dragStart){const point=screen.getCursorScreenPoint();const area=screen.getDisplayNearestPoint(point).workArea;const b=dragStart.bounds;win.setPosition(Math.round(Math.max(area.x,Math.min(area.x+area.width-b.width,b.x+point.x-dragStart.point.x))),Math.round(Math.max(area.y,Math.min(area.y+area.height-b.height,b.y+point.y-dragStart.point.y))));}
    else if(phase==='end')dragStart=null;
  });
  if(!smoke){
    globalShortcut.register('CommandOrControl+Shift+Space',()=>void askLook());
    globalShortcut.register('CommandOrControl+Shift+M',focusChat);
    if(!globalShortcut.register('Control+Alt+Space',()=>desktopAgent.running?stopDesktopTask():void walkAndClick()))send('error',{message:`Ctrl+Alt+Space is already used by another app. Close that shortcut and restart ${settings.data.name||'the companion'}.`});
    globalShortcut.register('Control+Alt+Shift+Space',()=>{
      if(!desktopReady||paused||desktopReturning)return;
      stopDesktopTask();const p=screen.getCursorScreenPoint(),display=screen.getDisplayNearestPoint(p);
      if(display.id!==overlayDisplay?.id)dock(display);
      desktopReturning=true;hidden=false;win.showInactive();
      globalShortcut.register('Escape',stopDesktopTask);
      send('desktop-action',{phase:'start',id:'preview',target:{x:p.x-display.bounds.x,y:p.y-display.bounds.y},holdAfterContact:false});
    });
  }
  const refreshDisplay=()=>{cancelDesktop('The display changed. Click cancelled.');dock(screen.getAllDisplays().find(d=>d.id===overlayDisplay?.id)||screen.getPrimaryDisplay());};
  screen.on('display-metrics-changed',refreshDisplay);screen.on('display-removed',refreshDisplay);
  if(process.argv.includes('--ui-check')||process.argv.includes('--package-check'))void(async()=>{
    const packaged=process.argv.includes('--package-check'),pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    try{
      for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript('!!window.__marcyDiagnostics && !document.getElementById("onboarding").hidden'))break;await pause(250);}
      if(packaged){
        const empty=models.list().length===0;startNative();
        for(let i=0;i<100&&!nativeInputReady;i++)await pause(150);
        const info={packaged:app.isPackaged,version:app.getVersion(),dataOutsideInstall:!DATA.startsWith(ROOT),modelsDirectory:models.dir,emptyLibrary:empty,nativeReady:nativeInputReady,nativeExists:fs.existsSync(runtime.native),voiceEngine:settings.data.voiceEngine,bundledVoice:fs.existsSync(path.join(process.resourcesPath,'voice/model.safetensors'))&&fs.existsSync(path.join(process.resourcesPath,'voice/pocket-tts.exe')),workerExists:fs.existsSync(path.join(runtime.workerRoot,'app/voice/pocket_worker.py'))};
        const branding=await win.webContents.executeJavaScript('({onboarding:!document.getElementById("onboarding").hidden,logo:[...document.querySelectorAll(".onboard-wordmark img")].every(i=>i.complete&&i.naturalWidth>0),errors:window.__marcyDiagnostics.errors})');
        if(process.argv.includes('--voice-bundle-check')){
          const probe=new Voice(DATA,settings,()=>{},{workerRoot:runtime.workerRoot,nativeBundle:path.join(process.resourcesPath,'voice')});
          try{await probe.ready();const result=await probe.synth('Local voice is ready.','neutral'),wav=Buffer.from(result.data,'base64');info.bundledVoiceReady=wav.length>1000&&wav.toString('ascii',0,4)==='RIFF';}finally{probe.dispose();}
        }
        let imported=true;if(process.env.VTOMO_TEST_MODEL){const model=models.import([process.env.VTOMO_TEST_MODEL])[0];imported=!!new ModelLibrary(DATA).get(model);}
        fs.writeFileSync(path.join(LOCAL,'package-check.json'),JSON.stringify({ok:info.packaged&&info.dataOutsideInstall&&info.emptyLibrary&&info.nativeReady&&info.workerExists&&info.voiceEngine==='pocket'&&info.bundledVoice&&info.bundledVoiceReady!==false&&branding.onboarding&&branding.logo&&!branding.errors.length&&imported,info,branding,imported},null,2));
      }else{
        openSettings();
        for(let i=0;i<160;i++){if(await settingsWin.webContents.executeJavaScript('document.querySelectorAll("#settings-models .model-thumbnail").length===document.querySelectorAll("#settings-models .model-card").length && [...document.querySelectorAll("#settings-models .model-thumbnail")].every(i=>i.complete&&i.naturalWidth) && !document.getElementById("settings-preview-status").textContent && !document.getElementById("settings-model-preview").hidden'))break;await pause(250);}
        await settingsWin.webContents.executeJavaScript('document.body.scrollTop=0;document.documentElement.scrollTop=0');await pause(1200);
        const state=await settingsWin.webContents.executeJavaScript('({version:document.getElementById("app-version").textContent,thumbnails:document.querySelectorAll(".model-thumbnail").length,models:document.querySelectorAll("#settings-models .model-card").length,preview:!document.getElementById("settings-model-preview").hidden,overflow:document.documentElement.scrollWidth>innerWidth,errors:window.__marcyDiagnostics.errors,logos:[...document.querySelectorAll(".settings-brand img")].every(i=>i.complete&&i.naturalWidth>0)})');
        fs.writeFileSync(path.join(LOCAL,'settings-ui.png'),(await settingsWin.webContents.capturePage()).toPNG());
        settingsWin.setSize(760,850);await pause(500);state.narrowOverflow=await settingsWin.webContents.executeJavaScript('document.documentElement.scrollWidth>innerWidth');
        fs.writeFileSync(path.join(LOCAL,'settings-ui-narrow.png'),(await settingsWin.webContents.capturePage()).toPNG());
        fs.writeFileSync(path.join(LOCAL,'ui-check.json'),JSON.stringify({ok:state.thumbnails===state.models&&state.preview&&state.logos&&!state.errors.length&&!state.overflow&&!state.narrowOverflow&&state.version==='Vtomo '+app.getVersion(),state},null,2));
      }
    }catch(error){fs.writeFileSync(path.join(LOCAL,packaged?'package-check.json':'ui-check.json'),JSON.stringify({ok:false,error:error.message}));}finally{app.quit();}
  })();
  if(process.argv.includes('--onboarding-check'))void(async()=>{
    try{
      for(let i=0;i<80;i++){if(await win.webContents.executeJavaScript('!document.getElementById("onboarding").hidden && !!document.querySelector(".model-card") && !document.getElementById("onboard-preview-status").textContent'))break;await new Promise(resolve=>setTimeout(resolve,500));}
      const captures=[];
      for(let step=0;step<4;step++){
        if(step){await win.webContents.executeJavaScript('document.getElementById("onboard-next").click()');await new Promise(resolve=>setTimeout(resolve,1100));}
        if(step===2)await win.webContents.executeJavaScript('document.getElementById("onboard-name").value="Lumi";document.getElementById("onboard-name").dispatchEvent(new Event("input"))');
        fs.writeFileSync(path.join(LOCAL,`onboarding-${step}.png`),(await win.webContents.capturePage()).toPNG());
        captures.push(await win.webContents.executeJavaScript('({step:document.getElementById("onboarding").dataset.step,errors:window.__marcyDiagnostics.errors,preview:document.getElementById("onboard-preview-status").textContent,overflow:document.documentElement.scrollWidth>innerWidth})'));
      }
      fs.writeFileSync(path.join(LOCAL,'onboarding-check.json'),JSON.stringify({ok:captures.every((c,i)=>c.step===String(i)&&!c.errors.length&&!c.preview&&!c.overflow),captures},null,2));
      if(process.argv.includes('--identity-check')){
        await win.webContents.executeJavaScript('document.getElementById("onboard-finish").click()');
        for(let i=0;i<160;i++){if(await win.webContents.executeJavaScript('!!window.__marcyDiagnostics.startupOutcome && (!document.body.classList.contains("booting") || !!window.__marcyDiagnostics.startupOutcome.phraseError) || !!window.__marcyDiagnostics.errors.length'))break;await new Promise(resolve=>setTimeout(resolve,500));}
        const state=await win.webContents.executeJavaScript('({startup:window.__marcyDiagnostics.startupOutcome,errors:window.__marcyDiagnostics.errors,title:document.title,speaker:document.getElementById("speaker").textContent,booting:document.body.classList.contains("booting"),animation:window.__marcyDiagnostics.animation})');
        fs.writeFileSync(path.join(LOCAL,'identity-check.json'),JSON.stringify({ok:state.startup?.phrasesGenerated&&state.title==='Lumi'&&state.speaker==='LUMI'&&!state.booting&&!state.errors.length,state},null,2));
        fs.writeFileSync(path.join(LOCAL,'identity-check.png'),(await win.webContents.capturePage()).toPNG());
      }
    }catch(error){fs.writeFileSync(path.join(LOCAL,'onboarding-check.json'),JSON.stringify({ok:false,error:error.message}));}finally{app.quit();}
  })();
  if(smoke)setTimeout(async()=>{
    try{
      for(let attempt=0;attempt<45;attempt++){
        const ready=await win.webContents.executeJavaScript('!!window.__marcyDiagnostics?.avatarLoaded || !!window.__marcyDiagnostics?.errors?.length');
        if(ready)break;await new Promise(resolve=>setTimeout(resolve,1000));
      }
      if(process.argv.includes('--task-ui-check')){
        const title='Preview task · finish the little plan',item=tasks.add({title,workApp:'Notes'});send('tasks:updated',tasks.snapshot());
        await win.webContents.executeJavaScript('document.getElementById("dock").classList.add("expanded")');await new Promise(resolve=>setTimeout(resolve,700));
        const initial=await win.webContents.executeJavaScript('({visible:!document.getElementById("task-dock").hidden,opacity:getComputedStyle(document.getElementById("task-dock")).opacity,buttons:document.querySelectorAll(".dock-task button").length})');
        await win.webContents.executeJavaScript('document.querySelector(".dock-task button").click()');await new Promise(resolve=>setTimeout(resolve,250));
        const focused=tasks.activeId===item.id;
        await win.webContents.executeJavaScript('(()=>{const input=document.querySelector(".dock-task-date");input.value="2026-12-01T18:00";input.dispatchEvent(new Event("change"));})()');await new Promise(resolve=>setTimeout(resolve,250));
        const dated=!!tasks.resolve({id:item.id}).dueAt;
        fs.writeFileSync(path.join(LOCAL,'task-panel.png'),(await win.webContents.capturePage()).toPNG());
        await win.webContents.executeJavaScript('document.querySelectorAll(".dock-task button")[1].click()');await new Promise(resolve=>setTimeout(resolve,900));
        const celebrating=await win.webContents.executeJavaScript('document.body.classList.contains("task-celebrating")'),completed=tasks.resolve({id:item.id}).status==='done';
        fs.writeFileSync(path.join(LOCAL,'task-ui-check.json'),JSON.stringify({ok:initial.visible&&Number(initial.opacity)>.9&&focused&&dated&&completed&&celebrating,initial,focused,dated,completed,celebrating,daily:tasks.daily()},null,2));tasks.remove({id:item.id});
      }
      if(obsCheck){
        const info=obsSource.info(),size=desktopLayout(),source=new BrowserWindow({width:size.width,height:size.height,show:false,transparent:true,frame:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
        try{
          await source.loadURL(info.url);let frame=0;
          for(let attempt=0;attempt<80;attempt++){frame=await source.webContents.executeJavaScript('window.vtomoFrame||0');if(frame>3)break;await new Promise(resolve=>setTimeout(resolve,250));}
          const shot=await source.webContents.capturePage(),pixels=shot.toBitmap();let transparent=0,visible=0;for(let i=3;i<pixels.length;i+=4){if(pixels[i]===0)transparent++;else visible++;}
          const state=await source.webContents.executeJavaScript('({background:getComputedStyle(document.body).backgroundColor,canvas:!!document.querySelector("canvas"),text:document.body.innerText})');
          fs.writeFileSync(path.join(LOCAL,'obs-preview.png'),shot.toPNG());source.destroy();
          for(let attempt=0;attempt<20&&obsSource.clients.size;attempt++)await new Promise(resolve=>setTimeout(resolve,50));
          fs.writeFileSync(path.join(LOCAL,'obs-check.json'),JSON.stringify({ok:frame>3&&visible>100&&transparent>visible&&state.text.trim()===''&&obsSource.clients.size===0,frame,visiblePixels:visible,transparentPixels:transparent,state,stoppedWhenUnused:obsSource.clients.size===0,desktopStillProtected:win.isContentProtected()},null,2));
        }finally{if(!source.isDestroyed())source.destroy();}
      }
      if(peekCheck){
        await win.webContents.executeJavaScript('window.__marcyDiagnostics.clearPresentation();window.__marcyDiagnostics.peekFrom(innerWidth*.65)');
        const positions=[];let state;
        for(let attempt=0;attempt<180;attempt++){
          state=await win.webContents.executeJavaScript('({animation:window.__marcyDiagnostics.animation,desktop:window.__marcyDiagnostics.desktop,body:window.__marcyDiagnostics.bodyPoints,errors:window.__marcyDiagnostics.errors})');
          positions.push({x:state.desktop.x,phase:state.desktop.phase,peeking:state.animation.peeking});
          if(state.animation.peeking&&state.desktop.phase==='idle')break;
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        await new Promise(resolve=>setTimeout(resolve,1000));
        state=await win.webContents.executeJavaScript('({animation:window.__marcyDiagnostics.animation,desktop:window.__marcyDiagnostics.desktop,body:window.__marcyDiagnostics.bodyPoints,errors:window.__marcyDiagnostics.errors})');
        const shot=await win.webContents.capturePage();fs.writeFileSync(path.join(LOCAL,'peek-check.png'),shot.toPNG());
        fs.writeFileSync(path.join(LOCAL,'peek-check.json'),JSON.stringify({ok:state.animation.peeking&&state.desktop.x<desktopLayout().width*.15&&positions.every(p=>!p.peeking||p.x<desktopLayout().width*.15),state,positions},null,2));
      }
      if(walkCheck){
        const captures=[];
        const cases=process.argv.includes('--taskbar-only')?['start-button','bottom-left','bottom-right']:['reach','bend','crouch','hop','wall-jump','left-low','right-high'];
        for(const kind of cases){
          const y=kind==='start-button'?'l.floor+24':kind.startsWith('bottom-')?'l.height-2':kind==='reach'?'l.floor-280':kind==='bend'||kind==='left-low'?'l.floor+15':kind==='crouch'?'l.floor-120':kind==='hop'?'l.floor-530':'120';
          const x=kind==='start-button'?'l.width*.3052':kind==='left-low'||kind==='bottom-left'?'18':kind==='right-high'||kind==='bottom-right'?'l.width-18':'l.width*.53';
          await win.webContents.executeJavaScript(`(()=>{const d=window.__marcyDiagnostics,l=d.desktopLayout();d.lastContact=null;d.clearPresentation();d.walkPreview({x:${x},y:${y}});})()`);
          for(let attempt=0;attempt<160;attempt++){
            if(await win.webContents.executeJavaScript('!!window.__marcyDiagnostics.lastContact'))break;
            await new Promise(resolve=>setTimeout(resolve,100));
          }
          captures.push({kind,contact:await win.webContents.executeJavaScript('JSON.parse(JSON.stringify({contact:window.__marcyDiagnostics.lastContact,state:window.__marcyDiagnostics.walkState(),errors:window.__marcyDiagnostics.errors}))')});
          fs.writeFileSync(path.join(LOCAL,`walk-${kind}.png`),(await win.webContents.capturePage()).toPNG());
          for(let attempt=0;attempt<80;attempt++){
            if(await win.webContents.executeJavaScript('window.__marcyDiagnostics.walkState()?.phase === "idle"'))break;
            await new Promise(resolve=>setTimeout(resolve,100));
          }
        }
        fs.writeFileSync(path.join(LOCAL,'walk-check.json'),JSON.stringify(captures,null,2));
        if(captures.some(c=>!c.contact.contact||c.contact.contact.error>=5||c.contact.errors.length))throw new Error('A preview missed its fingertip target. See walk-check.json.');
      }
      if(armCheck){
        const captures=[];
        for(const [kind,x,height,hold] of [['stretch',.5,1.01,false],['small-hop',.55,1.18,false],['jump',.48,1.43,false],['wall-right',.78,1.9,false],['wall-left',.22,1.9,false],['hold',.6,1.8,true],['bottom',.99,-.04,false]]){
          await win.webContents.executeJavaScript(`(()=>{const d=window.__marcyDiagnostics,l=d.desktopLayout();d.lastContact=null;d.clearPresentation();d.beginArmCapture();d.walkPreview({x:l.width*${x},y:Math.max(8,Math.min(l.height-2,l.floor-520*${height}))},'preview',{holdAfterContact:${hold}});})()`);
          for(let attempt=0;attempt<220;attempt++){
            const state=await win.webContents.executeJavaScript('({phase:window.__marcyDiagnostics.walkState()?.phase,age:window.__marcyDiagnostics.walkState()?.age})');
            if(hold&&state.phase==='holding'&&state.age>2)await win.webContents.executeJavaScript('window.__marcyDiagnostics.releasePreview()');
            if(attempt>2&&state.phase==='idle')break;await new Promise(resolve=>setTimeout(resolve,80));
          }
          const frames=await win.webContents.executeJavaScript('window.__marcyDiagnostics.endArmCapture()');
          for(const frame of frames){fs.writeFileSync(path.join(LOCAL,`arm-${kind}-${frame.key}.png`),nativeImage.createFromDataURL(frame.image).toPNG());delete frame.image;}
          captures.push({kind,frames,contact:await win.webContents.executeJavaScript('window.__marcyDiagnostics.lastContact'),errors:await win.webContents.executeJavaScript('window.__marcyDiagnostics.errors')});
        }
        const ok=captures.every(c=>c.contact&&c.contact.error<5&&!c.errors.length);fs.writeFileSync(path.join(LOCAL,'arm-check.json'),JSON.stringify({ok,captures},null,2));
        if(!ok)throw new Error('An arm preview missed its target. See arm-check.json.');
      }
      if(wardrobeCheck){
        const original=settings.data.avatarPath,name=settings.data.name,target=models.list(original).find(m=>!m.active);if(!target)throw new Error('Wardrobe check requires two models.');
        const decision=mock?{reply:{outfit:{path:target.path,wait:{text:'Test wait.',emotion:'happy'},ready:{text:'Test ready.',emotion:'happy'}}}}:await brain.desktopTurn({text:`Please change into the outfit named ${JSON.stringify(target.name)} now.`,allowDesktop:false});
        if(!decision.reply.outfit)throw new Error('The outfit request did not select an available look.');
        await outfits.start(decision.reply.outfit);const phases=[];
        for(let attempt=0;attempt<400;attempt++){
          const state=await win.webContents.executeJavaScript('window.__marcyDiagnostics.outfit');if(state)phases.push(state);
          if(!outfits.busy&&phases.length)break;await new Promise(resolve=>setTimeout(resolve,80));
        }
        const state=await win.webContents.executeJavaScript('({errors:window.__marcyDiagnostics.errors,avatar:window.__marcyDiagnostics.avatarPath,outfit:window.__marcyDiagnostics.outfit})');
        fs.writeFileSync(path.join(LOCAL,'wardrobe-check.json'),JSON.stringify({ok:settings.data.name===name&&settings.data.avatarPath===target.path&&!outfits.busy&&!state.errors.length&&phases.some(s=>s.phase==='hidden')&&phases.some(s=>s.phase==='returning'),original,target:target.path,name,phases,state,generated:decision.reply.outfit},null,2));
        fs.writeFileSync(path.join(LOCAL,'wardrobe-check.png'),(await win.webContents.capturePage()).toPNG());settings.save({avatarPath:original});
      }
      if(inputCheck){
        startNative();
        for(let attempt=0;attempt<40&&!nativeInputReady;attempt++)await new Promise(resolve=>setTimeout(resolve,100));
        let count=0,probeReady=false;const events=[];
        const probe=spawn(path.join(ROOT,'native/bin-check/Marcy.Native.exe'),['--click-probe'],{cwd:ROOT,windowsHide:false,stdio:['ignore','pipe','pipe']});
        readline.createInterface({input:probe.stdout}).on('line',line=>{try{const event=JSON.parse(line);events.push(event);if(event.type==='probe-ready')probeReady=true;if(event.type==='probe-click')count=event.count;}catch{}});
        try{
          for(let attempt=0;attempt<40&&!probeReady;attempt++)await new Promise(resolve=>setTimeout(resolve,100));
          if(!probeReady)throw new Error('The isolated click target did not open.');
          const id=crypto.randomUUID(),p=screen.dipToScreenPoint(screen.getCursorScreenPoint());
          const prepared=await nativeInput({command:'prepare',id,x:p.x,y:p.y,excludePids:[],onlyPid:probe.pid});
          const result=prepared.ok?await nativeInput({command:'click',id}):prepared;
          let typing=null;
          if(result.ok){const typeId=crypto.randomUUID(),proof=await nativeInput({command:'prepare',id:typeId,x:p.x,y:p.y,window:result.window,excludePids:[],onlyPid:probe.pid});typing=proof.ok?await nativeInput({command:'type',id:typeId,text:'Marcy test'}):proof;}
          await new Promise(resolve=>setTimeout(resolve,300));
          const replay=id?await nativeInput({command:'click',id}):null;
          fs.writeFileSync(path.join(LOCAL,'input-check.json'),JSON.stringify({count,result,typing,replay,events},null,2));
        }finally{cancelDesktop();probe.kill();}
      }
      if(learningCheck&&process.argv.includes('--native-learning-check')){
        startNative();for(let attempt=0;attempt<50&&!nativeInputReady;attempt++)await new Promise(resolve=>setTimeout(resolve,100));
        const probe=spawn(path.join(ROOT,'native/bin-check/Marcy.Native.exe'),['--learning-probe'],{cwd:ROOT,windowsHide:false,stdio:['ignore','pipe','pipe']});
        readline.createInterface({input:probe.stdout}).on('line',line=>{try{const event=JSON.parse(line);if(event.type==='probe-ready')qaNativeTarget={...event,state:null};if(event.type==='probe-state'&&qaNativeTarget)qaNativeTarget.state=event;}catch{}});
        try{
          for(let attempt=0;attempt<60&&!qaNativeTarget?.state;attempt++)await new Promise(resolve=>setTimeout(resolve,100));if(!qaNativeTarget?.state)throw new Error('Native practice window did not open.');
          await desktopAgent.start('In this disposable VRoid practice window, click Hairstyle, scroll DOWN inside the Hairstyle Sets list until Moon Bob is visible, select Moon Bob, then set Main Color to #8EC5FF. The color box already supplies its own # prefix: replace the entire existing input with only 8EC5FF. Do all these steps now and verify the selected hair and color.',{withScreen:true,enabled:true});await desktopAgent.done;
          const changed={...qaNativeTarget.state},firstTask=desktopAgent.task;
          await desktopAgent.start('Scroll UP inside the Hairstyle Sets list until Hair 1 is visible. Do not change the selected hairstyle or its color.',{withScreen:true,enabled:true});await desktopAgent.done;
          const after={...qaNativeTarget.state};
          fs.writeFileSync(path.join(LOCAL,'learning-native-check.json'),JSON.stringify({ok:changed.selected==='Moon Bob'&&changed.color==='8EC5FF'&&changed.scrollTop>0&&after.scrollTop===0&&after.selected==='Moon Bob'&&after.color==='8EC5FF',changed,after,firstTask,task:desktopAgent.task,lastRequest:brain.lastRequest},null,2));
        }finally{stopDesktopTask();probe.kill();qaNativeTarget=null;}
      }
      if((agentCheck||interactionCheck||learningCheck)&&!process.argv.includes('--native-learning-check')){
        startNative();for(let attempt=0;attempt<50&&!nativeInputReady;attempt++)await new Promise(resolve=>setTimeout(resolve,100));
        qaTaskWindow=new BrowserWindow({bounds:screen.getPrimaryDisplay().bounds,...screen.getPrimaryDisplay().bounds,frame:false,alwaysOnTop:true,show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
        await qaTaskWindow.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(learningCheck?learningPage():`<!doctype html><html><body style="margin:0;background:#161927;color:#efedf7;font:24px Segoe UI"><h1 style="margin:42px">Marcy · local interaction test</h1><p style="margin:42px;color:#b6b4ca">This is a disposable draft form, not a Git repository.</p><div style="position:absolute;left:58%;top:140px;width:480px"><label for="summary">Commit summary</label><input id="summary" placeholder="Enter a draft summary" style="display:block;margin-top:15px;width:440px;padding:20px;font:24px Segoe UI;border:2px solid #b4a0ff;border-radius:8px"><button id="save" style="display:block;margin-top:90px;padding:18px 30px;font:24px Segoe UI;background:#b4a0ff;border:0;border-radius:8px">Save draft</button><p id="result" style="color:#9ee7b2"></p></div><script>window.clicks=0;document.getElementById('save').onclick=()=>{window.clicks++;document.getElementById('result').textContent='Draft saved: '+document.getElementById('summary').value;};</script></body></html>`));
        qaTaskWindow.show();qaTaskWindow.setAlwaysOnTop(true,'screen-saver');qaTaskWindow.focus();win.showInactive();win.setAlwaysOnTop(true,'screen-saver');win.moveTop();
        await new Promise(resolve=>setTimeout(resolve,300));
        try{
          if(learningCheck){
            if(process.argv.includes('--background-check'))win.focus();
            await desktopAgent.start('In this disposable VRoid practice window, click Hairstyle, scroll DOWN inside the Hairstyle Sets list until Moon Bob is visible, select Moon Bob, then set Main Color to #8EC5FF. The color box already supplies its own # prefix: replace the entire existing input with only 8EC5FF. Do all these steps now and verify the selected hair and color.',{withScreen:true,enabled:true});
            await desktopAgent.done;
            const changed=await qaTaskWindow.webContents.executeJavaScript('({selected:window.selected,color:document.getElementById("color").value,scrollTop:document.getElementById("hair-grid").scrollTop,tab:!document.getElementById("panel").hidden})');
            await desktopAgent.start('Scroll UP inside the Hairstyle Sets list until Hair 1 is visible. Do not change the selected hairstyle or its color.',{withScreen:true,enabled:true});await desktopAgent.done;
            const after=await qaTaskWindow.webContents.executeJavaScript('({selected:window.selected,color:document.getElementById("color").value,scrollTop:document.getElementById("hair-grid").scrollTop})');
            fs.writeFileSync(path.join(LOCAL,'learning-check.json'),JSON.stringify({ok:changed.selected==='Moon Bob'&&changed.color==='8EC5FF'&&changed.scrollTop>0&&after.scrollTop===0&&after.selected==='Moon Bob'&&after.color==='8EC5FF',changed,after,task:desktopAgent.task,lastRequest:brain.lastRequest},null,2));
          }else if(interactionCheck){
            const snapshot={display:{bounds:qaTaskWindow.getContentBounds()},width:qaTaskWindow.getContentBounds().width,height:qaTaskWindow.getContentBounds().height};
            win.focus();
            for(const action of [{kind:'type',element:'summary',text:'A small step for Marcy'},{kind:'click',element:'save'}]){
              if(action.element){const point=await qaTaskWindow.webContents.executeJavaScript(`(()=>{const r=document.getElementById(${JSON.stringify(action.element)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);Object.assign(action,point);}
              const result=await executeDesktop(action,snapshot,new AbortController().signal);
              if(!result?.ok)throw new Error(result?.message||'The animated test action failed.');
              await new Promise(resolve=>setTimeout(resolve,500));
            }
            releaseDesktop();
          }else{
            await desktopAgent.start('Please enter "A small step for Marcy" into the Commit summary field and click Save draft. This is only a local test; do not make a Git commit.',{withScreen:true,enabled:true});
            await desktopAgent.done;
          }
          const outcome=learningCheck?null:await qaTaskWindow.webContents.executeJavaScript('({text:document.getElementById("summary").value,result:document.getElementById("result").textContent,clicks:window.clicks,focused:document.activeElement.id,hasFocus:document.hasFocus()})');
          const interaction=learningCheck?null:await checkVisibleInteraction();
          if(!learningCheck)fs.writeFileSync(path.join(LOCAL,interactionCheck?'interaction-check.json':'agent-check.json'),JSON.stringify({ok:outcome.text==='A small step for Marcy'&&outcome.clicks===1&&interaction.ok,outcome,interaction,frames:qaTaskFrames,lastInput:lastDesktopResult,messages:brain.history},null,2));
          const saved=await Promise.race([qaTaskWindow.webContents.capturePage(),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);if(saved)fs.writeFileSync(path.join(LOCAL,'agent-saved.png'),saved.toPNG());
        }finally{stopDesktopTask();qaTaskWindow.destroy();qaTaskWindow=null;}
      }
      if(poseCheck){
        const captures=[];
        await win.webContents.executeJavaScript('window.__marcyDiagnostics.clearPresentation()');
        const allMotions=await win.webContents.executeJavaScript('window.__marcyDiagnostics.allMotions()');
        const motions=standingCheck?allMotions.filter(m=>m.featured).flatMap(m=>[1.4,4,7.5].map(at=>({...m,at}))):allMotions;
        for(const motion of motions){
          const name=motion.id;
          await win.webContents.executeJavaScript(`window.__marcyDiagnostics.previewPose(${JSON.stringify(name)},${motion.at||1.4})`);
          await win.webContents.executeJavaScript('window.__marcyDiagnostics.clearPresentation()');
          await new Promise(resolve=>setTimeout(resolve,180));
          const shot=await win.webContents.capturePage();fs.writeFileSync(path.join(LOCAL,`pose-${name}${motion.at?'-'+motion.at:''}.png`),shot.toPNG());
          captures.push({name,diagnostics:await win.webContents.executeJavaScript('JSON.parse(JSON.stringify(window.__marcyDiagnostics))')});
        }
        await win.webContents.executeJavaScript('window.__marcyDiagnostics.resumeAuto();window.__marcyDiagnostics.setTelemetry({idleMs:50,focusAgeMs:50,instantWpm:126,burstWpm:80,wpm:65,typingReactions:true,typingStreakMs:20000,streakKeys:125})');
        await new Promise(resolve=>setTimeout(resolve,1400));
        const shot=await win.webContents.capturePage();fs.writeFileSync(path.join(LOCAL,'pose-fast-typing.png'),shot.toPNG());
        captures.push({name:'fast-typing',diagnostics:await win.webContents.executeJavaScript('JSON.parse(JSON.stringify(window.__marcyDiagnostics))')});
        fs.writeFileSync(path.join(LOCAL,'pose-check.json'),JSON.stringify(captures,null,2));
      }
      const result=await win.webContents.executeJavaScript('JSON.parse(JSON.stringify(window.__marcyDiagnostics || {}))');
      fs.writeFileSync(path.join(LOCAL,'smoke-result.json'),JSON.stringify({result,bounds:win.getBounds(),alwaysOnTop:win.isAlwaysOnTop(),audioMuted:win.webContents.isAudioMuted(),voiceWorkerRunning:!!voice.proc,silent,mock,settings:settings.public()},null,2));
      const shot=await Promise.race([win.webContents.capturePage(),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);if(shot)fs.writeFileSync(path.join(LOCAL,'preview.png'),shot.toPNG());
    }catch(error){fs.writeFileSync(path.join(LOCAL,'smoke-result.json'),JSON.stringify({error:error.message,stack:error.stack}));}finally{setTimeout(()=>app.exit(0),1500);app.quit();}
  },14000);
  if(process.argv.includes('--verify'))setTimeout(async()=>{
    for(let attempt=0;attempt<60&&!desktopReady;attempt++)await new Promise(resolve=>setTimeout(resolve,1000));
    const diagnostics=await win.webContents.executeJavaScript('JSON.parse(JSON.stringify(window.__marcyDiagnostics || {}))');
    fs.writeFileSync(path.join(LOCAL,'live-check.json'),JSON.stringify({diagnostics,visible:win.isVisible(),alwaysOnTop:win.isAlwaysOnTop(),opacity:win.getOpacity(),unexpectedHides,interactionRegions:interactionRects.length,nativeRunning:!!helper&&!helper.killed,nativeInputReady,desktopReady,desktopControl:settings.data.desktopControl,audioMuted:win.webContents.isAudioMuted(),voiceWorkerRunning:!!voice.proc,voiceEngine:settings.data.voiceEngine,cachedWaitingClips:voice.fillerCache.size,company:settings.data.ambient,companyScreen:settings.data.ambientScreen,shortcuts:{click:globalShortcut.isRegistered('Control+Alt+Space'),preview:globalShortcut.isRegistered('Control+Alt+Shift+Space')},focusSource:lastTelemetry.focus?.source,hasTelemetry:!!lastTelemetry.type,bounds:win.getBounds()},null,2));
    const shot=await win.webContents.capturePage();fs.writeFileSync(path.join(LOCAL,'live-preview.png'),shot.toPNG());
  },18000);
  if(process.argv.includes('--verify-models'))void(async()=>{
    for(let attempt=0;attempt<120;attempt++){
      if(presented&&modelObserver?.watcher&&!modelAnalysis.active&&!modelAnalysis.queue.size&&modelObserver.seen.size)break;
      await new Promise(resolve=>setTimeout(resolve,1000));
    }
    const looks=models.list(settings.data.avatarPath).map(({path,name,analysisReady,appearance})=>({path,name,analysisReady,appearance}));
    fs.writeFileSync(path.join(LOCAL,'model-analysis-check.json'),JSON.stringify({ok:!!modelObserver?.watcher&&looks.every(m=>m.analysisReady),watching:!!modelObserver?.watcher,queued:modelAnalysis.queue.size,active:modelAnalysis.active?.model.path,looks,readyOutfits:brain.wardrobeUpdates||[]},null,2));
  })();
  if(process.argv.includes('--music-check'))setTimeout(async()=>{
    const sample=path.join(LOCAL,'voice-preview.wav');if(!fs.existsSync(sample))return;
    const probe=spawn(path.join(ROOT,'native/bin/Marcy.Native.exe'),['--audio-check',sample],{cwd:ROOT,windowsHide:true,stdio:'ignore'});
    try{await new Promise(resolve=>setTimeout(resolve,1500));const state=await win.webContents.executeJavaScript('JSON.parse(JSON.stringify(window.__marcyDiagnostics.animation))');fs.writeFileSync(path.join(LOCAL,'music-check.json'),JSON.stringify({ok:!!state.music?.active&&state.dancing,state,visible:win.isVisible(),alwaysOnTop:win.isAlwaysOnTop()},null,2));}
    finally{setTimeout(()=>probe.kill(),1800);}
  },21000);
  if(process.argv.includes('--verify-music'))void(async()=>{
    try{
      for(let attempt=0;attempt<90;attempt++){
        if(nativeInputReady&&presented&&await win.webContents.executeJavaScript('!!window.__marcyDiagnostics.danceLibraryReady'))break;
        await new Promise(resolve=>setTimeout(resolve,500));
      }
      const samples=[];
      for(let i=0;i<40;i++){
        samples.push(await win.webContents.executeJavaScript('({audio:window.__marcyDiagnostics.audio,animation:window.__marcyDiagnostics.animation,errors:window.__marcyDiagnostics.errors})'));
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      fs.writeFileSync(path.join(LOCAL,'music-resume-check.json'),JSON.stringify({ok:samples.some(s=>s.animation?.dancing&&s.animation.music?.active&&!s.animation.danceIntent?.manual),samples},null,2));
    }catch(error){fs.writeFileSync(path.join(LOCAL,'music-resume-check.json'),JSON.stringify({ok:false,error:error.message}));}
  })();
  if(process.argv.includes('--speech-check'))setTimeout(async()=>{
    voice.stop();const baseline=await win.webContents.executeJavaScript('window.__marcyDiagnostics.speechPlayback?.length||0');
    voice.speak('Okay, I am right here.','soft');voice.speak('Ready for the next thing.','okay');
    let events=[];
    for(let attempt=0;attempt<150;attempt++){
      events=await win.webContents.executeJavaScript(`(window.__marcyDiagnostics.speechPlayback||[]).slice(${baseline})`);
      if(events.filter(e=>e.phase==='end').length>=2)break;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    const [start1,end1,start2,end2]=events;
    fs.writeFileSync(path.join(LOCAL,'speech-check.json'),JSON.stringify({ok:!!end2&&start1.phase==='start'&&end1.phase==='end'&&start2.phase==='start'&&end2.phase==='end'&&end1.at<=start2.at,engine:settings.data.voiceEngine,reference:path.basename(voice.reference()),events},null,2));
  },21000);
  if(process.argv.includes('--start-check'))setTimeout(async()=>{
    quietUntil=Date.now()+60000;
    try{
      for(let attempt=0;attempt<60&&(!desktopReady||!nativeInputReady);attempt++)await new Promise(resolve=>setTimeout(resolve,1000));
      const initial=await nativeInput({command:'shell-state',id:crypto.randomUUID()});
      let target=await nativeInput({command:'start-location',id:crypto.randomUUID()});
      if(!target.ok)throw new Error(target.message);
      let click=initial.startOpen?{ok:true,message:'Start already open'}:await walkAndClick(screen.screenToDipPoint({x:target.x,y:target.y}),{agent:true});
      await new Promise(resolve=>setTimeout(resolve,900));
      let shell=await nativeInput({command:'shell-state',id:crypto.randomUUID()});
      const updated=await nativeInput({command:'start-location',id:crypto.randomUUID()});
      const targetMoved=updated.ok&&Math.hypot(updated.x-target.x,updated.y-target.y)>4;
      if(click?.ok&&!shell.startOpen&&targetMoved){
        target=updated;click=await walkAndClick(screen.screenToDipPoint({x:target.x,y:target.y}),{agent:true});
        await new Promise(resolve=>setTimeout(resolve,900));shell=await nativeInput({command:'shell-state',id:crypto.randomUUID()});
      }
      releaseDesktop();
      const contact=await win.webContents.executeJavaScript('({lastContact:window.__marcyDiagnostics.lastContact,reachInfo:window.__marcyDiagnostics.reachInfo})');
      fs.writeFileSync(path.join(LOCAL,'start-check.json'),JSON.stringify({ok:!!click?.ok&&shell.startOpen&&win.isVisible(),click,target:{x:target.x,y:target.y},targetMoved,contact,startOpen:shell.startOpen,startSelected:shell.startSelected,foregroundProcess:shell.foregroundProcess,windowName:shell.windowName,overlayFocused:win.isFocused(),visible:win.isVisible(),opacity:win.getOpacity(),unexpectedHides},null,2));
    }catch(error){releaseDesktop();fs.writeFileSync(path.join(LOCAL,'start-check.json'),JSON.stringify({ok:false,error:error.message,visible:win.isVisible()}));}
  },26000);
});
app.on('second-instance',()=>{if(win){hidden=false;win.showInactive();rebuildTray();}});
app.on('window-all-closed',()=>{});
app.on('before-quit',()=>{quitting=true;whisper.stop();void obsSource?.stop();modelObserver?.close();clearTimeout(modelAnalysis.active?.timer);stopDesktopTask();clearInterval(agentMonitor);voice?.dispose();helper?.kill();editorServer?.close();globalShortcut.unregisterAll();});
