const fs=require('node:fs');
const path=require('node:path');
const defaults={name:'',onboarded:false,greeted:false,avatarPath:'',obsEnabled:false,tasksEnabled:true,focusGuard:false,focusGuardMinutes:2,focusGuardMode:'return',obsPort:39395,autoAnalyzeModels:true,model:'deepseek-flash',voice:true,volume:0.8,voiceStyle:'bubbly',voiceEngine:'pocket',voiceReference:'alba',ambient:false,ambientScreen:false,ambientMinutes:7,screenWithChat:true,desktopControl:true,scale:1,focusTracking:true,typingReactions:true,personality:'18+ girlfriend character with playful, goofy, spontaneous energy. A bit of a lovable airhead sometimes: silly ideas, impulsive little reactions, affectionate teasing, opinions and moods. Casual short messages, not serious or polished. Be fun when it fits, quiet when it fits, and never force a joke, compliment, pet name, or programming pun.'};
const defaults={name:'',onboarded:false,greeted:false,avatarPath:'',obsEnabled:false,tasksEnabled:true,focusGuard:false,focusGuardMinutes:2,focusGuardMode:'return',obsPort:39395,autoAnalyzeModels:true,model:'deepseek-flash',voice:true,volume:0.8,voiceStyle:'bubbly',voiceEngine:'phonon',voiceReference:'Zoey',studioWarmth:true,ambient:false,ambientScreen:false,ambientMinutes:7,screenWithChat:true,desktopControl:true,scale:1,focusTracking:true,typingReactions:true,personality:'18+ girlfriend character with playful, goofy, spontaneous energy. A bit of a lovable airhead sometimes: silly ideas, impulsive little reactions, affectionate teasing, opinions and moods. Casual short messages, not serious or polished. Be fun when it fits, quiet when it fits, and never force a joke, compliment, pet name, or programming pun.'};
class Settings {
  constructor(root,safeStorage,{vault='credentials.bin',file='settings.json'}={}) {
    this.root=root;this.safeStorage=safeStorage;fs.mkdirSync(root,{recursive:true});this.file=path.join(root,file);this.vault=path.join(root,vault);
    this.data={...defaults,...this.read(this.file,{})};
    if(this.data.voiceEngine==='qwen')this.save({voiceEngine:'kitten',voiceStyle:'bubbly'});
    if(this.data.voiceEngine==='pocket'&&this.data.voiceReference==='alba')this.save({voiceEngine:'phonon',voiceReference:'Zoey',studioWarmth:true});
    if(['Playful, warm, curious, a little cheeky. A cute young adult VTuber who loves coding and has her own opinions.','Cute, witty, candid girlfriend. Authentic banter, loving teasing, real moods (not fake cheerful), clever humor (never cringe tech puns).'].includes(this.data.personality))this.save({personality:defaults.personality});
  }
  read(file,fallback) {try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return fallback;}}
  save(patch) {
    const allowed={};for(const key of Object.keys(defaults)) if(key in patch) allowed[key]=patch[key];
    if(this.data.onboarded)delete allowed.onboarded;
    if(this.data.onboarded && 'name' in allowed && allowed.name !== this.data.name) {
      delete allowed.name;
    } else if(allowed.name) {
      allowed.name = String(allowed.name).replace(/[\x00-\x1f<>]/g,'').trim().slice(0, 50) || this.data.name;
    }
    if('avatarPath' in allowed) allowed.avatarPath = String(allowed.avatarPath).slice(0, 500);
    if('onboarded' in allowed) allowed.onboarded = Boolean(allowed.onboarded);
    if('greeted' in allowed) allowed.greeted = Boolean(allowed.greeted);
    if('tasksEnabled' in allowed)allowed.tasksEnabled=Boolean(allowed.tasksEnabled);
    if('focusGuard' in allowed)allowed.focusGuard=Boolean(allowed.focusGuard);
    if('focusGuardMinutes' in allowed)allowed.focusGuardMinutes=Math.max(1,Math.min(3,Number(allowed.focusGuardMinutes)||2));
    if('focusGuardMode' in allowed&&!['remind','return','close_tab'].includes(allowed.focusGuardMode))allowed.focusGuardMode='remind';
    if('obsEnabled' in allowed)allowed.obsEnabled=Boolean(allowed.obsEnabled);
    if('obsPort' in allowed)allowed.obsPort=Math.min(65535,Math.max(1024,Number(allowed.obsPort)||39395));
    if('autoAnalyzeModels' in allowed)allowed.autoAnalyzeModels=Boolean(allowed.autoAnalyzeModels);
    if(allowed.model) allowed.model=String(allowed.model).slice(0,120);
    if(allowed.model&&!/^deepseek-[a-z0-9._-]+$/i.test(allowed.model))throw new Error('Choose a DeepSeek model, such as deepseek-flash.');
    if('voiceEngine' in allowed&&!['kitten','kokoro','pocket','system'].includes(allowed.voiceEngine))allowed.voiceEngine='pocket';
    if('voiceEngine' in allowed&&!['phonon','kitten','kokoro','pocket','system'].includes(allowed.voiceEngine))allowed.voiceEngine='phonon';
    if('voiceReference' in allowed)allowed.voiceReference=String(allowed.voiceReference).slice(0,1000);
    if('studioWarmth' in allowed)allowed.studioWarmth=Boolean(allowed.studioWarmth);
    if(allowed.personality) allowed.personality=String(allowed.personality).slice(0,2000);
    if('scale' in allowed) allowed.scale=Math.min(1.5,Math.max(.65,Number(allowed.scale)||1));
    if('volume' in allowed) allowed.volume=Math.min(1,Math.max(0,Number(allowed.volume)||0));
    if('ambientMinutes' in allowed) allowed.ambientMinutes=Math.min(60,Math.max(2,Number(allowed.ambientMinutes)||7));
    this.data={...this.data,...allowed};fs.writeFileSync(this.file,JSON.stringify(this.data,null,2));return this.public();
  }
  setKey(key) {
    if(typeof key!=='string'||key.trim().length<12) throw new Error('Enter a valid DeepSeek API key.');
    if(!this.safeStorage.isEncryptionAvailable()) throw new Error('Windows credential encryption is unavailable.');
    fs.writeFileSync(this.vault,this.safeStorage.encryptString(key.trim()));
  }
  key() {try{const saved=this.safeStorage.decryptString(fs.readFileSync(this.vault)).trim();if(saved)return saved;}catch{}return (process.env.DEEPSEEK_API_KEY||'').trim();}
  public() {return {...this.data,hasKey:!!this.key()};}
}
module.exports={Settings,defaults};
