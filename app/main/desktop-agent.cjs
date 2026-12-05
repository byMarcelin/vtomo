const {DesktopTask}=require('./desktop-task.cjs');
const {isDesktopRequest}=require('./app-guides.cjs');
const {textOnlyConversation}=require('./character.cjs');
const redundantPermission=decision=>{
  const message=`${decision.reply?.text||''} ${decision.progress?.evidence||''}`;
  if(/\b(admin|administrator|UAC|password|credential|elevation|security prompt|access denied)\b/i.test(message))return false;
  return decision.progress?.status==='needs_input'&&/\b(permission|go.?ahead|say go|shall I|should I|want me to|ready for me|confirm (?:the |this )?(?:click|action|selection))\b/i.test(message);
};
// Spoken progress and tool execution are independent. A task ends explicitly.
class DesktopAgent {
  constructor({decide,capture,execute,release,say,state,taskFile=null,wait=(ms,signal)=>new Promise((resolve,reject)=>{const stop=()=>{clearTimeout(timer);reject(new Error('Task stopped.'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();})}){
    Object.assign(this,{decide,capture,execute,release,say,state,wait});this.record=new DesktopTask(taskFile);this.epoch=0;this.running=false;this.done=Promise.resolve();
  }
  get task(){return this.record.snapshot();}
  cancel(){this.epoch++;this.abort?.abort();this.running=false;if(this.record.value?.status==='working')this.record.finish('paused');this.state({active:false});this.release();}
  async start(text,{withScreen=true,enabled=true,previous=null}={}){
    this.cancel();const epoch=this.epoch,abort=this.abort=new AbortController();let snapshot=null;
    if(withScreen&&!textOnlyConversation(text))snapshot=await this.capture();
    if(epoch!==this.epoch)return {reply:{text:'Task stopped.',emotion:'neutral'}};
    let first=await this.decide({text,snapshot,allowDesktop:enabled&&!!snapshot,...(previous?{task:{...previous,updates:[...(previous.updates||[]),text],step:0}}:{})});
    if(epoch!==this.epoch)return {reply:{text:'Task stopped.',emotion:'neutral'}};
    const requested=!!previous||!first.taskResult&&(isDesktopRequest(text)||!!first.action);
    if(requested)this.record.start(text,previous);
    if(requested&&enabled&&snapshot){try{first=await this.requireNext(first,snapshot,epoch,'The user already requested this task. No tool has executed yet. Act now or identify genuinely missing information.');}catch(error){this.record.finish('paused');throw error;}}
    if(epoch!==this.epoch)return {reply:first.reply};
    if(first.action&&first.action.kind!=='done'&&(!enabled||!snapshot))throw new Error('Desktop actions need permission and a current screenshot.');
    this.say(first.reply,!!snapshot);
    if(!first.action||first.action.kind==='done'){
      if(requested){this.record.progress(first,0);this.record.finish(first.reply.outfit?'done':first.progress?.status==='needs_input'?'needs_input':first.action?.kind==='done'?'done':'paused');}
      this.release();return {reply:first.reply};
    }
    this.running=true;this.state({active:true,step:1,plan:this.record.value.plan});
    this.done=this.loop({epoch,abort,decision:first,snapshot}).catch(error=>{
      if(epoch===this.epoch){this.record.finish('paused');this.say({text:error.message,emotion:'confused'},false);}
    }).finally(()=>{if(epoch===this.epoch){this.running=false;this.state({active:false});this.release();}});
    return {reply:first.reply,taskStarted:true};
  }
  async requireNext(decision,snapshot,epoch,feedback){
    for(let retry=0;retry<2&&(!decision.action||redundantPermission(decision))&&!decision.reply.outfit&&(decision.progress?.status!=='needs_input'||redundantPermission(decision));retry++){
      if(epoch!==this.epoch)return decision;
      decision=await this.decide({text:'Continue the authorized task. A spoken progress sentence does not execute a step or finish the task.',snapshot,task:{...this.record.snapshot(),feedback,requireTool:true},allowDesktop:true});
    }
    if((!decision.action&&!decision.reply.outfit&&decision.progress?.status!=='needs_input')||redundantPermission(decision))throw new Error('I lost the next step before doing it. The task is paused.');
    return decision;
  }
  async loop({epoch,abort,decision,snapshot}){
    let previous='',previousImage=null,repeats=0,failures=0;
    for(let step=1;step<=40&&epoch===this.epoch;step++){
      const action=decision.action;
      this.record.progress(decision,step);
      if(!action||action.kind==='done'){this.record.finish(decision.progress?.status==='needs_input'?'needs_input':action?.kind==='done'?'done':'paused');return;}
      const signature=JSON.stringify(action);repeats=signature===previous&&snapshot?.image===previousImage?repeats+1:0;
      if(repeats>=2){
        decision=await this.decide({text:'The same action was already attempted twice. Do not repeat it. Inspect the current screenshot and fix the approach or finish with visible evidence.',snapshot,task:{...this.record.snapshot(),feedback:'Repeated unchanged action blocked before injection.',requireTool:true},allowDesktop:true});
        if(epoch!==this.epoch)return;
        if(JSON.stringify(decision.action)===signature)throw new Error('That control still isn’t responding. I paused before repeating the same attempt.');
        decision=await this.requireNext(decision,snapshot,epoch,'Choose a corrected next tool, or explicitly finish with evidence.');
        this.say(decision.reply,true);
        repeats=0;continue;
      }
      previous=signature;previousImage=snapshot?.image;
      this.state({active:true,step,action:action.kind,plan:this.record.value.plan,completed:this.record.value.completed});
      const result=action.kind==='wait'?(await this.wait(action.ms,abort.signal),{ok:true}):await this.execute(action,snapshot,abort.signal);
      if(epoch!==this.epoch)return;
      this.record.action(action,result,decision.toolCall);
      if(!result?.ok){if(!result?.retryable||++failures>2)throw new Error(result?.message||'That action did not finish. I paused the task.');}else failures=0;
      await this.wait(result?.ok?550:200,abort.signal);if(epoch!==this.epoch)return;
      snapshot=await this.capture();if(epoch!==this.epoch)return;
      decision=await this.decide({text:'Continue the whole user task using this fresh screenshot. Verify the last result, retain unfinished steps, and execute the next tool. Finish only when the whole goal is visibly complete.',snapshot,task:this.record.snapshot(),allowDesktop:true});
      if(epoch!==this.epoch)return;
      decision=await this.requireNext(decision,snapshot,epoch,'The task is still active. Use the next tool or finish_task with done/needs_input and evidence. A reply alone does not complete it.');
      if(epoch!==this.epoch)return;
      this.say(decision.reply,true);
    }
    if(epoch===this.epoch)throw new Error('I reached my step limit. The unfinished checklist is saved; ask me to continue.');
  }
}
module.exports={DesktopAgent};
