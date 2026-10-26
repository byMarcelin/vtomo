const fs=require('node:fs'),path=require('node:path');
const {Voice}=require('../../app/main/voice.cjs');
const {PhraseBook}=require('../../app/main/phrases.cjs');
const root=path.resolve(__dirname,'../..'),qa=process.argv.includes('--qa');
const bank=new PhraseBook(path.join(root,'.local',qa?'phrases-qa.json':'phrases.json')).bank;
if(!bank?.first?.length)throw new Error('Generate the character phrase bank before checking its voice.');
const events=[],settings={data:{voice:true,voiceEngine:'pocket',voiceStyle:'bubbly',voiceReference:'.local/voice-reference.wav'}};
const voice=new Voice(root,settings,(type,data)=>{if(type==='audio')events.push(data);});
(async()=>{
  const started=Date.now();
  try{
    await voice.ready();const modelReadyMs=Date.now()-started,line=bank.first[0],cacheStarted=Date.now();
    await voice.cachePhrase(line);const prepareMs=Date.now()-cacheStarted;
    const playStarted=Date.now();voice.speak(line.text,line.emotion);await voice.queue;
    const clip=events.find(e=>e.cached),bytes=Buffer.from(clip?.data||'','base64');
    const result={ok:!!clip&&bytes.length>44&&bytes.toString('ascii',0,4)==='RIFF',name:bank.name,text:line.text,modelReadyMs,prepareMs,cachedDispatchMs:Date.now()-playStarted,bytes:bytes.length};
    fs.writeFileSync(path.join(root,'.local','character-voice-check.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(!result.ok)process.exitCode=1;
  }catch(error){console.error(error.message);process.exitCode=1;}finally{voice.dispose();}
})();
