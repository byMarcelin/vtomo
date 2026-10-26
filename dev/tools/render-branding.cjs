// Render vectors and a real local VRM in a synthetic desktop. Never captures the desktop.
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.resolve(__dirname,'../..'),OUTPUT=path.join(ROOT,'assets/readme'),BRAND=path.join(ROOT,'assets/brand'),LOCAL=path.join(ROOT,'.local/branding');
if(!process.versions.electron){
  const {spawn}=require('node:child_process'),env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  const child=spawn(require('electron'),[__filename,...process.argv.slice(2)],{cwd:ROOT,env,windowsHide:true,stdio:'inherit'});child.on('exit',code=>process.exit(code??1));
}else{
  const {app,BrowserWindow,protocol,nativeImage}=require('electron');const {build}=require('esbuild');
  fs.mkdirSync(LOCAL,{recursive:true});fs.mkdirSync(OUTPUT,{recursive:true});app.setPath('userData',path.join(LOCAL,'electron'));app.commandLine.appendSwitch('force-device-scale-factor','1');
  protocol.registerSchemesAsPrivileged([{scheme:'marcy',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  app.whenReady().then(async()=>{
    let studio,utility;
    try{
      await build({entryPoints:[path.join(ROOT,'dev/branding/render.js')],bundle:true,format:'esm',outfile:path.join(LOCAL,'demo.bundle.js'),target:'chrome140'});
      const settings=JSON.parse(fs.readFileSync(path.join(ROOT,'.local/settings.json'),'utf8')),selection=process.argv.indexOf('--model'),model=selection>=0?process.argv[selection+1]:settings.avatarPath;
      const {ModelLibrary}=require('../../app/main/models.cjs'),library=new ModelLibrary(ROOT),modelFile=library.resolve(model);library.validate(modelFile);
      const alternateIndex=process.argv.indexOf('--alternate-model'),alternate=alternateIndex>=0?process.argv[alternateIndex+1]:model,alternateFile=library.resolve(alternate);library.validate(alternateFile);
      protocol.handle('marcy',request=>{
        const url=new URL(request.url),routes={'/demo.html':['dev/branding/demo.html','text/html'],'/demo.css':['dev/branding/demo.css','text/css'],'/demo.js':['.local/branding/demo.bundle.js','text/javascript'],'/model.vrm':[path.relative(ROOT,modelFile),'model/gltf-binary'],'/model-alt.vrm':[path.relative(ROOT,alternateFile),'model/gltf-binary']};
        if(url.host!=='app')return new Response('Not found',{status:404});
        if(/^\/brand\/[a-z-]+\.svg$/.test(url.pathname))routes[url.pathname]=['assets'+url.pathname,'image/svg+xml'];
        if(/^\/motions\/[A-Za-z0-9_-]+\.vrma$/.test(url.pathname))routes[url.pathname]=['assets'+url.pathname,'model/gltf-binary'];
        const entry=routes[url.pathname];if(!entry)return new Response('Not found',{status:404});
        try{return new Response(fs.readFileSync(path.join(ROOT,entry[0])),{headers:{'Content-Type':entry[1]}});}catch{return new Response('Local asset unavailable',{status:404});}
      });
      const preferences={sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false};
      utility=new BrowserWindow({width:1600,height:960,show:false,transparent:true,frame:false,webPreferences:preferences});await utility.loadURL('data:text/html,<html><body></body></html>');
      async function svgImage(file,width,height){
        const source='data:image/svg+xml;base64,'+fs.readFileSync(file).toString('base64');
        const data=await utility.webContents.executeJavaScript(`(async()=>{const image=new Image();image.src=${JSON.stringify(source)};await image.decode();const canvas=document.createElement('canvas');canvas.width=${width};canvas.height=${height};canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/png');})()`);return Buffer.from(data.split(',')[1],'base64');
      }
      const frames=[];
      for(const size of [16,32,48,64,128,256]){const bytes=await svgImage(path.join(BRAND,'icon.svg'),size,size);fs.writeFileSync(path.join(BRAND,`icon-${size}.png`),bytes);frames.push({size,bytes});}
      const header=Buffer.alloc(6+16*frames.length);header.writeUInt16LE(1,2);header.writeUInt16LE(frames.length,4);let offset=header.length;
      frames.forEach(({size,bytes},index)=>{const at=6+index*16;header[at]=size===256?0:size;header[at+1]=header[at];header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6);header.writeUInt32LE(bytes.length,at+8);header.writeUInt32LE(offset,at+12);offset+=bytes.length;});
      fs.writeFileSync(path.join(BRAND,'vtomo.ico'),Buffer.concat([header,...frames.map(f=>f.bytes)]));
      for(const variant of ['light','dark','black'])fs.writeFileSync(path.join(BRAND,`wordmark-${variant}.png`),await svgImage(path.join(BRAND,`wordmark-${variant}.svg`),1220,248));
      studio=new BrowserWindow({width:1600,height:960,show:false,transparent:false,frame:false,backgroundColor:'#1b1423',webPreferences:preferences});
      const errors=[];studio.webContents.on('console-message',event=>{if(event.level==='error'||event.level>=2)errors.push(event.message);});await studio.loadURL('marcy://app/demo.html');
      for(let i=0;i<120;i++){if(await studio.webContents.executeJavaScript('!!window.demoReady'))break;await wait(250);}
      if(!await studio.webContents.executeJavaScript('!!window.demoReady'))throw new Error('3D demo did not load: '+errors.join('; '));
      const report=[];
      for(const [scene,file,time] of [['desktop','desktop.webp',1.4],['dancing','dancing.webp',3.2],['onboarding','onboarding.webp',1.5],['wardrobe','wardrobe.webp',1.4],['desktop-ui','desktop-ui.webp',1.4],['overview','overview.webp',1.5]]){
        const state=await studio.webContents.executeJavaScript(`window.demo.render(${JSON.stringify(scene)},${time})`);await wait(200);
        const shot=await studio.webContents.capturePage();
        const image=shot.toDataURL(),webp=await utility.webContents.executeJavaScript(`(async()=>{const image=new Image();image.src=${JSON.stringify(image)};await image.decode();const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext('2d').drawImage(image,0,0);return canvas.toDataURL('image/webp',.91);})()`);
        const bytes=Buffer.from(webp.split(',')[1],'base64');fs.writeFileSync(path.join(OUTPUT,file),bytes);report.push({...state,file,bytes:bytes.length});
      }
      fs.writeFileSync(path.join(LOCAL,'render-check.json'),JSON.stringify({ok:!errors.length,renderer:'Three.js · real local VRM',syntheticDesktop:true,desktopCapture:false,generatedCharacterUsed:false,model:library.get(model).name,alternateModel:library.get(alternate).name,errors,images:report},null,2));
      console.log(JSON.stringify({icons:frames.map(f=>({size:f.size,bytes:f.bytes.length})),images:report,errors},null,2));
    }catch(error){console.error(error);process.exitCode=1;}
    finally{studio?.destroy();utility?.destroy();app.exit(process.exitCode||0);}
  });
}
