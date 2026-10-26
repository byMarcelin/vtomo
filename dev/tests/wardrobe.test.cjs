const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {ModelLibrary}=require('../../app/main/models.cjs');
const {OutfitChanger}=require('../../app/main/outfit-change.cjs');
const {WardrobeWalk}=require('../../app/shared/wardrobe-walk.cjs');
const {parseDecision}=require('../../app/main/desktop-protocol.cjs');

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'companion-wardrobe-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const library=new ModelLibrary(root);
  const json=Buffer.from(JSON.stringify({extensions:{VRMC_vrm:{specVersion:'1.0'}}}).padEnd(100,' '));
  const h=Buffer.alloc(20);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(20+json.length,8);h.writeUInt32LE(json.length,12);h.write('JSON',16);
  for(const file of ['dark.vrm','white.vrm'])fs.writeFileSync(path.join(library.dir,file),Buffer.concat([h,json]));
  return {root,library};
}
function coordinator(t,overrides={}){
  const {root,library}=fixture(t),events=[],states=[],spoken=[],cached=[],changes=[],saved=[];
  const settings={data:{name:'Lumi',avatarPath:'models/dark.vrm'},save(patch){saved.push(patch);Object.assign(this.data,patch);},public(){return {...this.data};}};
  const voice={stop(){},async cachePhrase(line){cached.push(line.text);},speak(text){spoken.push(text);}};
  const changer=new OutfitChanger({library,settings,voice,send:(type,data)=>events.push({type,data}),onState:value=>states.push(value),onChanged:(model,portrait)=>changes.push({model,portrait}),...overrides});
  t.after(()=>changer.cancel());
  return {root,library,settings,voice,changer,events,states,spoken,cached,changes,saved};
}
const plan=()=>({path:'models/white.vrm',wait:{text:'Give me two seconds.',emotion:'happy'},ready:{text:'Okay, look!',emotion:'happy'}});

test('outfit names, notes and appearances remain attached to their own VRM across a restart',t=>{
  const {root,library}=fixture(t);
  library.update('models/dark.vrm',{name:'Night out',description:'A dark look',appearance:'Long black hair, black boots.'});
  library.update('models/white.vrm',{name:'Cat pajamas',description:'Cozy white clothes',appearance:'Silver hair, white cat ears and white boots.'});
  const restarted=new ModelLibrary(root),looks=restarted.list('models/white.vrm');
  const dark=looks.find(m=>m.path==='models/dark.vrm'),white=looks.find(m=>m.active);
  assert.equal(dark.name,'Night out');assert.match(dark.appearance,/black hair/);assert.equal(dark.active,false);
  assert.equal(white.name,'Cat pajamas');assert.match(white.appearance,/Silver hair/);assert.doesNotMatch(white.appearance,/black/);assert.equal(white.description,'Cozy white clothes');
  restarted.update(white.path,{name:'Sleepy cat'});
  assert.equal(restarted.list(white.path).find(m=>m.active).appearance,white.appearance);
  assert.equal(restarted.list(white.path).find(m=>m.path===dark.path).name,'Night out');
});
test('a damaged wardrobe metadata file still leaves models selectable and editable',t=>{
  const {root,library}=fixture(t);
  for(const data of ['null','[]','{"white.vrm":{"name":42,"appearance":false}}']){
    fs.writeFileSync(library.metadataFile,data);const restarted=new ModelLibrary(root);
    assert.equal(restarted.list('').length,2);
    assert.equal(restarted.list('').find(m=>m.filename==='white.vrm').name,'white');
    const result=restarted.update('models/white.vrm',{name:'Cloud',description:'<soft>\u0000 outfit'});
    assert.equal(result.name,'Cloud');assert.equal(result.description,'soft   outfit');
  }
});
test('metadata updates cannot modify a model outside the wardrobe',t=>{
  const {root,library}=fixture(t);fs.copyFileSync(path.join(library.dir,'dark.vrm'),path.join(root,'outside.vrm'));
  assert.throws(()=>library.update('outside.vrm',{appearance:'wrong model'}),/library/);
  assert.equal(fs.existsSync(library.metadataFile),false);
});
test('an outfit change caches generated lines, commits only at swap, and preserves her name',async t=>{
  const f=coordinator(t),result=await f.changer.start(plan());
  assert.ok(result.id);assert.equal(f.changer.job.phase,'leaving');assert.equal(f.settings.data.avatarPath,'models/dark.vrm');
  assert.deepEqual(f.cached,['Give me two seconds.','Okay, look!']);assert.deepEqual(f.spoken,['Give me two seconds.']);assert.deepEqual(f.states,[true]);
  f.changer.finished(result.id);assert.equal(f.changer.busy,true,'a premature finish must not release the job');
  assert.throws(()=>f.changer.swapped({id:'old',portrait:'image'}),/no longer active/);assert.equal(f.saved.length,0);
  assert.deepEqual(f.changer.swapped({id:result.id,portrait:'image'}),{ok:true});
  assert.equal(f.settings.data.avatarPath,'models/white.vrm');assert.equal(f.settings.data.name,'Lumi');assert.deepEqual(f.saved,[{avatarPath:'models/white.vrm'}]);
  assert.equal(f.changes[0].portrait,'image');assert.deepEqual(f.spoken,['Give me two seconds.','Okay, look!']);
  assert.throws(()=>f.changer.swapped({id:result.id}),/no longer active/);assert.equal(f.saved.length,1);
  f.changer.finished('old');assert.equal(f.changer.busy,true);f.changer.finished(result.id);assert.equal(f.changer.busy,false);assert.deepEqual(f.states,[true,false]);
});
test('missing, active, invalid and overlapping outfit requests never commit a model',async t=>{
  const f=coordinator(t);
  await assert.rejects(f.changer.start({...plan(),path:'models/missing.vrm'}),/not in/);
  await assert.rejects(f.changer.start({...plan(),path:'models/dark.vrm'}),/already wearing/);
  await assert.rejects(f.changer.start({...plan(),ready:{text:''}}),/generated voice/);
  assert.equal(f.changer.busy,false);await f.changer.start(plan());
  await assert.rejects(f.changer.start(plan()),/already getting/);assert.equal(f.saved.length,0);
});

