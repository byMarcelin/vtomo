// Opt-in supervision. One visible click at most; no typing, shell, or window close.
class FocusGuard{
  constructor({settings,tasks,available,snapshot,assess,perform,say,state,clock=Date.now}){Object.assign(this,{settings,tasks,available,snapshot,assess,perform,say,state,clock});this.nextAt=0;this.lastIntervention=0;this.epoch=0;this.busy=false;}
  cancel(){this.epoch++;this.controller?.abort();this.busy=false;}
  async tick(){
    const config=this.settings.data,task=this.tasks.active,now=this.clock();
    if(!config.focusGuard||!task||this.busy||!this.available()||now<this.nextAt)return;
    this.nextAt=now+Math.max(1,Math.min(3,Number(config.focusGuardMinutes)||2))*60000;
    const epoch=++this.epoch,controller=this.controller=new AbortController();this.busy=true;
    try{
      const snapshot=await this.snapshot();if(epoch!==this.epoch)return;
      const decision=await this.assess({task,snapshot,signal:controller.signal});
      if(epoch!==this.epoch||!this.settings.data.focusGuard||this.tasks.active?.id!==task.id||!this.available())return;
      const valid=decision?.status==='distracted'&&decision.confidence>=.9&&typeof decision.message==='string'&&decision.message.trim()&&typeof decision.evidence==='string'&&decision.evidence.trim();
      if(!valid||this.clock()-this.lastIntervention<6*60000){this.state?.({phase:'checked',status:decision?.status||'uncertain'});return;}
      const target=decision.target,within=target&&Number.isFinite(target.x)&&Number.isFinite(target.y)&&target.x>=0&&target.y>=0&&target.x<snapshot.width&&target.y<snapshot.height;
      const browser=/chrome|msedge|firefox|brave|opera|vivaldi/i.test(snapshot.app||'');
      const allowed=within&&this.settings.data.desktopControl&&config.focusGuardMode!=='remind'&&((decision.action==='return_to_work'&&target.role==='work_control')||(decision.action==='close_tab'&&target.role==='tab_close'&&config.focusGuardMode==='close_tab'&&browser));
      this.lastIntervention=this.clock();this.say({text:decision.message.slice(0,240),emotion:'soft'});
      if(allowed){const result=await this.perform({kind:'click',x:Math.round(target.x),y:Math.round(target.y)},snapshot,controller.signal,decision);this.state?.({phase:'acted',action:decision.action,ok:!!result?.ok});}
      else this.state?.({phase:'reminded',action:'remind'});
    }catch(error){if(error.name!=='AbortError')this.state?.({phase:'error',message:error.message});}
    finally{if(epoch===this.epoch)this.busy=false;}
  }
}
module.exports={FocusGuard};
