const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ModelLibrary}=require('../../app/main/models.cjs');
const {ModelObserver}=require('../../app/main/model-observer.cjs');
function vrm(extra=''){const json=Buffer.from(JSON.stringify({extensions:{VRMC_vrm:{specVersion:'1.0'}},extras:extra})),header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(20+json.length,8);header.writeUInt32LE(json.length,12);header.write('JSON',16);return Buffer.concat([header,json]);}
function fixture(t){
  t.mock.timers.enable({apis:['setTimeout']});const root=fs.mkdtempSync(path.join(os.tmpdir(),'companion-observer-')),library=new ModelLibrary(root),events=[],removed=[],errors=[];let notify,closed=0,inventory=0;
  const list=library.list.bind(library);library.list=(...args)=>{inventory++;return list(...args);};
  const observer=new ModelObserver({library,delay:10,onModel:model=>events.push(model),onRemoved:p=>removed.push(p),onError:e=>errors.push(e.message),watch:(_dir,_options,listener)=>{notify=listener;return {on(){},close(){closed++;}};}});
  t.after(()=>{observer.close();fs.rmSync(root,{recursive:true,force:true});});
  return {root,library,observer,events,removed,errors,notify:(...a)=>notify(...a),tick:ms=>t.mock.timers.tick(ms),closed:()=>closed,inventory:()=>inventory};
}
test('the observer inventories once and debounces only the changed VRM instead of scanning on a timer',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.library.dir,'one.vrm'),vrm());f.observer.start();f.tick(10);assert.equal(f.events.length,1);assert.equal(f.inventory(),1);
  for(let i=0;i<20;i++)f.notify('change','one.vrm');f.tick(10);assert.equal(f.events.length,1);assert.equal(f.inventory(),1);
  f.notify('change','wardrobe.json');f.notify('rename','wardrobe.json.tmp');f.tick(100000);assert.equal(f.inventory(),1);assert.equal(f.events.length,1);
  fs.writeFileSync(path.join(f.library.dir,'one.vrm'),vrm('changed'));f.notify('change','one.vrm');f.tick(10);assert.equal(f.events.length,2);assert.notEqual(f.events[0].revision,f.events[1].revision);assert.equal(f.inventory(),1);
});
test('new files wait for a complete VRM copy and then queue one portrait',t=>{
  const f=fixture(t);f.observer.start();const file=path.join(f.library.dir,'new.vrm'),complete=vrm('new look');fs.writeFileSync(file,complete.subarray(0,30));f.notify('rename','new.vrm');f.tick(10);assert.equal(f.events.length,0);
  fs.writeFileSync(file,complete);f.tick(20);assert.equal(f.events.length,1);assert.equal(f.events[0].path,'models/new.vrm');assert.equal(f.errors.length,0);
});
test('a cached description is ready only for the exact file revision, while its outfit name and notes survive replacement',t=>{
  const f=fixture(t),file=path.join(f.library.dir,'cozy.vrm');fs.writeFileSync(file,vrm());const revision=f.library.revision('models/cozy.vrm');
  f.library.update('models/cozy.vrm',{name:'Cat pajamas',description:'For game night',appearance:'White outfit',appearanceSource:revision});f.observer.start();f.tick(10);
  assert.equal(f.events[0].analysisReady,true);fs.writeFileSync(file,vrm('different clothes'));f.notify('change','cozy.vrm');f.tick(10);
  assert.equal(f.events[1].analysisReady,false);assert.equal(f.events[1].name,'Cat pajamas');assert.equal(f.events[1].description,'For game night');
});
test('removals update the wardrobe and disabling the observer cancels pending file checks',t=>{
  const f=fixture(t),file=path.join(f.library.dir,'one.vrm');fs.writeFileSync(file,vrm());f.observer.start();f.tick(10);fs.unlinkSync(file);f.notify('rename','one.vrm');f.tick(10);assert.deepEqual(f.removed,['models/one.vrm']);
  fs.writeFileSync(file,vrm());f.notify('rename','one.vrm');f.observer.close();f.tick(100000);assert.equal(f.events.length,1);assert.equal(f.closed(),1);
});
