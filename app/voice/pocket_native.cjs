// JSON/PCM bridge for the official standalone Pocket TTS engine. All model
// paths are local; this worker never installs packages or downloads weights.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'),readline=require('node:readline'),{spawn}=require('node:child_process');
function wavHeader(bytes,rate){const header=Buffer.alloc(44);header.write('RIFF');header.writeUInt32LE(bytes+36,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(bytes,40);return header;}
class WavStream{
  constructor(){this.buffer=Buffer.alloc(0);this.header=false;this.rate=0;}
  push(bytes){
    this.buffer=Buffer.concat([this.buffer,bytes]);
    if(!this.header){
      if(this.buffer.length<12)return null;
      if(this.buffer.toString('ascii',0,4)!=='RIFF'||this.buffer.toString('ascii',8,12)!=='WAVE')throw new Error('Pocket returned invalid WAV audio.');
      let at=12;
      while(at+8<=this.buffer.length){const name=this.buffer.toString('ascii',at,at+4),size=this.buffer.readUInt32LE(at+4);if(name==='data'){if(!this.rate)throw new Error('WAV format is missing.');this.buffer=this.buffer.subarray(at+8);this.header=true;break;}if(at+8+size>this.buffer.length)return null;if(name==='fmt '){if(size<16||this.buffer.readUInt16LE(at+8)!==1||this.buffer.readUInt16LE(at+10)!==1||this.buffer.readUInt16LE(at+22)!==16)throw new Error('Pocket audio must be mono PCM16.');this.rate=this.buffer.readUInt32LE(at+12);}at+=8+size+(size%2);}
      if(!this.header)return null;
    }
    const length=this.buffer.length-this.buffer.length%2;if(!length)return null;
    const pcm=Buffer.from(this.buffer.subarray(0,length));this.buffer=this.buffer.subarray(length);return pcm;
  }
}
function floatPcm(pcm){const output=Buffer.alloc(pcm.length*2);for(let i=0;i<pcm.length;i+=2)output.writeFloatLE(pcm.readInt16LE(i)/32768,i*2);return output;}
async function run(){
  const args=process.argv.slice(2),option=name=>args[args.indexOf(name)+1],bundle=path.resolve(option('--bundle')),data=path.resolve(option('--data')),voice=option('--voice')||'alba';
  const output=message=>process.stdout.write(JSON.stringify(message)+'\n'),cache=path.join(data,'.cache/pocket-native'),local=path.join(data,'.local');fs.mkdirSync(cache,{recursive:true});fs.mkdirSync(local,{recursive:true});
  if(voice!=='alba')throw new Error('The bundled voice is Alba. Configure a custom Python voice runtime to use a reference recording.');
  const config=fs.readFileSync(path.join(bundle,'config-template.yaml'),'utf8').replace(/^weights_path:.*$/m,'weights_path: '+JSON.stringify(path.join(bundle,'model.safetensors'))).replace(/^weights_path_without_voice_cloning:.*$/m,'').replace(/^(\s*)tokenizer_path:.*$/m,(_,space)=>space+'tokenizer_path: '+JSON.stringify(path.join(bundle,'tokenizer.json')));
  const configFile=path.join(local,'pocket-bundled-config.yaml');fs.writeFileSync(configFile,config);
  const server=net.createServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});const port=server.address().port;await new Promise(resolve=>server.close(resolve));
  const engine=spawn(path.join(bundle,'pocket-tts.exe'),['serve','--host','127.0.0.1','--port',String(port),'--config',configFile,'--default-voice',path.join(bundle,'alba.safetensors')],{cwd:bundle,windowsHide:true,stdio:['ignore','ignore','inherit'],env:{...process.env,RAYON_NUM_THREADS:'2',HF_HUB_OFFLINE:'1'}});
  let exited=false;engine.on('error',error=>{output({type:'fatal',message:error.message});process.exitCode=1;});engine.on('exit',code=>{exited=true;if(!shuttingDown){output({type:'fatal',message:`Pocket TTS stopped (${code}). This CPU must support AVX2.`});process.exit(1);}});
  let shuttingDown=false,current=null,queue=Promise.resolve();const cancelled=new Set();
  const shutdown=()=>{shuttingDown=true;current?.controller.abort();engine.kill();process.exit(0);};process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);process.on('exit',()=>engine.kill());
  const health=async()=>{const started=Date.now();while(!exited&&Date.now()-started<120000){try{const response=await fetch(`http://127.0.0.1:${port}/health`,{signal:AbortSignal.timeout(1000)});if(response.ok)return;}catch{}await new Promise(resolve=>setTimeout(resolve,200));}throw new Error('The bundled Pocket voice could not load.');};
  const ready=health().then(()=>output({type:'ready',device:'CPU · bundled Pocket TTS',sampleRate:24000,reference:'alba'}));ready.catch(error=>{output({type:'fatal',message:error.message});shutdown();});
  async function speak(item){
    await ready;const id=String(item.id),text=String(item.text||'').trim(),streaming=item.command==='speak',started=Date.now(),controller=new AbortController();if(cancelled.delete(id))return;if(!text||text.length>4000)throw new Error('Invalid speech text.');current={id,controller};
    const key=crypto.createHash('sha256').update(fs.readFileSync(path.join(bundle,'manifest.json'))).update('\0alba\0'+text).digest('hex'),target=path.join(cache,key+'.wav');let sequence=0,first=null;
    const sendChunk=(pcm,rate)=>{if(!streaming)return;if(first===null)first=Date.now()-started;output({type:'audio-chunk',id,sequence:sequence++,data:floatPcm(pcm).toString('base64'),samples:pcm.length/2,sampleRate:rate,firstAudioMs:first});};
    try{
      let rate=24000,pcm=[];
      if(streaming)output({type:'audio-start',id,sampleRate:rate});
      if(fs.existsSync(target)){const wav=fs.readFileSync(target);rate=wav.readUInt32LE(24);for(let at=44;at<wav.length;at+=4800){if(controller.signal.aborted)throw new DOMException('Stopped','AbortError');sendChunk(wav.subarray(at,Math.min(at+4800,wav.length)),rate);}}
      else{
        const response=await fetch(`http://127.0.0.1:${port}/tts`,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({text}),signal:controller.signal});if(!response.ok)throw new Error('Pocket speech generation failed.');
        const parser=new WavStream();for await(const bytes of response.body){const chunk=parser.push(Buffer.from(bytes));if(chunk){rate=parser.rate;pcm.push(chunk);sendChunk(chunk,rate);}}if(parser.buffer.length||!pcm.length)throw new Error('Pocket returned incomplete audio.');
        const audio=Buffer.concat(pcm),temporary=target+'.tmp';fs.writeFileSync(temporary,Buffer.concat([wavHeader(audio.length,rate),audio]));fs.renameSync(temporary,target);
      }
      output(streaming?{type:'audio-done',id,elapsedMs:Date.now()-started,firstAudioMs:first,chunks:sequence}:{type:'audio',id,data:fs.readFileSync(target).toString('base64'),elapsedMs:Date.now()-started});
    }catch(error){output(error.name==='AbortError'?{type:'audio-done',id,cancelled:true}:{type:'error',id,message:error.message});}
    finally{if(current?.id===id)current=null;cancelled.delete(id);}
  }
  const input=readline.createInterface({input:process.stdin});input.on('line',line=>{try{const item=JSON.parse(line),id=String(item.id);if(item.command==='shutdown'){shutdown();return;}if(item.command==='cancel'){if(current?.id===id)current.controller.abort();else cancelled.add(id);return;}queue=queue.catch(()=>{}).then(()=>speak(item)).catch(error=>output({type:'error',id,message:error.message}));}catch{}});input.on('close',shutdown);
}
if(require.main===module)run().catch(error=>{process.stdout.write(JSON.stringify({type:'fatal',message:error.message})+'\n');process.exit(1);});
module.exports={WavStream,wavHeader,floatPcm};
