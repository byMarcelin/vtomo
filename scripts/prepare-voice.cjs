const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {Readable,Transform}=require('node:stream'),{pipeline}=require('node:stream/promises');
const root=path.resolve(__dirname,'..'),bundle=path.join(root,'.local/pocket-bundle'),downloads=path.join(root,'.local/voice-downloads'),manifest=require('../app/voice/bundle-manifest.json');
async function digest(file){const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);return hash.digest('hex');}
async function valid(file,sha,bytes){try{return (!bytes||fs.statSync(file).size===bytes)&&await digest(file)===sha;}catch{return false;}}
async function download(entry,destination){
  if(await valid(destination,entry.sha256,entry.bytes))return;
  const cached=path.join(os.homedir(),'.cache/huggingface/hub/models--kyutai--pocket-tts-without-voice-cloning/blobs',entry.sha256);
  if(await valid(cached,entry.sha256,entry.bytes)){fs.copyFileSync(cached,destination);console.log('Reused verified public voice asset: '+entry.name);return;}
  console.log('Downloading '+(entry.name||'Pocket engine')+'…');const response=await fetch(entry.url,{signal:AbortSignal.timeout(600000)});if(!response.ok)throw new Error('Voice download returned HTTP '+response.status);
  const temporary=destination+'.partial',hash=crypto.createHash('sha256');let count=0,last=0;
  const meter=new Transform({transform(chunk,_encoding,next){count+=chunk.length;hash.update(chunk);if(count>entry.bytes){next(new Error('Voice asset exceeded its expected size.'));return;}if(count-last>40*1024**2){console.log(Math.round(count/entry.bytes*100)+'%');last=count;}next(null,chunk);}});
  await pipeline(Readable.fromWeb(response.body),meter,fs.createWriteStream(temporary));if(count!==entry.bytes||hash.digest('hex')!==entry.sha256){fs.unlinkSync(temporary);throw new Error('Voice download checksum mismatch.');}fs.renameSync(temporary,destination);
}
async function prepare(){
  if(process.platform!=='win32')throw new Error('The bundled voice build currently targets Windows x64.');fs.mkdirSync(bundle,{recursive:true});fs.mkdirSync(downloads,{recursive:true});
  const engine=manifest.engine,executable=path.join(bundle,'pocket-tts.exe'),license=path.join(bundle,'LICENSE-pocket-tts');
  if(!await valid(executable,engine.executableSha256)||!await valid(license,engine.licenseSha256)){
    const archive=path.join(downloads,'pocket-engine.zip'),extracted=path.join(downloads,'engine');await download({...engine,name:'Pocket TTS engine'},archive);
    const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','Expand-Archive -LiteralPath $env:VTOMO_VOICE_ARCHIVE -DestinationPath $env:VTOMO_VOICE_EXTRACT -Force'],{windowsHide:true,stdio:'inherit',env:{...process.env,VTOMO_VOICE_ARCHIVE:archive,VTOMO_VOICE_EXTRACT:extracted}});if(result.status!==0)throw new Error('Could not extract the voice engine.');
    fs.copyFileSync(path.join(extracted,engine.directory,'pocket-tts.exe'),executable);fs.copyFileSync(path.join(extracted,engine.directory,'LICENSE'),license);
    if(!await valid(executable,engine.executableSha256)||!await valid(license,engine.licenseSha256))throw new Error('Voice engine checksum mismatch.');
  }
  for(const entry of manifest.files)await download(entry,path.join(bundle,entry.name));
  fs.copyFileSync(path.join(root,'app/voice/bundle-manifest.json'),path.join(bundle,'manifest.json'));fs.copyFileSync(path.join(root,'app/voice/NOTICES.md'),path.join(bundle,'NOTICES.md'));fs.copyFileSync(path.join(root,'app/voice/LICENSE-CC-BY-4.0.txt'),path.join(bundle,'LICENSE-CC-BY-4.0.txt'));
  console.log('Bundled Pocket TTS is ready: engine, English model, Alba voice, and licenses. No Python installation needed.');
}
prepare().catch(error=>{console.error(error.message);process.exitCode=1;});
