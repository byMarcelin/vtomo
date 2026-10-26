const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'vtomo-publish-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'scripts'));fs.copyFileSync(path.resolve(__dirname,'../../scripts/audit-publish.cjs'),path.join(root,'scripts/audit-publish.cjs'));fs.writeFileSync(path.join(root,'.gitignore'),'.local/\n.env\n');
  const git=(...args)=>cp.execFileSync('git',args,{cwd:root,stdio:'pipe'});git('init','-q');git('add','.');
  return {root,git,audit:()=>{const result=cp.spawnSync(process.execPath,['scripts/audit-publish.cjs'],{cwd:root,encoding:'utf8'});return {status:result.status,report:JSON.parse(fs.readFileSync(path.join(root,'.local/publish-audit.json'),'utf8'))};}};
}
test('publish guard rejects an oversized staged blob even when the working file was made small',t=>{
  const f=fixture(t),file=path.join(f.root,'large.dat');fs.writeFileSync(file,Buffer.alloc(6*1024**2));f.git('add','large.dat');fs.writeFileSync(file,'small now');
  const result=f.audit();assert.equal(result.status,1);assert.ok(result.report.findings.some(item=>item.includes('Staged file exceeds')));
});
test('publish guard checks staged credentials and force-added private files',t=>{
  const f=fixture(t),file=path.join(f.root,'config.cjs');fs.writeFileSync(file,'const key="'+'sk'+'-'+'x'.repeat(32)+'";');f.git('add','config.cjs');fs.writeFileSync(file,'const key="";');
  let result=f.audit();assert.equal(result.status,1);assert.ok(result.report.findings.some(item=>item.includes('credential in staged file')));
  fs.writeFileSync(path.join(f.root,'.env'),'PRIVATE=placeholder');f.git('add','config.cjs');f.git('add','-f','.env');result=f.audit();assert.equal(result.status,1);assert.ok(result.report.findings.some(item=>item.includes('Private/generated file')));
});
