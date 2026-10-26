const fs=require('node:fs');
class DesktopTask {
  constructor(file=null){this.file=file;this.value=null;try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(v&&typeof v.goal==='string')this.value={...v,status:v.status==='working'?'paused':v.status};}catch{}}
  start(goal,previous=null){this.value={goal:previous?.goal||goal,updates:[...(previous?.updates||[]),...(previous?[goal]:[])].slice(-8),plan:previous?.plan||[],completed:previous?.completed||[],recent:previous?.recent||[],status:'working',step:0};this.save();return this.value;}
  progress(decision,step){const p=decision.progress||{};Object.assign(this.value,{step,status:p.status||'working'});if(p.plan?.length)this.value.plan=p.plan;if(Array.isArray(p.completed))this.value.completed=p.completed;if(p.observation)this.value.observation=p.observation;if(p.evidence)this.value.evidence=p.evidence;this.save();}
  action(action,result,toolCall){this.value.recent.push({action,result:{ok:!!result?.ok,message:String(result?.message||'').slice(0,350)},...(toolCall?{toolCall}:{})});this.value.recent=this.value.recent.slice(-10);this.save();}
  finish(status){if(this.value){this.value.status=status;this.save();}}
  snapshot(){return this.value?JSON.parse(JSON.stringify(this.value)):null;}
  save(){if(this.file)fs.writeFileSync(this.file,JSON.stringify(this.value,null,2));}
}
module.exports={DesktopTask};
