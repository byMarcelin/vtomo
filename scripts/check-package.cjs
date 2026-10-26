const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),asar=require('@electron/asar');
const root=path.resolve(__dirname,'..'),resources=path.join(root,'release/win-unpacked/resources'),archive=path.join(resources,'app.asar');
const files=asar.listPackage(archive).map(name=>name.split(path.sep).join('/'));
assert.ok(files.includes('/app/main/index.cjs'),'Packaged entry point is missing.');
const privateFiles=files.filter(name=>/(?:^|\/)(?:\.local|\.cache|\.git|models|dev|\.github)(?:\/|$)|\.(?:vrm|vroid|wav|mp3|onnx|pt|pth|safetensors|pem|key)$|credentials|\/assets\/motions\/(?:mate|mmd)-.*\.vrma$/i.test(name));
assert.deepEqual(privateFiles,[],'Private/development/optional model content entered the application.');
for(const file of ['native/Marcy.Native.exe','app/voice/pocket_worker.py','app/voice/setup_pocket.py'])assert.ok(fs.existsSync(path.join(resources,file)),file+' is missing.');
const packaged=JSON.parse(asar.extractFile(archive,'package.json').toString()),source=require('../package.json');assert.equal(packaged.version,source.version);
console.log(`PASS: packaged Vtomo ${packaged.version}; native runtime and voice workers present; no private models, state, or recordings.`);
