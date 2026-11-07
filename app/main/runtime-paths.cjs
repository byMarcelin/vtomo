const path=require('node:path');
const path = require('node:path');
const fs = require('node:fs');

function syncDevData(sourceRoot, dataDir) {
  if (!sourceRoot || !dataDir || path.resolve(sourceRoot) === path.resolve(dataDir)) return;
  const sourceLocal = path.join(sourceRoot, '.local');
  const targetLocal = path.join(dataDir, '.local');
  if (fs.existsSync(sourceLocal)) {
    fs.mkdirSync(targetLocal, { recursive: true });
    try {
      const files = fs.readdirSync(sourceLocal);
      for (const file of files) {
        const srcFile = path.join(sourceLocal, file);
        const tgtFile = path.join(targetLocal, file);
        if (fs.statSync(srcFile).isFile()) {
          if (!fs.existsSync(tgtFile)) {
            fs.copyFileSync(srcFile, tgtFile);
          }
        }
      }
    } catch {}
  }
  const sourceModels = path.join(sourceRoot, 'models');
  const targetModels = path.join(dataDir, 'models');
  if (fs.existsSync(sourceModels)) {
    fs.mkdirSync(targetModels, { recursive: true });
    try {
      const files = fs.readdirSync(sourceModels);
      for (const file of files) {
        const srcFile = path.join(sourceModels, file);
        const tgtFile = path.join(targetModels, file);
        if (fs.statSync(srcFile).isFile() && !fs.existsSync(tgtFile)) {
          fs.copyFileSync(srcFile, tgtFile);
        }
      }
    } catch {}
  }
}

function runtimePaths({packaged,sourceRoot,resourcesPath,appData,testData}){
  const data=packaged?(testData||path.join(appData,'Vtomo')):sourceRoot;
  return {data,local:path.join(data,'.local'),workerRoot:packaged?resourcesPath:sourceRoot,native:packaged?path.join(resourcesPath,'native','Marcy.Native.exe'):path.join(sourceRoot,'native','bin','Marcy.Native.exe')};
  // Unify release and local/dev data folder to path.join(appData, 'Vtomo')
  // so no memories, chats, emotions or custom voices are ever lost!
  const data = testData || (appData ? path.join(appData, 'Vtomo') : sourceRoot);
  try {
    syncDevData(sourceRoot, data);
  } catch {}
  return {
    data,
    local: path.join(data, '.local'),
    workerRoot: packaged ? resourcesPath : sourceRoot,
    native: packaged ? path.join(resourcesPath, 'native', 'Marcy.Native.exe') : path.join(sourceRoot, 'native', 'bin', 'Marcy.Native.exe')
  };
}
module.exports={runtimePaths};

module.exports = { runtimePaths, syncDevData };
