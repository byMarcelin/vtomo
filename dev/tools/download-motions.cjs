const fs=require('node:fs');const path=require('node:path');const crypto=require('node:crypto');
const catalog=require('../../app/shared/motion-catalog.json');
const root=path.resolve(__dirname,'..','..','assets','motions');fs.mkdirSync(root,{recursive:true});
const base={overte:'https://raw.githubusercontent.com/Undi95/Hanami/main/vrma/',tk256:'https://raw.githubusercontent.com/tk256ailab/vrm-viewer/main/VRMA/',mate:'https://raw.githubusercontent.com/yw0nam/YUI/main/public/motions/'};
const queue=[...catalog];const records=[];let done=0;
async function worker(){while(queue.length){const item=queue.shift(),name=(item.source==='tk256'?'':item.source+'-')+item.file+'.vrma',target=path.join(root,name),url=item.source==='quaternius'?'https://quaternius.com/packs/universalanimationlibrary.html':base[item.source]+item.file+'.vrma';let data;
  if(fs.existsSync(target))data=fs.readFileSync(target);
  else {if(item.source==='quaternius')throw new Error('Run scripts/import-quaternius.mjs with the cached Quaternius Standard packs to restore '+name);const response=await fetch(url,{signal:AbortSignal.timeout(60000)});if(!response.ok)throw new Error(`${name}: HTTP ${response.status}`);data=Buffer.from(await response.arrayBuffer());if(data.toString('ascii',0,4)!=='glTF')throw new Error('Not a GLB animation: '+name);fs.writeFileSync(target,data);}
  if(data.toString('ascii',0,4)!=='glTF')throw new Error('Invalid animation: '+name);
  records.push({id:item.id,file:name,url,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});
  console.log(`${++done}/${catalog.length} · ${item.label} · ${(data.length/1024).toFixed(0)} KB`);
}}
Promise.all(Array.from({length:5},worker)).then(()=>{fs.writeFileSync(path.join(root,'downloads.json'),JSON.stringify(records,null,2));console.log(`${catalog.filter(x=>!x.internal).length} individual motions ready.`);}).catch(error=>{console.error(error.message);process.exitCode=1;});
