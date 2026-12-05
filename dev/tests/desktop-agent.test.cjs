const test=require('node:test'),assert=require('node:assert/strict');
const {DesktopAgent}=require('../../app/main/desktop-agent.cjs');
const {parseDecision}=require('../../app/main/desktop-protocol.cjs');
const image={image:'data:image/png;base64,test',width:1600,height:900};
const turn=(action,text='I’ll take care of that.')=>({mode:action?'desktop':'chat',reply:{text,emotion:'neutral'},action});
test('a complete chat reply never becomes an action; screenshot sharing can be off',async()=>{
  let captures=0,actions=0;const said=[];
  const agent=new DesktopAgent({decide:async()=>turn(null,'I’m here. What’s on your mind?'),capture:async()=>{captures++;return image;},execute:async()=>{actions++;},release:()=>{},say:r=>said.push(r.text),state:()=>{}});
  await agent.start('How are you?',{withScreen:false});assert.equal(captures,0);assert.equal(actions,0);assert.deepEqual(said,['I’m here. What’s on your mind?']);
});
test('an unavailable screenshot still allows a text greeting without enabling actions',async()=>{
  let actions=0;const messages=[];
  const agent=new DesktopAgent({capture:async()=>{throw Error('capture unavailable');},decide:async input=>{assert.equal(input.snapshot,null);assert.equal(input.allowDesktop,false);return turn(null,'Hey, good to see you.');},execute:async()=>actions++,release:()=>{},say:r=>messages.push(r.text),state:()=>{}});
  await agent.start('hi',{withScreen:true});assert.equal(actions,0);assert.deepEqual(messages,['Hey, good to see you.']);
});
test('an explicit screen request reports capture failure before contacting the chat model',async()=>{
  const agent=new DesktopAgent({
    capture:async()=>{throw new Error('Screen capture unavailable.');},
    decide:async()=>assert.fail('A failed screen request must not become plain chat.'),
    execute:async()=>assert.fail('No input can run without a screenshot.'),
    release:()=>{},say:()=>{},state:()=>{}
  });
  await assert.rejects(agent.start('Can you see my screen?',{withScreen:true}),/Screen capture unavailable/);
});
test('targeted typing is the first action and a fresh screenshot precedes the save click',async()=>{
  const actions=[],snapshots=[],messages=[];let text='',saved=false;
  const agent=new DesktopAgent({
    decide:async input=>{
      const action=!input.snapshot.text?{kind:'type',x:1000,y:140,text:'A small step'}:!input.snapshot.saved?{kind:'click',x:1000,y:280}:{kind:'done'};
      return parseDecision(JSON.stringify({mode:'desktop',message:action.kind==='done'?'The draft is saved.':'Okay.',emotion:'neutral',action}),input.snapshot);
    },
    capture:async()=>{const snapshot={...image,text,saved};snapshots.push(snapshot);return snapshot;},
    execute:async action=>{
      actions.push(action);
      if(action.kind==='type'){assert.equal(actions.length,1);assert.deepEqual({x:action.x,y:action.y},{x:1000,y:140});text=action.text;}
      else {assert.equal(text,'A small step');saved=true;}
      return {ok:true};
    },
    release:()=>{},say:r=>messages.push(r.text),state:()=>{},wait:async()=>{}
  });
  await agent.start('Write and save a draft');await agent.done;
  assert.deepEqual(actions.map(action=>action.kind),['type','click']);
  assert.deepEqual(snapshots.map(({text,saved})=>({text,saved})),[{text:'',saved:false},{text:'A small step',saved:false},{text:'A small step',saved:true}]);
  assert.equal(messages.at(-1),'The draft is saved.');
});
test('a failed action stops before another screenshot or decision',async()=>{
  let captures=0,decisions=0;const messages=[];
  const agent=new DesktopAgent({decide:async()=>{decisions++;return turn({kind:'click',x:10,y:20});},capture:async()=>{captures++;return image;},execute:async()=>({ok:false,message:'The window changed.'}),release:()=>{},say:r=>messages.push(r.text),state:()=>{},wait:async()=>{}});
  await agent.start('Click that');await agent.done;assert.equal(captures,1);assert.equal(decisions,1);assert.equal(agent.running,false);assert.equal(messages.at(-1),'The window changed.');
});
test('cancellation prevents a late action response from continuing the task',async()=>{
  let finish,captures=0;const agent=new DesktopAgent({decide:async()=>turn({kind:'click',x:10,y:20}),capture:async()=>{captures++;return image;},execute:()=>new Promise(resolve=>finish=resolve),release:()=>{},say:()=>{},state:()=>{},wait:async()=>{}});
  await agent.start('Click that');agent.cancel();finish({ok:true});await agent.done;assert.equal(captures,1);assert.equal(agent.running,false);
});
test('the internal protocol validates coordinates, typing and shortcuts without displaying action data',()=>{
  const parse=action=>parseDecision(JSON.stringify({message:'I’ll open it.',mode:'desktop',emotion:'happy',action}),image);
  assert.throws(()=>parse({kind:'click',x:1600,y:10}),/outside/);assert.throws(()=>parse({kind:'key',key:'WIN+R'}),/unsupported/);assert.throws(()=>parse({kind:'type',x:300,y:140,text:'\u0000'}),/typing/);
  assert.throws(()=>parse({kind:'type',text:'hello'}),/outside/);assert.deepEqual(parse({kind:'type',x:300,y:140,text:'hello'}).action,{kind:'type',x:300,y:140,text:'hello'});
  const d=parse({kind:'click',x:1599.9,y:899.9});assert.deepEqual(d.action,{kind:'click',x:1599,y:899});assert.deepEqual(d.reply,{text:'I’ll open it.',emotion:'happy'});
});
