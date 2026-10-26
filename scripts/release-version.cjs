const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const tag=process.env.RELEASE_TAG||process.argv[2]||'',version=tag.replace(/^v/,'');
if(!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/.test(version))throw new Error('Use a release tag such as v1.2.3 or v1.2.3-beta.1.');
const root=path.resolve(__dirname,'..');
// The workflow checkout is temporary. The tag determines the shipped version.
for(const file of ['package.json','package-lock.json']){
  const target=path.join(root,file),data=JSON.parse(fs.readFileSync(target,'utf8'));data.version=version;if(data.packages?.[''])data.packages[''].version=version;
  fs.writeFileSync(target,JSON.stringify(data,null,2)+'\n');
}
console.log('Building Vtomo '+version);
