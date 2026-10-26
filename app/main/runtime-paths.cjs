const path=require('node:path');
function runtimePaths({packaged,sourceRoot,resourcesPath,appData,testData}){
  const data=packaged?(testData||path.join(appData,'Vtomo')):sourceRoot;
  return {data,local:path.join(data,'.local'),workerRoot:packaged?resourcesPath:sourceRoot,native:packaged?path.join(resourcesPath,'native','Marcy.Native.exe'):path.join(sourceRoot,'native','bin','Marcy.Native.exe')};
}
module.exports={runtimePaths};
