const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {TaskManager}=require('../../app/main/tasks.cjs');
const {FocusGuard}=require('../../app/main/focus-guard.cjs');
const {Brain}=require('../../app/main/brain.cjs');
const {runtimePaths}=require('../../app/main/runtime-paths.cjs');
function manager(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vtomo-tasks-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return new TaskManager(dir);}
test('tasks retain deadlines, active work and real completion dates across restart',t=>{
  const tasks=manager(t),a=tasks.add({title:'Finish the SQL report',workApp:'Visual Studio Code',focus:true,dueAt:'2026-10-27T18:00:00+03:00'}),b=tasks.add({title:'Read the notes'});
  assert.equal(tasks.active.id,a.id);assert.equal(tasks.add({title:a.title}).id,a.id);
  tasks.update({id:b.id,dueAt:'2026-10-28T09:00:00Z'});tasks.complete({id:a.id});assert.equal(tasks.active,null);
  const saved=new TaskManager(path.dirname(tasks.file));assert.equal(saved.items.length,2);assert.equal(saved.resolve({id:a.id}).status,'done');assert.equal(saved.daily().completed,1);
  assert.equal(saved.complete({id:a.id}).changed,false);assert.throws(()=>saved.complete({title:'imagined task'}));assert.throws(()=>saved.update({id:b.id,dueAt:'tomorrow'}));assert.equal(saved.resolve({id:b.id}).dueAt,'2026-10-28T09:00:00.000Z');
  saved.focus({id:b.id});saved.remove({id:b.id});assert.equal(saved.active,null);
});
test('task tool calls execute and receive real results; completion celebrates only once',async t=>{
  const tasks=manager(t),events=[],bodies=[];let request=0;
  const settings={data:{name:'Nia',model:'deepseek-flash'},key:()=> 'test'};
  const brain=new Brain(settings,(type,data)=>events.push({type,data}),{tasks,fetcher:async(_url,options)=>{bodies.push(JSON.parse(options.body));request++;const message=request===1?{content:null,tool_calls:[{id:'a',type:'function',function:{name:'add_task',arguments:JSON.stringify({title:'Build the UI',focus:true,message:'on it'})}}]}:{content:'<happy> got it'};return new Response(JSON.stringify({choices:[{message}]}));}});
  await brain.ask({text:"I'm working on Build the UI"});assert.equal(tasks.active.title,'Build the UI');assert.ok(bodies[0].tools.some(t=>t.function.name==='add_task'));assert.match(bodies[1].messages.at(-1).content,/Build the UI/);
  brain.applyTaskTool('complete_task',{id:tasks.active.id});brain.applyTaskTool('complete_task',{title:'Build the UI'});assert.equal(events.filter(e=>e.type==='task-celebration').length,1);
});
function guardFixture(t,overrides={}){
  const tasks=manager(t);tasks.add({title:'Work on the app',focus:true,workApp:'Visual Studio Code'});let now=10000000;
  const settings={data:{focusGuard:true,focusGuardMinutes:2,focusGuardMode:'return',desktopControl:true}},calls={checks:0,actions:[],messages:[]};
  let decision={status:'distracted',confidence:.99,evidence:'Unrelated gaming video is selected.',message:'back to the app?',action:'return_to_work',target:{x:25,y:90,role:'work_control'}};
  const guard=new FocusGuard({settings,tasks,clock:()=>now,available:()=>true,snapshot:async()=>({width:200,height:100,app:'chrome'}),assess:async()=>{calls.checks++;return decision;},perform:async action=>{calls.actions.push(action);return {ok:true};},say:reply=>calls.messages.push(reply),...overrides});
  return {guard,settings,tasks,calls,advance:ms=>now+=ms,decide:value=>decision=value};
}
test('focus mode is off by default in settings and never observes or acts while disabled',async t=>{
  const {defaults}=require('../../app/main/settings.cjs');assert.equal(defaults.focusGuard,false);
  const f=guardFixture(t);f.settings.data.focusGuard=false;await f.guard.tick();assert.equal(f.calls.checks,0);f.settings.data.focusGuard=true;await f.guard.tick();assert.equal(f.calls.actions.length,1);
  await f.guard.tick();assert.equal(f.calls.checks,1);f.advance(120000);await f.guard.tick();assert.equal(f.calls.checks,2);assert.equal(f.calls.actions.length,1);
});
test('uncertainty, bad coordinates and unapproved tab closing cannot cause input',async t=>{
  for(const decision of [{status:'uncertain',confidence:.99},{status:'distracted',confidence:.8},{status:'distracted',confidence:.99,action:'close_tab',target:{x:12,y:15,role:'tab_close'}},{status:'distracted',confidence:.99,action:'return_to_work',target:{x:999,y:15,role:'work_control'}}]){
    const f=guardFixture(t);f.decide({message:'hey',evidence:'visible',...decision});await f.guard.tick();assert.equal(f.calls.actions.length,0);
  }
  const f=guardFixture(t);f.settings.data.focusGuardMode='close_tab';f.decide({status:'distracted',confidence:.99,message:'back to work?',evidence:'Unrelated video in selected tab.',action:'close_tab',target:{x:14,y:10,role:'tab_close'}});await f.guard.tick();assert.equal(f.calls.actions.length,1);
});
test('a focus check cancelled or completed during analysis never clicks late',async t=>{
  let resolve;const pending=new Promise(r=>resolve=r),f=guardFixture(t,{assess:()=>pending});const run=f.guard.tick();await new Promise(r=>setImmediate(r));f.tasks.complete({id:f.tasks.active.id});f.guard.cancel();resolve({status:'distracted',confidence:1,evidence:'video',message:'hey',action:'return_to_work',target:{x:1,y:1,role:'work_control'}});await run;assert.equal(f.calls.actions.length,0);assert.equal(f.calls.messages.length,0);
});
test('installed builds keep data writable and workers/native code outside the archive',()=>{
  const p=runtimePaths({packaged:true,sourceRoot:'C:/Program Files/Vtomo/resources/app.asar',resourcesPath:'C:/Program Files/Vtomo/resources',appData:'C:/Users/demo/AppData/Roaming'});assert.match(p.data,/Vtomo$/);assert.ok(!p.data.includes('Program Files'));assert.match(p.native,/resources.*native.*Marcy.Native.exe/);assert.ok(!p.workerRoot.includes('app.asar'));
});
