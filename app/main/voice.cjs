const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const readline=require('node:readline');
const crypto=require('node:crypto');

const KNOWN_VOICE_PRESETS = [
  'alba','marius','cosette',
  'Zoey','Juniper','Everly','Harper','Hadley','Delia','Maeve','Freya','Pippa',
  'Elodie-Rose','Imogen','Lottie','Morwenna of the Deep','The Snow Queen','Fairy Godmother'
];

class Voice {
  constructor(root,settings,send,{silent=false,workerRoot=root,nativeBundle=path.join(root,'.local/pocket-bundle')}={}){this.root=root;this.workerRoot=workerRoot;this.nativeBundle=nativeBundle;this.settings=settings;this.send=send;this.silent=silent;this.pending=new Map();this.serial=0;this.proc=null;this.state='off';this.generation=0;this.queue=Promise.resolve();this.fillerCache=new Map();this.fillerIndex=0;this.waiting=false;}
  reference(){const reference=this.settings.data.voiceReference||'alba';return ['alba','marius','cosette'].includes(reference)?reference:path.resolve(this.root,reference);}
  constructor(root,settings,send,{silent=false,workerRoot=root,nativeBundle=path.join(root,'.local/pocket-bundle')}={}){
    this.root=root;this.workerRoot=workerRoot;this.nativeBundle=nativeBundle;this.settings=settings;this.send=send;this.silent=silent;this.pending=new Map();this.serial=0;this.proc=null;this.state='off';this.generation=0;this.queue=Promise.resolve();this.fillerCache=new Map();this.fillerIndex=0;this.waiting=false;
  }
  reference(){
    const fallback = this.settings.data.voiceEngine === 'pocket' ? 'alba' : 'Zoey';
    const reference = this.settings.data.voiceReference || fallback;
    return KNOWN_VOICE_PRESETS.includes(reference) ? reference : path.resolve(this.root, reference);
  }
  fillerPath(text){
    let reference='';if(this.settings.data.voiceEngine==='pocket'){const file=this.reference();try{const stat=fs.statSync(file),stamp=`${file}:${stat.size}:${stat.mtimeMs}`;if(this.referenceStamp!==stamp){this.referenceStamp=stamp;this.referenceHash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');}reference=this.referenceHash;}catch{reference=file;}}
    let runtime='';try{runtime=fs.readFileSync(path.join(this.root,'.local','pocket-runtime.json'),'utf8');}catch{}
    let reference='';
    if(['phonon','pocket'].includes(this.settings.data.voiceEngine)){
      const file=this.reference();
      try{
        const stat=fs.statSync(file),stamp=`${file}:${stat.size}:${stat.mtimeMs}`;
        if(this.referenceStamp!==stamp){this.referenceStamp=stamp;this.referenceHash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
        reference=this.referenceHash;
      }catch{reference=file;}
    }
    let runtime='';
    try{
      const runtimeFile = this.settings.data.voiceEngine === 'phonon' ? 'phonon-runtime.json' : 'pocket-runtime.json';
      runtime=fs.readFileSync(path.join(this.root,'.local',runtimeFile),'utf8');
    }catch{}
    try{runtime+=fs.readFileSync(path.join(this.nativeBundle,'manifest.json'),'utf8');}catch{}
    const key=crypto.createHash('sha256').update(`${this.settings.data.voiceEngine}:${this.settings.data.voiceStyle}:${runtime}:${reference}:${text}:v3`).digest('hex');return path.join(this.root,'.cache','voice-fillers',key+'.wav');
    const warmth = this.settings.data.studioWarmth !== false ? 'warm' : 'raw';
    const key=crypto.createHash('sha256').update(`${this.settings.data.voiceEngine}:${this.settings.data.voiceStyle}:${warmth}:${runtime}:${reference}:${text}:v4`).digest('hex');
    return path.join(this.root,'.cache','voice-fillers',key+'.wav');
  }
  cachedFiller(filler){
    const file=this.fillerPath(filler.text);if(!this.fillerCache.has(file)&&fs.existsSync(file))this.fillerCache.set(file,fs.readFileSync(file).toString('base64'));
    const file=this.fillerPath(filler.text);
    if(!this.fillerCache.has(file)&&fs.existsSync(file))this.fillerCache.set(file,fs.readFileSync(file).toString('base64'));
    return this.fillerCache.get(file);
  }
  async warmFillers(){
    if(this.silent||!this.settings.data.voice||this.warming||this.settings.data.voiceEngine==='system')return;
    this.warming=true;
    try{for(const filler of this.phrases?.waiting||[]){
      if(this.cachedFiller(filler))continue;
      try{const result=await this.synth(filler.text,filler.emotion),file=this.fillerPath(filler.text);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.from(result.data,'base64'));this.fillerCache.set(file,result.data);}catch{break;}
    }}finally{this.warming=false;}
    try{
      for(const filler of this.phrases?.waiting||[]){
        if(this.cachedFiller(filler))continue;
        try{
          const result=await this.synth(filler.text,filler.emotion),file=this.fillerPath(filler.text);
          fs.mkdirSync(path.dirname(file),{recursive:true});
          fs.writeFileSync(file,Buffer.from(result.data,'base64'));
          this.fillerCache.set(file,result.data);
        }catch{break;}
      }
    }finally{this.warming=false;}
  }
  setPhrases(bank){this.phrases=bank;}
  async cachePhrase(phrase){
    if(this.silent||!this.settings.data.voice||this.settings.data.voiceEngine==='system'||this.cachedFiller(phrase))return;
    const result=await this.synth(phrase.text,phrase.emotion),file=this.fillerPath(phrase.text);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.from(result.data,'base64'));this.fillerCache.set(file,result.data);
    const result=await this.synth(phrase.text,phrase.emotion),file=this.fillerPath(phrase.text);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,Buffer.from(result.data,'base64'));
    this.fillerCache.set(file,result.data);
  }
  warmCommonPhrases(){
    if(this.silent||!this.settings.data.voice||this.warmingPhrases)return;
    const generation=this.generation,phrases=Object.values(this.phrases||{}).filter(Array.isArray).flat();this.warmingPhrases=true;
    const next=async()=>{if(generation!==this.generation||!phrases.length){this.warmingPhrases=false;return;}if(this.pending.size||this.waiting||this.speechQueued){this.warmTimer=setTimeout(next,1200);return;}try{await this.cachePhrase(phrases.shift());}catch{this.warmingPhrases=false;return;}this.warmTimer=setTimeout(next,1200);};
    const generation=this.generation,phrases=Object.values(this.phrases||{}).filter(Array.isArray).flat();
    this.warmingPhrases=true;
    const next=async()=>{
      if(generation!==this.generation||!phrases.length){this.warmingPhrases=false;return;}
      if(this.pending.size||this.waiting||this.speechQueued){this.warmTimer=setTimeout(next,1200);return;}
      try{await this.cachePhrase(phrases.shift());}catch{this.warmingPhrases=false;return;}
      this.warmTimer=setTimeout(next,1200);
    };
    this.warmTimer=setTimeout(next,2500);
  }
  async ready(timeoutMs=120000){
    if(this.silent||!this.settings.data.voice||this.settings.data.voiceEngine==='system')return;
    this.start();const started=Date.now();while(this.state==='loading'&&Date.now()-started<timeoutMs)await new Promise(resolve=>setTimeout(resolve,100));
    this.start();
    const started=Date.now();
    while(this.state==='loading'&&Date.now()-started<timeoutMs)await new Promise(resolve=>setTimeout(resolve,100));
    if(this.state!=='ready')throw new Error('Her local voice could not load. You can continue quietly and retry in Settings.');
  }
  beginWaiting(){
    this.endWaiting();if(this.silent||!this.settings.data.voice)return;
    this.endWaiting();
    if(this.silent||!this.settings.data.voice)return;
    this.waiting=true;
    const play=()=>{
      if(!this.waiting||!this.settings.data.voice)return;
      const fillers=this.phrases?.waiting||[];if(!fillers.length)return;const filler=fillers[this.fillerIndex++%fillers.length],data=this.cachedFiller(filler);
      const fillers=this.phrases?.waiting||[];
      if(!fillers.length)return;
      const filler=fillers[this.fillerIndex++%fillers.length],data=this.cachedFiller(filler);
      if(data)this.send('audio',{engine:this.settings.data.voiceEngine,...filler,data,filler:true});
      else if(this.settings.data.voiceEngine==='system')this.send('audio',{engine:'system',...filler,filler:true});
    };
    this.waitTimer=setTimeout(play,2200);
  }
  endWaiting(){this.waiting=false;clearTimeout(this.waitTimer);this.waitTimer=null;}
  start(){
    if(this.silent||this.proc||!this.settings.data.voice||!['kitten','kokoro','pocket'].includes(this.settings.data.voiceEngine))return;
    const pocket=this.settings.data.voiceEngine==='pocket';let runtime={};
    if(pocket)try{runtime=JSON.parse(fs.readFileSync(path.join(this.root,'.local','pocket-runtime.json'),'utf8'));}catch{}
    const python=pocket?(process.env.VTOMO_POCKET_PYTHON||process.env.MARCY_POCKET_PYTHON||runtime.python||'python'):path.join(this.root,'.local','voice-runtime','.venv','Scripts','python.exe');
    if(!pocket&&!fs.existsSync(python)){this.state='unavailable';this.send('status',{voice:this.state});return;}
    if(this.silent||this.proc||!this.settings.data.voice||!['phonon','kitten','kokoro','pocket'].includes(this.settings.data.voiceEngine))return;
    const phonon=this.settings.data.voiceEngine==='phonon';
    const pocket=this.settings.data.voiceEngine==='pocket';
    let runtime={};
    if(phonon)try{runtime=JSON.parse(fs.readFileSync(path.join(this.root,'.local','phonon-runtime.json'),'utf8'));}catch{}
    else if(pocket)try{runtime=JSON.parse(fs.readFileSync(path.join(this.root,'.local','pocket-runtime.json'),'utf8'));}catch{}

    const python=phonon
      ?(process.env.VTOMO_PHONON_PYTHON||process.env.VTOMO_POCKET_PYTHON||runtime.python||'python')
      :pocket
      ?(process.env.VTOMO_POCKET_PYTHON||process.env.MARCY_POCKET_PYTHON||runtime.python||'python')
      :path.join(this.root,'.local','voice-runtime','.venv','Scripts','python.exe');

    if(!phonon&&!pocket&&!fs.existsSync(python)){this.state='unavailable';this.send('status',{voice:this.state});return;}
    this.state='loading';this.send('status',{voice:'loading'});
    const log=fs.openSync(path.join(this.root,'.local','voice.log'),'a');
    this.nativeWorker=pocket&&!runtime.python&&!process.env.VTOMO_POCKET_PYTHON&&!process.env.MARCY_POCKET_PYTHON&&fs.existsSync(path.join(this.nativeBundle,'pocket-tts.exe'));
    const args=this.nativeWorker?[path.join(this.workerRoot,'app','voice','pocket_native.cjs'),'--bundle',this.nativeBundle,'--data',this.root,'--voice',this.reference()]:['-u',path.join(this.workerRoot,'app','voice',pocket?'pocket_worker.py':this.settings.data.voiceEngine==='kokoro'?'kokoro_worker.py':'companion_worker.py')];
    if(pocket&&!this.nativeWorker){args.push('--voice',this.reference());if(runtime.config)args.push('--config',runtime.config);}

    let args;
    if(phonon){
      args=['-u',path.join(this.workerRoot,'app','voice','phonon_worker.py'),'--voice',this.reference(),'--data',this.root];
      if(this.settings.data.studioWarmth!==false)args.push('--master');
      else args.push('--no-master');
    } else if(this.nativeWorker){
      args=[path.join(this.workerRoot,'app','voice','pocket_native.cjs'),'--bundle',this.nativeBundle,'--data',this.root,'--voice',this.reference()];
    } else {
      args=['-u',path.join(this.workerRoot,'app','voice',pocket?'pocket_worker.py':this.settings.data.voiceEngine==='kokoro'?'kokoro_worker.py':'companion_worker.py')];
      if(pocket){
        args.push('--voice',this.reference());
        if(runtime.config)args.push('--config',runtime.config);
      }
    }

    this.proc=spawn(this.nativeWorker?process.execPath:python,args,{cwd:this.root,windowsHide:true,stdio:['pipe','pipe',log],env:{...process.env,...(this.nativeWorker?{ELECTRON_RUN_AS_NODE:'1'}:{}),VTOMO_DATA_DIR:this.root,PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8'}});
    const worker=this.proc;
    fs.closeSync(log);
    readline.createInterface({input:this.proc.stdout}).on('line',line=>{
      if(this.proc!==worker)return;
      let msg;try{msg=JSON.parse(line);}catch{return;}
      if(msg.type==='ready'){this.state='ready';this.send('status',{voice:'ready',voiceDevice:msg.device});}
      else if(msg.type==='fatal'){this.state='unavailable';this.send('status',{voice:'unavailable',message:msg.message});for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error(msg.message));}this.pending.clear();}
      else if(msg.type==='fatal'){
        this.state='unavailable';
        this.send('status',{voice:'unavailable',message:msg.message});
        for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error(msg.message));}
        this.pending.clear();
      }
      else if(msg.id){
        const p=this.pending.get(msg.id);if(!p)return;
        if(['audio-start','audio-chunk','audio-done'].includes(msg.type)&&p.stream){
          if(p.generation===this.generation)this.send('audio',{...msg,engine:'pocket',stream:true,text:p.text,emotion:p.emotion});
          if(p.generation===this.generation)this.send('audio',{...msg,engine:this.settings.data.voiceEngine,stream:true,text:p.text,emotion:p.emotion});
          if(msg.type!=='audio-done')return;
        }
        clearTimeout(p.timer);this.pending.delete(msg.id);['audio','audio-done'].includes(msg.type)?p.resolve(msg):p.reject(new Error(msg.message));
        clearTimeout(p.timer);this.pending.delete(msg.id);
        ['audio','audio-done'].includes(msg.type)?p.resolve(msg):p.reject(new Error(msg.message));
      }
    });
    this.proc.on('error',()=>{if(this.proc===worker){this.proc=null;this.state='unavailable';this.send('status',{voice:'unavailable'});for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('Voice could not start.'));}this.pending.clear();}});
    this.proc.on('exit',()=>{if(this.proc!==worker)return;this.proc=null;this.state='off';for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('Voice stopped.'));}this.pending.clear();});
    this.proc.on('error',()=>{
      if(this.proc===worker){
        this.proc=null;this.state='unavailable';this.send('status',{voice:'unavailable'});
        for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('Voice could not start.'));}
        this.pending.clear();
      }
    });
    this.proc.on('exit',()=>{
      if(this.proc!==worker)return;
      this.proc=null;this.state='off';
      for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('Voice stopped.'));}
      this.pending.clear();
    });
  }
  async synth(text,emotion,{stream=false,generation=this.generation}={}){
    this.start();if(!this.proc||this.state==='unavailable')throw new Error('Local voice is unavailable.');
    this.start();
    if(!this.proc||this.state==='unavailable')throw new Error('Local voice is unavailable.');
    const id=String(++this.serial);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);if(this.proc?.stdin?.writable)this.proc.stdin.write(JSON.stringify({command:'cancel',id})+'\n');reject(new Error('Local voice is taking too long.'));},this.settings.data.voiceEngine==='pocket'?120000:45000);
      const timeoutMs = ['phonon','pocket'].includes(this.settings.data.voiceEngine) ? 120000 : 45000;
      const timer=setTimeout(()=>{
        this.pending.delete(id);
        if(this.proc?.stdin?.writable)this.proc.stdin.write(JSON.stringify({command:'cancel',id})+'\n');
        reject(new Error('Local voice is taking too long.'));
      },timeoutMs);
      this.pending.set(id,{resolve,reject,timer,stream,generation,text,emotion});
      this.proc.stdin.write(JSON.stringify({id,command:stream?'speak':'synth',text,emotion,style:this.settings.data.voiceStyle})+'\n');
      const payload = {
        id,
        command: stream ? 'speak' : 'synth',
        text,
        emotion,
        style: this.settings.data.voiceStyle,
        voice: this.reference(),
        master: this.settings.data.studioWarmth !== false
      };
      this.proc.stdin.write(JSON.stringify(payload)+'\n');
    });
  }
  speak(text,emotion='happy',cue){
    if(this.silent||!this.settings.data.voice)return;
    if(this.settings.data.voiceEngine==='pocket'){
      this.endWaiting();this.send('stop-audio',{keepFiller:true,keepSpeech:true,keepQueue:true});const generation=this.generation;
      this.speechQueued=(this.speechQueued||0)+1;this.queue=this.queue.catch(()=>{}).then(async()=>{
    if(['phonon','pocket'].includes(this.settings.data.voiceEngine)){
      this.endWaiting();
      this.send('stop-audio',{keepFiller:true,keepSpeech:true,keepQueue:true});
      const generation=this.generation;
      this.speechQueued=(this.speechQueued||0)+1;
      this.queue=this.queue.catch(()=>{}).then(async()=>{
        if(generation!==this.generation)return;
        this.send('status',{speech:'generating'});
        try{const cached=this.cachedFiller({text});if(cached)this.send('audio',{engine:'pocket',text,emotion,data:cached,cached:true});else await this.synth(text,emotion,{stream:true,generation});}
        catch(error){if(generation===this.generation){this.send('status',{voice:'unavailable',message:error.message,speech:'idle'});this.send('audio',{type:'stream-error',engine:'pocket',stream:true});}}
        finally{if(generation===this.generation)this.send('status',{speech:'idle'});}
      }).finally(()=>this.speechQueued=Math.max(0,(this.speechQueued||1)-1));return;
        try{
          const cached=this.cachedFiller({text});
          if(cached)this.send('audio',{engine:this.settings.data.voiceEngine,text,emotion,data:cached,cached:true});
          else await this.synth(text,emotion,{stream:true,generation});
        }catch(error){
          if(generation===this.generation){
            // DO NOT fall back to male system speech! Report unavailable.
            this.send('status',{voice:'unavailable',message:error.message,speech:'idle'});
            this.send('audio',{type:'stream-error',engine:this.settings.data.voiceEngine,stream:true});
          }
        }finally{
          if(generation===this.generation)this.send('status',{speech:'idle'});
        }
      }).finally(()=>this.speechQueued=Math.max(0,(this.speechQueued||1)-1));
      return;
    }
    this.stop({keepFiller:true,keepSpeech:cue==='desktop'}); // Finish the current sentence during a task.
    this.stop({keepFiller:true,keepSpeech:cue==='desktop'});
    const generation=this.generation;
    this.queue=this.queue.catch(()=>{}).then(async()=>{
      if(generation!==this.generation)return;
      if(this.settings.data.voiceEngine==='system'){this.send('audio',{engine:'system',text,emotion});return;}
      if(this.settings.data.voiceEngine==='system'){
        this.send('audio',{engine:'system',text,emotion});
        return;
      }
      this.send('status',{speech:'generating'});
      try {const result=await this.synth(text,emotion);if(generation===this.generation&&this.settings.data.voice)this.send('audio',{engine:this.settings.data.voiceEngine,text,emotion,data:result.data,elapsedMs:result.elapsedMs});}
      catch(error){if(generation===this.generation&&this.settings.data.voice){this.send('status',{voice:'system',message:'Using system speech while the local voice is unavailable.'});this.send('audio',{engine:'system',text,emotion});}}
      finally{if(generation===this.generation)this.send('status',{speech:'idle'});}
      try{
        const result=await this.synth(text,emotion);
        if(generation===this.generation&&this.settings.data.voice){
          this.send('audio',{engine:this.settings.data.voiceEngine,text,emotion,data:result.data,elapsedMs:result.elapsedMs});
        }
      }catch(error){
        if(generation===this.generation&&this.settings.data.voice){
          // NEVER fall back to system speech with male voice!
          this.send('status',{voice:'unavailable',message:error.message,speech:'idle'});
        }
      }finally{
        if(generation===this.generation)this.send('status',{speech:'idle'});
      }
    });
  }
  stop({keepFiller=false,keepSpeech=false}={}){this.endWaiting();this.generation++;this.send('stop-audio',{keepFiller,keepSpeech});for(const [id,p] of this.pending){if(this.settings.data.voiceEngine==='pocket'&&this.proc?.stdin?.writable)this.proc.stdin.write(JSON.stringify({command:'cancel',id})+'\n');clearTimeout(p.timer);p.reject(new Error('Speech cancelled.'));}this.pending.clear();}
  dispose(){clearTimeout(this.warmTimer);this.stop();const worker=this.proc,native=this.nativeWorker;this.proc=null;this.state='off';if(worker&&native&&process.platform==='win32'){const killer=spawn('taskkill',['/PID',String(worker.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});killer.on('error',()=>worker.kill());}else worker?.kill();}
  stop({keepFiller=false,keepSpeech=false}={}){
    this.endWaiting();
    this.generation++;
    this.send('stop-audio',{keepFiller,keepSpeech});
    for(const [id,p] of this.pending){
      if(['phonon','pocket'].includes(this.settings.data.voiceEngine)&&this.proc?.stdin?.writable){
        this.proc.stdin.write(JSON.stringify({command:'cancel',id})+'\n');
      }
      clearTimeout(p.timer);
      p.reject(new Error('Speech cancelled.'));
    }
    this.pending.clear();
  }
  dispose(){
    clearTimeout(this.warmTimer);
    this.stop();
    const worker=this.proc,native=this.nativeWorker;
    this.proc=null;
    this.state='off';
    if(worker&&native&&process.platform==='win32'){
      const killer=spawn('taskkill',['/PID',String(worker.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
      killer.on('error',()=>worker.kill());
    }else worker?.kill();
  }
}
module.exports={Voice};