test('the generated off-screen remark plays only after she has left and the reveal waits for the swap',async t=>{
  const f=coordinator(t),changing={text:'This ribbon is winning. Give me a second.',emotion:'happy'};
  const {id}=await f.changer.start({...plan(),changing});
  assert.deepEqual(f.spoken,[plan().wait.text]);assert.equal(f.changer.hidden('stale').minHiddenMs,undefined);
  const hidden=f.changer.hidden(id);assert.ok(hidden.minHiddenMs>=1800);assert.equal(f.changer.job.phase,'changing');
  assert.deepEqual(f.spoken,[plan().wait.text,changing.text]);f.changer.hidden(id);assert.equal(f.spoken.length,2);
  f.changer.swapped({id});assert.equal(f.spoken.at(-1),plan().ready.text);f.changer.finished(id);assert.equal(f.changer.busy,false);
});
test('cancelling while voice is preparing cannot start a late walk or cancel its replacement',async t=>{
  let release;
  const f=coordinator(t),cached=[];
  f.voice.cachePhrase=line=>{cached.push(line.text);return cached.length===1?new Promise(resolve=>release=resolve):Promise.resolve();};
  const first=f.changer.start(plan()),firstId=f.changer.job.id;
  f.changer.cancel('Stopped.');assert.equal(f.changer.busy,false);
  const replacement=await f.changer.start(plan());release();await first;
  assert.equal(f.changer.job.id,replacement.id);assert.equal(f.events.filter(e=>e.type==='outfit-change'&&e.data.phase==='start').length,1);
  assert.equal(cached.length,3,'the cancelled request must not prepare its reveal line');
  assert.throws(()=>f.changer.swapped({id:firstId}),/no longer active/);assert.equal(f.saved.length,0);
  f.changer.cancel('Late timeout',firstId);assert.equal(f.changer.busy,true);
});
test('speech cache failure still permits the walk and a description failure keeps the committed outfit',async t=>{
  const f=coordinator(t,{onChanged(){throw Error('Description unavailable');}});
  f.voice.cachePhrase=async()=>{throw Error('Voice unavailable');};
  const {id}=await f.changer.start(plan());assert.equal(f.changer.job.phase,'leaving');
  assert.deepEqual(f.changer.swapped({id,portrait:'image'}),{ok:true});assert.equal(f.settings.data.avatarPath,'models/white.vrm');
  assert.deepEqual(f.events.filter(e=>e.type==='status').map(e=>e.data.message),['Voice unavailable','Description unavailable']);
});
test('a settings write failure leaves the current outfit unchanged and can be cancelled',async t=>{
  const f=coordinator(t);f.settings.save=()=>{throw Error('Disk unavailable');};const {id}=await f.changer.start(plan());
  assert.throws(()=>f.changer.swapped({id}),/Disk unavailable/);assert.equal(f.settings.data.avatarPath,'models/dark.vrm');assert.equal(f.changer.job.phase,'leaving');
  f.changer.cancel();assert.equal(f.changer.busy,false);assert.equal(f.spoken.length,1);
});
test('an abandoned outfit change times out and a late renderer acknowledgement cannot commit it',async t=>{
  const f=coordinator(t);t.mock.timers.enable({apis:['setTimeout']});const {id}=await f.changer.start(plan());
  t.mock.timers.tick(60000);assert.equal(f.changer.busy,false);assert.equal(f.settings.data.avatarPath,'models/dark.vrm');
  assert.equal(f.events.filter(e=>e.type==='outfit-change'&&e.data.phase==='cancel').length,1);
  assert.throws(()=>f.changer.swapped({id}),/no longer active/);assert.deepEqual(f.states,[true,false]);
});
test('an outfit request is parsed without a desktop screenshot or desktop actions',()=>{
  const decision=parseDecision(JSON.stringify({message:'Give me two seconds.',emotion:'happy',mode:'outfit',action:{kind:'click',x:0,y:0},outfit:{path:'models/white.vrm',ready:'Okay, look!'}}),null);
  assert.equal(decision.action,null);assert.deepEqual(decision.reply.outfit,plan());
  assert.throws(()=>parseDecision(JSON.stringify({message:'Wait.',mode:'outfit',outfit:{path:'models/white.vrm',ready:''}}),null),/incomplete outfit/);
});
test('she walks fully outside either edge, waits hidden, and returns to exactly the same place',()=>{
  for(const x of [145,1780]){
    const walk=new WardrobeWalk({width:1920,floor:1032,avatarHeight:520,x});let hidden;
    for(let i=0;i<600&&!hidden;i++){const state=walk.update(1/60);if(state.event==='hidden')hidden=state;assert.equal(state.y,1032);assert.equal(state.busy,true);assert.equal(state.contact,undefined);}
    assert.ok(hidden);assert.ok(x<960?hidden.x+520*.7<=0:hidden.x-520*.7>=1920);assert.equal(hidden.phase,'idle');
    const held=walk.update(5);assert.equal(held.x,hidden.x);assert.equal(held.event,null);assert.equal(held.busy,true);
    walk.return();let done,events=0;
    for(let i=0;i<600&&!done;i++){const state=walk.update(1/60);if(state.event==='done'){done=state;events++;}}
    assert.ok(done);assert.equal(done.x,x);assert.equal(done.y,1032);assert.equal(done.busy,false);assert.equal(events,1);
    assert.equal(walk.update(1).event,null);walk.return();assert.equal(walk.phase,'done');
  }
});
test('a cancelled outfit walk turns around without teleporting or firing the hidden event',()=>{
  const walk=new WardrobeWalk({width:1920,floor:1032,x:145});walk.update(.1);const before=walk.x;walk.return();
  assert.equal(walk.x,before);const states=[];for(let i=0;i<200&&walk.phase!=='done';i++)states.push(walk.update(1/60));
  assert.equal(walk.x,145);assert.equal(states.filter(s=>s.event==='hidden').length,0);assert.equal(states.filter(s=>s.event==='done').length,1);
});
