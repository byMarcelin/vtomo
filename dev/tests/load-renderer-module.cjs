const path=require('node:path');
const Module=require('node:module');
const {buildSync}=require('esbuild');
module.exports=function loadRendererModule(file){
  const filename=path.resolve(__dirname,'..','..','app','renderer',file);
  const {outputFiles}=buildSync({entryPoints:[filename],bundle:true,format:'cjs',platform:'node',write:false,external:['three','three/*','@pixiv/*']});
  const loaded=new Module(filename,module);loaded.filename=filename;loaded.paths=Module._nodeModulePaths(path.dirname(filename));loaded._compile(outputFiles[0].text,filename);
  return loaded.exports;
};
