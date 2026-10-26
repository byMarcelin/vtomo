const fs=require('node:fs');
const path=require('node:path');
// One initial inventory, then OS notifications. No recurring folder scan.
class ModelObserver {
  constructor({library,onModel,onRemoved=()=>{},onError=()=>{},watch=fs.watch,delay=350}){Object.assign(this,{library,onModel,onRemoved,onError,watch,delay});this.pending=new Map();this.seen=new Map();this.closed=true;}
  start(){
    if(!this.closed)return;this.closed=false;
    this.watcher=this.watch(this.library.dir,{persistent:false},(_event,filename)=>{
      if(filename){const name=String(filename);if(path.basename(name)===name&&/\.vrm$/i.test(name))this.schedule(name);}
      else {clearTimeout(this.inventoryTimer);this.inventoryTimer=setTimeout(()=>this.inventory(),this.delay);}
    });
    this.watcher.on?.('error',error=>this.onError(error));this.inventory();
  }
  inventory(){
    if(this.closed)return;
    let names;try{names=new Set(this.library.list('').map(m=>m.filename));}catch(error){this.onError(error);return;}
    for(const name of names)this.schedule(name);
    for(const name of this.seen.keys())if(!names.has(name)){this.seen.delete(name);this.onRemoved('models/'+name);}
  }
  schedule(name,attempt=0){
    if(this.closed)return;const previous=this.pending.get(name);clearTimeout(previous);
    this.pending.set(name,setTimeout(()=>{this.pending.delete(name);this.inspect(name,attempt);},attempt?Math.min(2000,this.delay*(attempt+1)):this.delay));
  }
  inspect(name,attempt){
    if(this.closed)return;const relative='models/'+name;
    try{
      if(!fs.existsSync(path.join(this.library.dir,name))){this.seen.delete(name);this.onRemoved(relative);return;}
      const file=this.library.resolve(relative);this.library.validate(file);
      const model=this.library.get(relative);if(!model)return;
      if(this.seen.get(name)===model.revision)return;
      this.seen.set(name,model.revision);this.onModel(model);
    }catch(error){if(attempt<10)this.schedule(name,attempt+1);else this.onError(new Error(name+': '+error.message));}
  }
  close(){this.closed=true;this.watcher?.close();this.watcher=null;clearTimeout(this.inventoryTimer);for(const timer of this.pending.values())clearTimeout(timer);this.pending.clear();this.seen.clear();}
}
module.exports={ModelObserver};
