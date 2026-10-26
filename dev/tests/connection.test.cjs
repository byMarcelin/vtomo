const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Settings}=require('../../app/main/settings.cjs');
const {Brain}=require('../../app/main/brain.cjs');
test('saved DeepSeek credentials override an invalid environment key',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'marcy-credentials-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const previous=process.env.DEEPSEEK_API_KEY;process.env.DEEPSEEK_API_KEY='invalid-environment-key';
  t.after(()=>{if(previous===undefined)delete process.env.DEEPSEEK_API_KEY;else process.env.DEEPSEEK_API_KEY=previous;});
  const settings=new Settings(dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()});
  assert.equal(settings.key(),'invalid-environment-key');settings.setKey('saved-deepseek-key');
  assert.equal(settings.key(),'saved-deepseek-key');
  assert.throws(()=>settings.save({model:'gpt-4o'}),/DeepSeek model/);
});
test('connection verification contacts DeepSeek directly and validates the model',async t=>{
  let called;
  t.mock.method(global,'fetch',async(url,options)=>{called={url,options};return new Response(JSON.stringify({data:[{id:'deepseek-flash'}]}));});
  const brain=new Brain({key:()=> 'test-key',data:{model:'deepseek-flash'}},()=>{});
  assert.equal((await brain.checkConnection()).connected,true);
  assert.equal(called.url,'https://api.deepseek.com/models');
  assert.equal(called.options.headers.Authorization,'Bearer test-key');
});
test('a transient network failure retries and a greeting stays a complete chat reply',async()=>{
  let calls=0;const requests=[];
  const brain=new Brain({key:()=> 'test-key',data:{model:'deepseek-flash',personality:''}},()=>{},{fetcher:async(url,options)=>{
    calls++;if(calls===1)throw new TypeError('fetch failed');requests.push(JSON.parse(options.body));
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({mode:'chat',message:'Hey! What’s up?',emotion:'happy',action:null})}}]}));
  }});
  const result=await brain.desktopTurn({text:'hi',allowDesktop:false});assert.equal(calls,2);assert.equal(result.action,null);assert.equal(result.reply.text,'Hey! What’s up?');assert.equal(requests[0].stream,false);assert.equal(requests[0].messages.at(-1).content,'hi');
});
test('empty or truncated JSON is retried before any decision or history entry is exposed',async()=>{
  let calls=0;const replies=['','{"message":',JSON.stringify({message:'Hey! I’m here.',mode:'chat',emotion:'happy',action:null})];
  const brain=new Brain({key:()=> 'test-key',data:{model:'deepseek-flash'}},()=>{},{fetcher:async()=>new Response(JSON.stringify({choices:[{message:{content:replies[calls++]}}]}))});
  const result=await brain.desktopTurn({text:'hi'});assert.equal(calls,3);assert.equal(result.reply.text,'Hey! I’m here.');assert.equal(result.action,null);assert.equal(brain.history.length,2);
});
test('requests keep text history, disable reasoning, and attach only the current image',async()=>{
  const bodies=[],brain=new Brain({key:()=> 'test-key',data:{model:'deepseek-flash'}},()=>{},{fetcher:async(_url,options)=>{
    bodies.push(JSON.parse(options.body));return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({message:'I’m here.',mode:'chat',action:null})}}]}));
  }});
  brain.history=[{role:'user',content:'old private message'},{role:'assistant',content:'old answer'},{role:'user',content:[{type:'image_url',image_url:{url:'old-image'}}]}];
  await brain.desktopTurn({text:'current message',snapshot:{image:'current-image',width:100,height:100}});
  const body=bodies[0];assert.equal(body.messages.length,4);assert.equal(body.thinking.type,'disabled');assert.equal(body.reasoning_effort,'none');
  assert.equal(body.messages[1].content,'old private message');assert.equal(JSON.parse(body.messages[2].content).message,'old answer');assert.equal(JSON.stringify(body).includes('old-image'),false);assert.equal(body.messages.at(-1).content[1].image_url.url,'current-image');
});
test('text-only history survives restart and clear removes it',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'marcy-history-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const historyFile=path.join(dir,'history.json'),settings={key:()=> 'test-key',data:{model:'deepseek-flash'}},fetcher=async()=>new Response(JSON.stringify({choices:[{message:{content:'<okay> I remember that.'}}]}));
  const first=new Brain(settings,()=>{},{historyFile,fetcher});await first.ask({text:'My project is called Moon.',image:'private-screenshot'});
  const saved=fs.readFileSync(historyFile,'utf8');assert.equal(saved.includes('private-screenshot'),false);assert.ok(saved.includes('Moon'));
  const next=new Brain(settings,()=>{},{historyFile,fetcher});assert.deepEqual(next.history,first.history);next.clearHistory();assert.deepEqual(JSON.parse(fs.readFileSync(historyFile)),[]);
});
test('empty JSON mode switches to plain JSON prompting instead of repeating the broken mode',async()=>{
  const bodies=[],brain=new Brain({key:()=> 'test-key',data:{model:'deepseek-flash'}},()=>{},{fetcher:async(_url,options)=>{
    const body=JSON.parse(options.body);bodies.push(body);return new Response(JSON.stringify({choices:[{message:{content:bodies.length===1?'':JSON.stringify({message:'Okay!',mode:'chat',action:null})}}]}));
  }});
  assert.equal((await brain.desktopTurn({text:'hello'})).reply.text,'Okay!');assert.equal(bodies[0].response_format.type,'json_object');assert.equal(bodies[1].response_format,undefined);
});
