const fs=require('node:fs');
const path=require('node:path');
class ModelLibrary {
  constructor(root){this.root=path.resolve(root);this.dir=path.join(this.root,'models');fs.mkdirSync(this.dir,{recursive:true});this.metadataFile=path.join(this.dir,'wardrobe.json');try{this.metadata=JSON.parse(fs.readFileSync(this.metadataFile,'utf8'));}catch{this.metadata={};}if(!this.metadata||typeof this.metadata!=='object'||Array.isArray(this.metadata))this.metadata={};}
  resolve(relative){
    if(typeof relative!=='string'||!relative.toLowerCase().endsWith('.vrm'))throw new Error('Choose a VRM from your model library.');
    const file=path.resolve(this.root,relative),realDir=fs.realpathSync(this.dir);
    if(path.dirname(file)!==this.dir||!fs.existsSync(file)||path.dirname(fs.realpathSync(file))!==realDir||!fs.statSync(file).isFile())throw new Error('Choose a VRM from your model library.');
    return file;
  }
  validate(file){
    const fd=fs.openSync(file,'r');try{const h=Buffer.alloc(20);if(fs.readSync(fd,h,0,20,0)!==20||h.toString('ascii',0,4)!=='glTF'||h.readUInt32LE(4)!==2||h.readUInt32LE(8)!==fs.statSync(file).size||h.toString('ascii',16,20)!=='JSON')throw new Error('This is not a valid VRM file.');
      const length=h.readUInt32LE(12);if(length>16*1024*1024)throw new Error('VRM metadata is too large.');const bytes=Buffer.alloc(length);if(fs.readSync(fd,bytes,0,length,20)!==length)throw new Error('Incomplete VRM file.');const data=JSON.parse(bytes.toString('utf8'));if(!data.extensions?.VRM&&!data.extensions?.VRMC_vrm)throw new Error('This model has no VRM character data.');
    }finally{fs.closeSync(fd);}
  }
  revision(relative){const stat=fs.statSync(this.resolve(relative));return `${stat.size}:${stat.mtimeMs}`;}
  get(relative,active=''){const file=this.resolve(relative),filename=path.basename(file),meta=this.metadata[filename]||{},stat=fs.statSync(file),revision=`${stat.size}:${stat.mtimeMs}`;return {name:typeof meta.name==='string'&&meta.name||path.parse(filename).name,description:typeof meta.description==='string'?meta.description:'',appearance:typeof meta.appearance==='string'?meta.appearance:'',filename,path:'models/'+filename,revision,analysisReady:!!meta.appearance&&meta.appearanceSource===revision,active:path.resolve(this.root,active||'')===file,size:stat.size};}
  list(active){return fs.readdirSync(this.dir).filter(f=>f.toLowerCase().endsWith('.vrm')).flatMap(filename=>{try{const relative='models/'+filename,file=this.resolve(relative),meta=this.metadata[filename]||{},stat=fs.statSync(file),revision=`${stat.size}:${stat.mtimeMs}`;return [{name:typeof meta.name==='string'&&meta.name||path.parse(filename).name,description:typeof meta.description==='string'?meta.description:'',appearance:typeof meta.appearance==='string'?meta.appearance:'',filename,path:relative,revision,analysisReady:!!meta.appearance&&meta.appearanceSource===revision,active:path.resolve(this.root,active||'')===file,size:stat.size}];}catch{return [];}});}
  update(relative,patch){this.resolve(relative);const filename=path.basename(relative),previous=this.metadata[filename],next=previous&&typeof previous==='object'&&!Array.isArray(previous)?{...previous}:{};for(const [key,max] of [['name',80],['description',800],['appearance',1800],['appearanceSource',100]])if(typeof patch?.[key]==='string')next[key]=patch[key].replace(/[\x00-\x1f<>]/g,' ').trim().slice(0,max);const metadata={...this.metadata,[filename]:next},temporary=this.metadataFile+'.tmp';fs.writeFileSync(temporary,JSON.stringify(metadata,null,2));fs.renameSync(temporary,this.metadataFile);this.metadata=metadata;return this.list(relative).find(m=>m.active);}
  import(files){return files.map(source=>{this.validate(source);const original=path.basename(source).replace(/[^\p{L}\p{N} ._-]/gu,'_'),parsed=path.parse(original);let dest=path.join(this.dir,original),i=1;while(fs.existsSync(dest)&&path.resolve(source)!==dest)dest=path.join(this.dir,`${parsed.name}_${i++}${parsed.ext}`);if(path.resolve(source)!==dest)fs.copyFileSync(source,dest,fs.constants.COPYFILE_EXCL);return 'models/'+path.basename(dest);});}
}
module.exports={ModelLibrary};
