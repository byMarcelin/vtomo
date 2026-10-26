const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),MAX_FILE=5*1024**2,MAX_TOTAL=50*1024**2;
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024**2});
const names=[...new Set(git('ls-files','--cached','--others','--exclude-standard','-z').split('\0').filter(Boolean))];
const findings=[],files=[];let total=0;
for(const name of names){
  const file=path.resolve(root,name);if(!file.startsWith(root+path.sep)){findings.push('Path escapes project: '+name);continue;}
  if(!fs.existsSync(file)){findings.push('Missing indexed file: '+name);continue;}
  const stat=fs.lstatSync(file);if(!stat.isFile()){findings.push('Non-regular file: '+name);continue;}
  total+=stat.size;files.push({path:name,bytes:stat.size});
  if(stat.size>MAX_FILE)findings.push('File exceeds 5 MiB: '+name);
  if(/(?:^|\/)(?:\.local|\.cache|\.checkpoints|node_modules|benchmark|example|\.venv)(?:\/|$)|\.(?:vrm|vroid|wav|mp3|onnx|safetensors|pt|pth|bin|zip|rar|7z|pem|key)$/i.test(name)||/(?:^|\/)\.env(?:\.|$)/.test(name)&&name!=='.env.example')findings.push('Private/generated file selected: '+name);
  if(name.startsWith('assets/motions/')&&/\/(?:mate|mmd)-.*\.vrma$/.test(name))findings.push('Optional third-party asset selected: '+name);
  if(stat.size<1024**2&&/\.(?:cjs|mjs|js|py|json|md|txt|cmd|bat|yml|yaml|toml|ini|env)$/.test(name)){
    const text=fs.readFileSync(file,'utf8');
    if(/\b(?:sk-[A-Za-z0-9_-]{24,}|hf_[A-Za-z0-9]{24,}|gh[pousr]_[A-Za-z0-9]{30,})\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text))findings.push('Possible credential in: '+name);
  }
}
if(total>MAX_TOTAL)findings.push('Publishable tree exceeds 50 MiB.');
files.sort((a,b)=>b.bytes-a.bytes);
const report={ok:!findings.length,files:files.length,totalBytes:total,maxFileBytes:MAX_FILE,maxTotalBytes:MAX_TOTAL,largest:files.slice(0,15),findings};
fs.mkdirSync(path.join(root,'.local'),{recursive:true});fs.writeFileSync(path.join(root,'.local/publish-audit.json'),JSON.stringify(report,null,2));
console.log(`${report.ok?'PASS':'FAIL'}: ${files.length} publishable files, ${(total/1024**2).toFixed(2)} MiB; largest ${(files[0]?.bytes/1024**2||0).toFixed(2)} MiB.`);
for(const finding of findings)console.error(finding);
if(findings.length){process.exitCode=1;}else if(process.argv.includes('--export')){
  const destination=path.join(root,'.local/vtomo-source');if(fs.existsSync(destination))throw new Error('Source export already exists; preserve or remove it before exporting again.');
  for(const {path:name} of files){const target=path.join(destination,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,name),target,fs.constants.COPYFILE_EXCL);}
  console.log('Clean source copy: '+destination);
}
