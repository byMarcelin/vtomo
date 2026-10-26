const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {parseToolChoice}=require('../../app/main/desktop-tools.cjs');
const {Brain}=require('../../app/main/brain.cjs');
const {DesktopAgent}=require('../../app/main/desktop-agent.cjs');
const {DesktopTask}=require('../../app/main/desktop-task.cjs');
const {DesktopRules}=require('../../app/main/desktop-rules.cjs');
const {isDesktopRequest}=require('../../app/main/app-guides.cjs');
const snapshot={image:'new-image',width:1200,height:900,app:'VRoidStudio.exe'};
const call=(name,args,id='call-1')=>({role:'assistant',content:null,tool_calls:[{id,type:'function',function:{name,arguments:JSON.stringify(args)}}]});
const use=(action,extra={})=>parseToolChoice(call('use_desktop',{message:'Okay!',action,plan:['Open Hairstyle','Choose a preset','Set color'],completed:[],observation:'The requested panel is visible.',...extra}),snapshot);
const chat=()=>({mode:'chat',reply:{text:'I’ll do that.',emotion:'happy'},action:null});
const done=()=>parseToolChoice(call('finish_task',{message:'Got it!',status:'done',evidence:'The chosen preset and color are visible.'}),snapshot);

test('tool calls validate a targeted action and retain the checklist and real call id',()=>{
  const d=use({kind:'click',x:120,y:250});assert.deepEqual(d.action,{kind:'click',x:120,y:250});assert.equal(d.toolCall.id,'call-1');assert.equal(d.progress.plan.length,3);
  assert.throws(()=>use({kind:'click',x:5000,y:250}),/outside/);
  const twice=call('use_desktop',{});twice.tool_calls.push(twice.tool_calls[0]);assert.throws(()=>parseToolChoice(twice,snapshot),/exactly one/);
});
test('VRoid color typing removes duplicate hashtags and replaces, while ordinary text stays exact',()=>{
  assert.deepEqual(use({kind:'type',x:150,y:400,text:'##a1b2c3',field:'vroid_hex'}).action,{kind:'type',x:150,y:400,text:'A1B2C3',replace:true,field:'vroid_hex'});
  assert.equal(use({kind:'type',x:150,y:400,text:'#a1b2c3 in my code'}).action.text,'#a1b2c3 in my code');
  assert.throws(()=>use({kind:'type',x:150,y:400,text:'red please',field:'vroid_hex'}),/hex digits/);
});
test('scrolls target a pane and normalize up/down without requiring a prior click',()=>{
  assert.deepEqual(use({kind:'scroll',x:600,y:350,direction:'down',amount:480}).action,{kind:'scroll',x:600,y:350,amount:-480});
  assert.equal(use({kind:'scroll',x:600,y:350,direction:'up'}).action.amount,360);
  assert.throws(()=>use({kind:'scroll',x:1200,y:350,amount:-360}),/outside/);
});
test('choosing her own outfit produces the built-in outfit operation without desktop permission',()=>{
  const d=parseToolChoice(call('change_outfit',{message:'Gimme a sec!',path:'models/white.vrm',changing:'Where did the other sock go?',ready:'Okay, look!'}),null);
  assert.equal(d.mode,'outfit');assert.equal(d.action,null);assert.equal(d.reply.outfit.path,'models/white.vrm');
});
test('a progress reply does not stop the rest of a multi-step task',async()=>{
  const decisions=[use({kind:'click',x:120,y:250}),chat(),use({kind:'scroll',x:600,y:350,amount:-360},{completed:['Open Hairstyle']}),use({kind:'type',x:150,y:400,text:'##8ec5ff',field:'vroid_hex'},{completed:['Open Hairstyle','Choose a preset']}),done()];
  const actions=[],inputs=[];const a=new DesktopAgent({decide:async input=>{inputs.push(input);return decisions.shift();},capture:async()=>snapshot,execute:async action=>{actions.push(action);return {ok:true,message:'injected'};},release:()=>{},say:()=>{},state:()=>{},wait:async()=>{}});
  await a.start('Open Hairstyle, choose a preset and set its color');await a.done;
  assert.deepEqual(actions.map(a=>a.kind),['click','scroll','type']);assert.equal(actions[2].text,'8EC5FF');assert.equal(a.task.status,'done');
  const continuation=inputs.at(-1).task;assert.equal(continuation.goal,'Open Hairstyle, choose a preset and set its color');assert.equal(continuation.recent[0].action.x,120);assert.equal(continuation.recent[0].result.ok,true);
});
test('a clear click request cannot stop at a promise or demand a second go-ahead',async()=>{
  const decisions=[chat(),use({kind:'click',x:120,y:250}),done()],actions=[];
  const a=new DesktopAgent({decide:async()=>decisions.shift(),capture:async()=>snapshot,execute:async action=>{actions.push(action);return {ok:true};},release:()=>{},say:()=>{},state:()=>{},wait:async()=>{}});
  await a.start('Click the Hairstyle tab');await a.done;assert.equal(actions.length,1);assert.equal(a.task.status,'done');
  assert.equal(isDesktopRequest('Pick a movie for tonight'),false);
});
test('repeated unchanged input is blocked and the next decision can correct its location',async()=>{
  let count=0;const actions=[];
  const a=new DesktopAgent({decide:async()=>++count<=3?use({kind:'click',x:120,y:250}):count===4?use({kind:'click',x:300,y:250}):done(),capture:async()=>snapshot,execute:async action=>{actions.push(action);return {ok:true};},release:()=>{},say:()=>{},state:()=>{},wait:async()=>{}});
  await a.start('Click Hairstyle');await a.done;assert.deepEqual(actions.map(a=>a.x),[120,120,300]);assert.equal(a.task.status,'done');
});
test('a long list can receive repeated scrolls at the same point when fresh screenshots show progress',async()=>{
  let captures=0,decisions=0;const actions=[];
  const a=new DesktopAgent({decide:async()=>++decisions<=4?use({kind:'scroll',x:600,y:350,amount:-360}):done(),capture:async()=>({...snapshot,image:'list-position-'+captures++}),execute:async action=>{actions.push(action);return {ok:true};},release:()=>{},say:()=>{},state:()=>{},wait:async()=>{}});
  await a.start('Scroll down to the bottom of this list');await a.done;assert.equal(actions.length,4);assert.equal(a.task.status,'done');
});
test('an already authorized click does not require a second permission prompt',async()=>{
  const permission=parseToolChoice(call('finish_task',{message:'Should I click it?',status:'needs_input',evidence:'Waiting for permission.'}),snapshot);
  const decisions=[permission,use({kind:'click',x:120,y:250}),done()],actions=[];
  const a=new DesktopAgent({decide:async()=>decisions.shift(),capture:async()=>snapshot,execute:async action=>{actions.push(action);return {ok:true};},release:()=>{},say:()=>{},state:()=>{},wait:async()=>{}});
  await a.start('Click the Hairstyle tab');await a.done;assert.equal(actions.length,1);assert.equal(a.task.status,'done');
});
test('genuinely missing information and security prompts still pause without injecting input',async()=>{
  for(const evidence of ['The document asks for an unknown password.','An administrator permission prompt blocks this window.','The requested account is not specified.']){
    const actions=[];let calls=0;
    const blocked=parseToolChoice(call('finish_task',{message:'I need your help here.',status:'needs_input',evidence}),snapshot);
    const a=new DesktopAgent({decide:async()=>{calls++;return blocked;},capture:async()=>snapshot,execute:async action=>actions.push(action),release:()=>{},say:()=>{},state:()=>{},wait:async()=>{}});
    await a.start('Open the Hairstyle tab');assert.equal(calls,1);assert.equal(actions.length,0);assert.equal(a.task.status,'needs_input');
  }
});
test('saved unfinished tasks pause across restart and app corrections persist separately from personal memory',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'companion-task-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'task.json'),task=new DesktopTask(file);task.start('Choose a hairstyle');task.progress(use({kind:'click',x:120,y:250}),1);
  const restored=new DesktopTask(file);assert.equal(restored.value.status,'paused');assert.equal(restored.value.plan.length,3);
  const rulesFile=path.join(dir,'rules.json'),rules=new DesktopRules(rulesFile);rules.learn('No, replace the color without the hashtag.','VRoidStudio.exe');rules.learn('My name is Ben.','VRoidStudio.exe');
  assert.equal(new DesktopRules(rulesFile).forApp('VRoidStudio.exe').length,1);assert.equal(new DesktopRules(rulesFile).forApp('notepad.exe').length,0);
});
test('the next DeepSeek request gets actual tool results, full task state and only its current screenshot',async()=>{
  let payload;const first=use({kind:'click',x:120,y:250});
  const b=new Brain({key:()=> 'test',data:{model:'deepseek-flash'}},()=>{},{fetcher:async(_url,options)=>{payload=JSON.parse(options.body);return new Response(JSON.stringify({choices:[{message:call('use_desktop',{message:'There!',action:{kind:'scroll',x:600,y:350,amount:-360},plan:['Open Hairstyle','Pick hair'],completed:['Open Hairstyle'],observation:'The grid is open.'},'call-2')}]}));}});
  const result=await b.desktopTurn({text:'Continue.',snapshot,allowDesktop:true,task:{goal:'Pick hair',plan:['Open Hairstyle','Pick hair'],completed:['Open Hairstyle'],recent:[{action:first.action,result:{ok:true,message:'clicked'},toolCall:first.toolCall}],requireTool:true}});
  assert.equal(result.action.kind,'scroll');assert.equal(payload.tool_choice,'required');assert.ok(payload.messages.some(m=>m.role==='tool'&&m.tool_call_id==='call-1'));assert.match(payload.messages[0].content,/VRoid Studio quick operating guide/);assert.match(payload.messages[0].content,/"x":120/);assert.equal(payload.messages.at(-1).content[1].image_url.url,'new-image');
});
