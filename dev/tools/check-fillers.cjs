const path=require('node:path'),fs=require('node:fs');
const {Voice}=require('../../app/main/voice.cjs');
const {PhraseBook}=require('../../app/main/phrases.cjs');
const root=path.resolve(__dirname,'../..'),settings={data:{voice:true,voiceEngine:process.argv.includes('--pocket')?'pocket':'kokoro',voiceStyle:'charming',voiceReference:'.local/voice-reference.wav'}};
const voice=new Voice(root,settings,()=>{});
const bank=new PhraseBook(path.join(root,'.local','phrases.json')).bank;
if(!bank?.waiting?.length){console.log('Finish character setup with DeepSeek first so there are generated waiting lines to cache.');process.exit(1);}voice.setPhrases(bank);
(async()=>{
  const started=Date.now();
  try{await voice.warmFillers();const results=bank.waiting.map(f=>({text:f.text,cached:!!voice.cachedFiller(f),bytes:Buffer.from(voice.cachedFiller(f)||'','base64').length}));fs.writeFileSync(path.join(root,'.local','filler-check.json'),JSON.stringify({ok:results.every(r=>r.cached&&r.bytes>44),engine:settings.data.voiceEngine,elapsedMs:Date.now()-started,results},null,2));console.log(JSON.stringify({ok:results.every(r=>r.cached),elapsedMs:Date.now()-started,clips:results.length}));}
  finally{voice.dispose();}
})();
