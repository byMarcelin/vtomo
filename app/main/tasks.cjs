const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
class TaskManager{
  constructor(directory,file='tasks.json'){
    this.file=path.join(directory,file);this.items=[];this.activeId=null;
    try{const saved=JSON.parse(fs.readFileSync(this.file,'utf8'));this.items=(saved.items||[]).filter(t=>typeof t.id==='string'&&typeof t.title==='string'&&['pending','done'].includes(t.status)).slice(0,100);this.activeId=saved.activeId;}catch{}
    if(!this.items.some(t=>t.id===this.activeId&&t.status==='pending'))this.activeId=null;
  }
  daily(now=new Date()){
    const start=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime(),end=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
    return {completed:this.items.filter(t=>t.status==='done'&&Date.parse(t.completedAt)>=start&&Date.parse(t.completedAt)<end).length,due:this.items.filter(t=>t.status==='pending'&&Date.parse(t.dueAt)>=start&&Date.parse(t.dueAt)<end).length,overdue:this.items.filter(t=>t.status==='pending'&&t.dueAt&&Date.parse(t.dueAt)<now.getTime()).length};
  }
  snapshot(){return {items:this.items.map(t=>({...t})),activeId:this.activeId,daily:this.daily()};}
  get active(){return this.items.find(t=>t.id===this.activeId&&t.status==='pending')||null;}
  save(){fs.mkdirSync(path.dirname(this.file),{recursive:true});const temporary=this.file+'.tmp';fs.writeFileSync(temporary,JSON.stringify(this.snapshot(),null,2));fs.renameSync(temporary,this.file);}
  resolve({id,title}={}){const item=id?this.items.find(t=>t.id===id):title?this.items.find(t=>t.title.toLocaleLowerCase()===title.trim().toLocaleLowerCase()):this.active;if(!item)throw new Error('Choose a saved task by its ID or exact title.');return item;}
  add({title,dueAt,workApp,focus=false}={}){
    if(typeof title!=='string'||!title.trim())throw new Error('Give the task a title.');
    const clean=title.trim().slice(0,240);let due=null;
    if(dueAt){if(!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(dueAt)||!Number.isFinite(Date.parse(dueAt)))throw new Error('Use an ISO due time with a timezone.');due=new Date(dueAt).toISOString();}
    const existing=this.items.find(t=>t.status==='pending'&&t.title.toLocaleLowerCase()===clean.toLocaleLowerCase());
    if(existing){if(focus)this.activeId=existing.id;this.save();return existing;}
    if(this.items.length>=100)throw new Error('Remove an old task before adding another.');
    const item={id:crypto.randomUUID(),title:clean,dueAt:due,workApp:typeof workApp==='string'?workApp.trim().slice(0,120):'',status:'pending',createdAt:new Date().toISOString()};this.items.unshift(item);if(focus)this.activeId=item.id;this.save();return item;
  }
  complete(args){const item=this.resolve(args),changed=item.status!=='done';item.status='done';item.completedAt=new Date().toISOString();if(this.activeId===item.id)this.activeId=null;this.save();return {...item,changed};}
  remove(args){const item=this.resolve(args);this.items=this.items.filter(t=>t.id!==item.id);if(this.activeId===item.id)this.activeId=null;this.save();return item;}
  update({id,dueAt,workApp}){
    const item=this.resolve({id});
    if(dueAt!==undefined&&dueAt!==null&&(!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(dueAt)||!Number.isFinite(Date.parse(dueAt))))throw new Error('Use an ISO due time with a timezone.');
    if(dueAt!==undefined)item.dueAt=dueAt?new Date(dueAt).toISOString():null;
    if(typeof workApp==='string')item.workApp=workApp.trim().slice(0,120);
    this.save();return item;
  }
  focus(args){const item=this.resolve(args);if(item.status!=='pending')throw new Error('That task is already complete.');this.activeId=item.id;this.save();return item;}
  pause(){this.activeId=null;this.save();}
  apply(name,args){if(name==='add_task')return this.add(args);if(name==='update_task')return this.update(args);if(name==='complete_task')return this.complete(args);if(name==='remove_task')return this.remove(args);if(name==='focus_task')return this.focus(args);if(name==='pause_focus'){this.pause();return {paused:true};}throw new Error('Unknown task tool.');}
  prompt(){return `Saved user tasks: ${JSON.stringify(this.snapshot())}. Current time: ${new Date().toISOString()}; local time: ${new Date().toString()}. Task tools change this real list. Add only tasks the user explicitly requests or says they are working on. Never invent tasks from a screenshot. Use focus:true when they explicitly say they are working on the task now. Leave dueAt empty unless the user supplies a date/time; ask to clarify ambiguous dates. Mark done only when the user says it is complete; resolve "it" to the active task or ask if ambiguous. Daily completed/due/overdue counts are real saved records. You may give a friendly daily recap from them, but cannot infer hours worked, effort, or someone's worth from a screen or count. A task has no desktop authority by itself. Focus supervision requires its separate Settings toggle. Never claim the list changed without a successful tool call.`;}
}
const tool=(name,description,properties,required=[])=>({type:'function',function:{name,description,parameters:{type:'object',properties:{message:{type:'string',description:'Your short natural reply.'},emotion:{type:'string'},...properties},required:['message',...required],additionalProperties:false}}});
const reference={id:{type:'string',description:'Exact saved task ID.'},title:{type:'string',description:'Exact saved task title, if no ID.'}};
const TASK_TOOLS=[tool('add_task','Save a task explicitly given by the user.',{title:{type:'string'},dueAt:{type:'string',description:'Optional ISO date-time with timezone; only if supplied by the user.'},workApp:{type:'string',description:'Work app/project explicitly named by the user.'},focus:{type:'boolean',description:'True if they say they are working on this now.'}},['title']),tool('complete_task','Mark the task done after the user says they completed it.',reference),tool('remove_task','Remove a task when asked.',reference),tool('focus_task','Choose the saved task the user says they are working on.',reference),tool('pause_focus','Pause the current focus session.',{})];
TASK_TOOLS.push(tool('update_task','Change a saved task deadline or work app when asked.',{id:{type:'string'},dueAt:{type:['string','null'],description:'ISO date-time with timezone, or null to clear the deadline.'},workApp:{type:'string'}},['id']));
const taskTool=name=>TASK_TOOLS.some(t=>t.function.name===name);
function taskTopic(text){return /^(?:done|finished|completed)[.!\s]*$/i.test(text.trim())||/\b(?:tasks?|to.?do|remind me|i(?:'m| am|m) working (?:on|in)|i (?:finished|completed|am done)|i['’]?m done|done with|focus (?:on|mode|session)|pause focus)\b/i.test(text);}
module.exports={TaskManager,TASK_TOOLS,taskTool,taskTopic};
