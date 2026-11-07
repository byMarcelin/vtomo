const {contextBridge,ipcRenderer}=require('electron');
const invoke=(channel)=>(...args)=>ipcRenderer.invoke(channel,...args);
contextBridge.exposeInMainWorld('marcy',{
  appInfo:invoke('app:info'),openModelsFolder:invoke('app:models-folder'),obsInfo:invoke('obs:info'),copyObsUrl:invoke('obs:copy'),obsFrame:bytes=>ipcRenderer.send('obs:frame',bytes),
  ready:invoke('ready'),chat:invoke('chat'),look:invoke('look'),settings:invoke('settings:get'),saveSettings:invoke('settings:save'),setKey:invoke('key:set'),importAvatar:invoke('avatar:import'),openSettings:invoke('settings:open'),action:invoke('action'),voicePreview:invoke('voice:preview'),getScreenAudioSource:invoke('audio:get-screen-source'),
  ready:invoke('ready'),chat:invoke('chat'),look:invoke('look'),settings:invoke('settings:get'),saveSettings:invoke('settings:save'),setKey:invoke('key:set'),importAvatar:invoke('avatar:import'),openSettings:invoke('settings:open'),action:invoke('action'),voicePreview:invoke('voice:preview'),listVoices:invoke('voice:list-voices'),uploadCustomVoice:invoke('voice:upload-custom'),pickAndUploadVoice:invoke('voice:pick-and-upload'),setupPhonon:invoke('voice:setup-phonon'),getScreenAudioSource:invoke('audio:get-screen-source'),
  listModels:invoke('models:list'),selectModel:invoke('models:select'),uploadModel:invoke('models:upload'),completeOnboarding:invoke('onboarding:complete'),completeModelAnalysis:invoke('models:analyzed'),modelAnalysisCurrent:invoke('models:analysis-current'),
  updateModel:invoke('models:update'),describeModel:invoke('models:describe'),outfitHidden:invoke('outfit:hidden'),outfitSwapped:invoke('outfit:swapped'),outfitFinished:invoke('outfit:finished'),outfitFailed:invoke('outfit:failed'),
  prepareStartup:invoke('startup:prepare'),presentStartup:invoke('startup:present'),enterOverlay:invoke('startup:overlay'),tap:invoke('character:tap'),
  getTasks:invoke('tasks:get'),manageTask:invoke('tasks:manage'),getMemories:invoke('memories:get'),addMemory:invoke('memories:add'),updateMemory:invoke('memories:update'),removeMemory:invoke('memories:remove'),clearMemories:invoke('memories:clear'),
  hit:(active,control=false)=>ipcRenderer.send('hit',!!active,!!control),
  interactionShape:rectangles=>ipcRenderer.send('interaction-shape',rectangles),
  drag:(phase)=>ipcRenderer.send('drag',phase),
  desktopReady:invoke('desktop:ready'),desktopContact:invoke('desktop:contact'),cancelDesktop:invoke('desktop:cancel'),
  on:(channel,fn)=>{if(!['tasks:updated','task-celebration','telemetry','reply-part','reply','reaction','status','settings','audio','stop-audio','error','desktop-layout','desktop-action','memories:updated','mood','outfit-change','models-updated','models-changed','model-analysis','obs-demand'].includes(channel))return()=>{};const listener=(_e,data)=>fn(data);ipcRenderer.on(channel,listener);return()=>ipcRenderer.removeListener(channel,listener);},
  getAvatar:invoke('avatar:get')
});
