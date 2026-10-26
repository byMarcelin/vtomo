const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),MAX_FILE=5*1024**2,MAX_TOTAL=50*1024**2;
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024**2});
const secret=/\b(?:sk-[A-Za-z0-9_-]{24,}|hf_[A-Za-z0-9]{24,}|gh[pousr]_[A-Za-z0-9]{30,})\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
const textFile=name=>!/\.(?:vrma|png|jpe?g|webp|gif|ico)$/i.test(name);
const staged=new Map(git('ls-files','--stage','-z').split('\0').filter(Boolean).map(line=>{const tab=line.indexOf('\t'),[mode,hash,stage]=line.slice(0,tab).split(' ');return [line.slice(tab+1),{mode,hash,stage}];}));
const hashes=[...new Set([...staged.values()].map(item=>item.hash))],sizes=new Map();
if(hashes.length){const result=cp.execFileSync('git',['cat-file','--batch-check=%(objectname) %(objectsize)'],{cwd:root,input:hashes.join('\n')+'\n',encoding:'utf8'});for(const line of result.trim().split('\n')){const [hash,size]=line.split(' ');sizes.set(hash,Number(size));}}
const names=[...new Set(git('ls-files','--cached','--others','--exclude-standard','-z').split('\0').filter(Boolean))];
const findings=[],files=[];let total=0,stagedTotal=0;
for(const name of names){
  const file=path.resolve(root,name);if(!file.startsWith(root+path.sep)){findings.push('Path escapes project: '+name);continue;}
  if(!fs.existsSync(file)){findings.push('Missing indexed file: '+name);continue;}
  const stat=fs.lstatSync(file);if(!stat.isFile()){findings.push('Non-regular file: '+name);continue;}
  total+=stat.size;files.push({path:name,bytes:stat.size});
  if(stat.size>MAX_FILE)findings.push('File exceeds 5 MiB: '+name);
  const entry=staged.get(name);if(entry){const size=sizes.get(entry.hash)||0;stagedTotal+=size;if(size>MAX_FILE)findings.push('Staged file exceeds 5 MiB: '+name);if(entry.stage!=='0'||entry.mode==='160000'||entry.mode==='120000')findings.push('Unresolved or non-source Git entry: '+name);}
  if(/(?:^|\/)(?:\.local|\.cache|\.checkpoints|node_modules|benchmark|example|\.venv)(?:\/|$)|\.(?:vrm|vroid|wav|mp3|onnx|safetensors|pt|pth|bin|zip|rar|7z|pem|key)$/i.test(name)||/(?:^|\/)\.env(?:\.|$)/.test(name)&&name!=='.env.example')findings.push('Private/generated file selected: '+name);
  if(name.startsWith('assets/motions/')&&/\/(?:mate|mmd)-.*\.vrma$/.test(name))findings.push('Optional third-party asset selected: '+name);
  if(stat.size<1024**2&&textFile(name)){
    const text=fs.readFileSync(file,'utf8');
    if(secret.test(text))findings.push('Possible credential in: '+name);
  }
}
if(total>MAX_TOTAL)findings.push('Publishable tree exceeds 50 MiB.');
if(stagedTotal>MAX_TOTAL)findings.push('Staged tree exceeds 50 MiB.');
const indexedText=[...staged].filter(([name,entry])=>textFile(name)&&(sizes.get(entry.hash)||0)<1024**2);
if(indexedText.length){
  const objects=cp.execFileSync('git',['cat-file','--batch'],{cwd:root,input:indexedText.map(([,entry])=>entry.hash).join('\n')+'\n',maxBuffer:64*1024**2});let offset=0;
  for(const [name] of indexedText){const end=objects.indexOf(10,offset),size=Number(objects.toString('utf8',offset,end).split(' ')[2]);offset=end+1;if(secret.test(objects.toString('utf8',offset,offset+size)))findings.push('Possible credential in staged file: '+name);offset+=size+1;}
}
files.sort((a,b)=>b.bytes-a.bytes);
const report={ok:!findings.length,files:files.length,totalBytes:total,stagedBytes:stagedTotal,maxFileBytes:MAX_FILE,maxTotalBytes:MAX_TOTAL,largest:files.slice(0,15),findings};
fs.mkdirSync(path.join(root,'.local'),{recursive:true});fs.writeFileSync(path.join(root,'.local/publish-audit.json'),JSON.stringify(report,null,2));
console.log(`${report.ok?'PASS':'FAIL'}: ${files.length} publishable files, ${(total/1024**2).toFixed(2)} MiB; largest ${(files[0]?.bytes/1024**2||0).toFixed(2)} MiB.`);
for(const finding of findings)console.error(finding);
if(findings.length){process.exitCode=1;}else if(process.argv.includes('--export')){
  const destination=path.join(root,'.local/vtomo-source');if(fs.existsSync(destination))throw new Error('Source export already exists; preserve or remove it before exporting again.');
  for(const {path:name} of files){const target=path.join(destination,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,name),target,fs.constants.COPYFILE_EXCL);}
  console.log('Clean source copy: '+destination);
}
