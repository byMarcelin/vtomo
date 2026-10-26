const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),asar=require('@electron/asar');
const crypto=require('node:crypto'),voiceManifest=require('../app/voice/bundle-manifest.json');
const root=path.resolve(__dirname,'..'),resources=path.join(root,'release/win-unpacked/resources'),archive=path.join(resources,'app.asar');
const files=asar.listPackage(archive).map(name=>name.split(path.sep).join('/'));
assert.ok(files.includes('/app/main/index.cjs'),'Packaged entry point is missing.');
const privateFiles=files.filter(name=>/(?:^|\/)(?:\.local|\.cache|\.git|models|dev|\.github)(?:\/|$)|\.(?:vrm|vroid|wav|mp3|onnx|pt|pth|safetensors|pem|key)$|credentials|\/assets\/motions\/(?:mate|mmd)-.*\.vrma$/i.test(name));
assert.deepEqual(privateFiles,[],'Private/development/optional model content entered the application.');
for(const file of ['native/Marcy.Native.exe','app/voice/pocket_worker.py','app/voice/setup_pocket.py'])assert.ok(fs.existsSync(path.join(resources,file)),file+' is missing.');
function sha256(file){const fd=fs.openSync(file,'r'),buffer=Buffer.alloc(1024*1024),hash=crypto.createHash('sha256');try{let bytes;while((bytes=fs.readSync(fd,buffer,0,buffer.length,null)))hash.update(buffer.subarray(0,bytes));return hash.digest('hex');}finally{fs.closeSync(fd);}}
for(const entry of [...voiceManifest.files,{name:'pocket-tts.exe',sha256:voiceManifest.engine.executableSha256}])assert.equal(sha256(path.join(resources,'voice',entry.name)),entry.sha256,'Bundled voice checksum mismatch: '+entry.name);
for(const file of ['NOTICES.md','LICENSE-CC-BY-4.0.txt','LICENSE-pocket-tts','manifest.json'])assert.ok(fs.existsSync(path.join(resources,'voice',file)),'Voice notice missing: '+file);
const packaged=JSON.parse(asar.extractFile(archive,'package.json').toString()),source=require('../package.json');assert.equal(packaged.version,source.version);
console.log(`PASS: packaged Vtomo ${packaged.version}; self-contained Windows helper and verified offline Pocket voice present; no private avatars, state, or recordings.`);
