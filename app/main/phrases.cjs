const fs=require('node:fs');
const {MOODS}=require('./behavior.cjs');
const VERSION=4;
const GROUPS=['first','returning','angry','sad','waiting','tap','voicePreview'];
function validatePhrases(value,name,avatarPath){
  if(typeof value.appearance!=='string'||!value.appearance.trim()||value.appearance.length>1800)throw new Error('DeepSeek did not describe the selected character.');
  const bank={version:VERSION,name,avatarPath,appearance:value.appearance.trim()};
  for(const key of GROUPS){
    if(!Array.isArray(value[key])||!value[key].length)throw new Error('DeepSeek sent an incomplete phrase bank.');
    bank[key]=value[key].slice(0,3).map(p=>{
      if(typeof p.text!=='string'||!p.text.trim()||p.text.length>140||/[<>*\[\]]/.test(p.text)||/\b(?:h+m+|m+h+m+|hehe|haha)\b/iu.test(p.text))throw new Error('Invalid short phrase.');
      const emotion=key==='angry'?'angry':key==='sad'?'sad':key==='waiting'?'neutral':MOODS.has(p.emotion)?p.emotion:'soft';
      return {text:p.text.trim(),emotion};
    });
  }
  if(!bank.first.some(p=>p.text.toLocaleLowerCase().includes(name.toLocaleLowerCase())))throw new Error('DeepSeek omitted her chosen name from her introductions.');
  return bank;
}
class PhraseBook {
  constructor(file){this.file=file;this.pending=null;this.bank=null;this.indices={};try{const saved=JSON.parse(fs.readFileSync(file,'utf8'));if(saved.version===VERSION)this.bank=validatePhrases(saved,saved.name,saved.avatarPath);}catch{}}
  async prepare(name,brain,{portrait,avatarPath}={}){
    if(this.bank?.name===name&&this.bank.avatarPath===avatarPath)return this.bank;
    if(this.pending)return this.pending;
    this.pending=(async()=>{this.bank=validatePhrases(await brain.generatePhrases(name,portrait),name,avatarPath);fs.writeFileSync(this.file,JSON.stringify(this.bank));return this.bank;})().finally(()=>this.pending=null);return this.pending;
  }
  pick(group){const pool=this.bank?.[group];if(!pool?.length)return null;const i=this.indices[group]||0;this.indices[group]=i+1;return pool[i%pool.length];}
  greeting(mood,first){return this.pick(first?'first':mood==='angry'?'angry':mood==='sad'?'sad':'returning');}
}
module.exports={PhraseBook,validatePhrases,GROUPS};
