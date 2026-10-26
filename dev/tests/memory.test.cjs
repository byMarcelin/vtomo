const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {MemoryManager}=require('../../app/main/memory.cjs');
const {Brain}=require('../../app/main/brain.cjs');

test('MemoryManager adds, deduplicates, formats, and removes memories',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'marcy-memory-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const manager=new MemoryManager(dir);
  assert.equal(manager.list().length,0);
  assert.equal(manager.formatForPrompt(),'');

  const item1=manager.add('Loves cold brew with oat milk');
  assert.ok(item1?.id);
  assert.equal(manager.list().length,1);
  assert.equal(manager.list()[0].text,'Loves cold brew with oat milk');

  // Duplicate should not create a new item
  const dup=manager.add('loves cold brew with oat milk');
  assert.equal(dup.id,item1.id);
  assert.equal(manager.list().length,1);

  manager.add('Building an awesome desktop companion');
  assert.equal(manager.list().length,2);
  const promptText=manager.formatForPrompt();
  assert.ok(promptText.includes('cold brew'));
  assert.ok(promptText.includes('desktop companion'));

  // Test removing by query
  assert.equal(manager.forget('cold brew'),true);
  assert.equal(manager.list().length,1);
  assert.equal(manager.list()[0].text,'Building an awesome desktop companion');

  // Persistence across instances
  const manager2=new MemoryManager(dir);
  assert.equal(manager2.list().length,1);
  assert.equal(manager2.list()[0].text,'Building an awesome desktop companion');
});

test('Brain handles save_memory and forget_memory tool calls',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'marcy-brain-mem-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const memory=new MemoryManager(dir);
  let updatedEvent=null;
  const send=(type,data)=>{if(type==='memories:updated')updatedEvent=data;};

  let callCount=0;
  const brain=new Brain({key:()=>'test-key',data:{model:'deepseek-flash'}},send,{
    memory,
    fetcher:async()=>{
      callCount++;
      if(callCount===1){
        return new Response(JSON.stringify({
          choices:[{
            message:{
              content:'',
              tool_calls:[{
                id:'call_1',
                type:'function',
                function:{
                  name:'save_memory',
                  arguments:JSON.stringify({memory:'His favorite anime is Steins;Gate'})
                }
              }]
            }
          }]
        }));
      }
      if(callCount===2){
        return new Response(JSON.stringify({
          choices:[{
            message:{content:'<soft> Steins;Gate is so good, I’ll remember that ♡'}
          }]
        }));
      }
      if(callCount===3){
        return new Response(JSON.stringify({
          choices:[{
            message:{
              content:'',
              tool_calls:[{
                id:'call_2',
                type:'function',
                function:{
                  name:'forget_memory',
                  arguments:JSON.stringify({query:'Steins;Gate'})
                }
              }]
            }
          }]
        }));
      }
      return new Response(JSON.stringify({
        choices:[{
          message:{content:'<okay> Forgot that anime.'}
        }]
      }));
    }
  });

  const reply=await brain.ask({text:'My favorite anime is Steins;Gate'});
  assert.ok(reply.text.includes('Steins;Gate'));
  assert.equal(memory.list().length,1);
  assert.equal(memory.list()[0].text,'His favorite anime is Steins;Gate');
  assert.ok(updatedEvent);
  assert.equal(updatedEvent[0].text,'His favorite anime is Steins;Gate');

  // Now test forget_memory
  const reply2=await brain.ask({text:'Actually forget about Steins;Gate'});
  assert.ok(reply2.text.includes('Forgot'));
  assert.equal(memory.list().length,0);
});
