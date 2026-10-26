const crypto=require('node:crypto');
class OutfitChanger {
  constructor({library,settings,voice,send,onChanged=()=>{},onState=()=>{}}){Object.assign(this,{library,settings,voice,send,onChanged,onState});this.job=null;}
  get busy(){return !!this.job;}
  async start(plan){
    if(this.job)throw new Error('She’s already getting changed.');
    if(!plan||typeof plan.path!=='string'||![plan.wait,plan.ready].every(line=>typeof line?.text==='string'&&line.text.trim()&&line.text.length<=160))throw new Error('The outfit change needs both generated voice lines.');
    if(plan.changing&&!(typeof plan.changing.text==='string'&&plan.changing.text.trim()&&plan.changing.text.length<=160))throw new Error('The changing line was invalid.');
    const target=this.library.list(this.settings.data.avatarPath).find(m=>m.path===plan.path);
    if(!target)throw new Error('That outfit is not in her wardrobe.');if(target.active)throw new Error('She’s already wearing that look.');
    this.library.validate(this.library.resolve(target.path));
    const job=this.job={id:crypto.randomUUID(),target,ready:plan.ready,changing:plan.changing,phase:'preparing'};
    this.onState(true);
    job.timer=setTimeout(()=>this.cancel('The outfit change took too long.',job.id),60000);job.timer.unref?.();
    try{
      this.voice.stop();try{await this.voice.cachePhrase(plan.wait);}catch(error){job.voiceError=error.message;if(this.job===job)this.send('status',{message:error.message});}
      if(this.job!==job)return {};
      job.voicePreparation=(async()=>{try{if(job.changing?.text)await this.voice.cachePhrase(job.changing);if(this.job===job)await this.voice.cachePhrase(plan.ready);}catch(error){if(this.job===job&&job.voiceError!==error.message)this.send('status',{message:error.message});}})();
      job.phase='leaving';this.voice.speak(plan.wait.text,plan.wait.emotion);this.send('reaction',{...plan.wait,outfitReveal:true});this.send('outfit-change',{id:job.id,phase:'start',outfit:target});return {id:job.id};
    }catch(error){this.cancel(error.message,job.id);throw error;}
  }
  hidden(id){
    const job=this.job;if(!job||job.id!==id||job.phase!=='leaving')return {};
    job.phase='changing';
    if(job.changing?.text){this.send('reaction',{...job.changing,outfitReveal:true});this.voice.speak(job.changing.text,job.changing.emotion);}
    return {minHiddenMs:Math.max(1800,(job.changing?.text?.length||0)*60)};
  }
  swapped({id,portrait}){
    const job=this.job;if(!job||job.id!==id||!['leaving','changing'].includes(job.phase))throw new Error('This outfit change is no longer active.');
    this.settings.save({avatarPath:job.target.path});job.phase='returning';this.send('settings',this.settings.public());
    // A description refresh must not undo a successfully installed outfit.
    try{this.onChanged(job.target,portrait);}catch(error){this.send('status',{message:error.message});}
    this.send('reaction',{...job.ready,outfitReveal:true});this.voice.speak(job.ready.text,job.ready.emotion);return {ok:true};
  }
  finished(id){const job=this.job;if(!job||job.id!==id||job.phase!=='returning')return {};clearTimeout(job.timer);this.job=null;this.onState(false);return {};}
  cancel(message,id=this.job?.id){if(!this.job||this.job.id!==id)return;const job=this.job;clearTimeout(job.timer);this.job=null;this.onState(false);this.send('outfit-change',{id:job.id,phase:'cancel',message});}
}
module.exports={OutfitChanger};
