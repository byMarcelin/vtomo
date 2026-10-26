const {spawn}=require('node:child_process'),readline=require('node:readline'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),exe=path.join(root,'native/bin-check/Marcy.Native.exe'),pending=new Map(),events=[];
let ready,state;
function listen(proc,callback){readline.createInterface({input:proc.stdout}).on('line',line=>{try{callback(JSON.parse(line));}catch{}});}
const helper=spawn(exe,[],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']}),probe=spawn(exe,['--shared-input-probe'],{cwd:root,windowsHide:false,stdio:['ignore','pipe','pipe']});
listen(helper,event=>{if(event.type==='desktop-input')pending.get(event.id)?.(event);});
listen(probe,event=>{if(event.type==='probe-ready')ready=event;if(event.type==='probe-state')state=event;});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function request(command){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(command.id);reject(new Error('Native check timed out.'));},7000);pending.set(command.id,result=>{clearTimeout(timer);pending.delete(command.id);resolve(result);});helper.stdin.write(JSON.stringify(command)+'\n');});}
(async()=>{try{
  for(let i=0;i<60&&!ready;i++)await wait(100);if(!ready)throw new Error('The native practice controls did not open.');
  for(const [command,point,extra] of [['click',ready.button,{}],['type-at',ready.input,{text:'8EC5FF',replace:true}],['scroll',ready.list,{amount:-480}]]){
    const id=crypto.randomUUID(),proof=await request({command:'prepare',id,...point,concurrent:true,window:ready.window,onlyPid:probe.pid,excludePids:[],ignoreWindows:[]});
    const result=proof.ok?await request({command,id,...extra}):proof;events.push({command,result});await wait(400);
  }
  const result={ok:events.every(e=>e.result.ok)&&state?.clicks===1&&state?.text==='8EC5FF'&&state?.top>0,events,state};fs.writeFileSync(path.join(root,'.local/shared-input-check.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exitCode=result.ok?0:1;
}catch(error){console.error(error.message);process.exitCode=1;}finally{helper.kill();probe.kill();}})();
