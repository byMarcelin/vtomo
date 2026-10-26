const fs=require('node:fs');
const {MOODS}=require('./behavior.cjs');
// Moods survive restarts; passing time softens them instead of resetting every caption.
class EmotionState {
  constructor(file=null,{now=Date.now}={}){this.file=file;this.now=now;this.state={emotion:'neutral',intensity:0,updatedAt:now()};try{const saved=JSON.parse(fs.readFileSync(file,'utf8'));if(MOODS.has(saved.emotion)&&Number.isFinite(saved.updatedAt)&&Number.isFinite(saved.intensity))this.state=saved;}catch{}}
  snapshot(){const age=Math.max(0,this.now()-this.state.updatedAt),intensity=this.state.intensity*Math.exp(-age/(45*60000));return {emotion:intensity<.15?'neutral':this.state.emotion,intensity,updatedAt:this.state.updatedAt};}
  update(emotion){
    if(!MOODS.has(emotion)||emotion==='thinking')return this.snapshot();
    const current=this.snapshot(),same=current.emotion===emotion;
    this.state={emotion,intensity:emotion==='neutral'?0:Math.min(.95,same?current.intensity+.12:.65),updatedAt:this.now()};
    if(this.file)fs.writeFileSync(this.file,JSON.stringify(this.state));return this.snapshot();
  }
  prompt(){const s=this.snapshot();return `Current continuing mood: ${s.emotion}, intensity ${s.intensity.toFixed(2)}. Use recent conversation to explain and evolve it. A greeting, typing speed, music, or a screenshot alone is not a reason to become cheerful or angry. An apology, clarification, or a kind moment can soften an upset mood. Do not invent grievances, punish the user, or force a joke or pet name. Choose the emotion that actually fits this reply.`;}
}
module.exports={EmotionState};
