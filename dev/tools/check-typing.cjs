const {spawn}=require('node:child_process'),readline=require('node:readline'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),exe=path.join(root,'native/bin-check/Marcy.Native.exe');
const helper=spawn(process.env.VTOMO_TYPING_HELPER||exe,[],{cwd:root,windowsHide:true}),probe=spawn(exe,['--typing-probe'],{cwd:root,windowsHide:false,env:{...process.env,VTOMO_TEST_HELPER_PID:String(helper.pid)}});
const pending=new Map();let ready,state;
function listen(proc,cb){readline.createInterface({input:proc.stdout}).on('line',line=>{try{cb(JSON.parse(line));}catch{}});proc.stderr.on('data',d=>process.stderr.write(d));}
listen(helper,event=>{if(event.type==='desktop-input')pending.get(event.id)?.(event);});
listen(probe,event=>{if(event.type==='probe-ready')ready=event;if(event.type==='probe-state')state=event;});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check){for(let i=0;i<150;i++){if(check())return;await wait(100);}throw new Error('Typing probe timed out');}
async function request(command){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Native input timed out')),7000);pending.set(command.id,result=>{clearTimeout(timer);pending.delete(command.id);resolve(result);});helper.stdin.write(JSON.stringify(command)+'\n');});}
(async()=>{try{
  await until(()=>ready);
  await wait(500);
  const focusId=crypto.randomUUID();
  const focus=await request({command:'prepare',id:focusId,x:ready.otherX,y:ready.otherY,move:true,onlyPid:probe.pid,excludePids:[],ignoreWindows:[]});assert.equal(focus.ok,true,JSON.stringify({ready,focus,hit:await request({command:'probe-window',id:crypto.randomUUID(),x:ready.otherX,y:ready.otherY})}));
  assert.equal((await request({command:'click',id:focusId})).ok,true);await wait(200);
  for(const text of ['https://music.youtube.com','A long message https://music.youtube.com/path?q=hello&x=2 '.repeat(80).slice(0,4000),'العربية 😀 and more text. '.repeat(40)]){
    ready=null;probe.stdin.write('reset\n');await until(()=>ready);
    const id=crypto.randomUUID();const proof=await request({command:'prepare',id,x:ready.x,y:ready.y,window:ready.window,concurrent:true,onlyPid:probe.pid,excludePids:[],ignoreWindows:[]});assert.equal(proof.ok,true,JSON.stringify({ready,proof}));
    const result=await request({command:'type-at',id,text,replace:true});assert.equal(result.ok,true,result.message);
    // Wait for the deliberately slow target to consume all queued characters.
    await wait(text.length*2+500);state=null;probe.stdin.write('read\n');await until(()=>state);
    assert.ok(state.text===text,`Only ${state.text.length}/${text.length} characters reached the target`);
    assert.equal(state.other,'','Typing leaked into the previously focused app');
    console.log(`PASS: all ${text.length} UTF-16 units reached the target; no text leaked`);
  }
}catch(error){console.error(error.message);process.exitCode=1;}finally{helper.kill();probe.kill();}})();
