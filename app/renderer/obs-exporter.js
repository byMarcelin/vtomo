// Export the avatar canvas only. No desktop pixels, chat, keys, or user interface.
export class ObsExporter {
  constructor(send){this.send=send;this.active=false;this.busy=false;this.next=0;this.fps=24;}
  demand({active,fps=24}){this.active=!!active;this.fps=Math.max(1,Math.min(30,fps));this.next=0;}
  capture(source,now,width,height){
    if(!this.active||this.busy||now<this.next)return;this.next=now+1000/this.fps;this.busy=true;
    this.canvas??=document.createElement('canvas');if(this.canvas.width!==width||this.canvas.height!==height){this.canvas.width=width;this.canvas.height=height;}
    const context=this.canvas.getContext('2d');context.clearRect(0,0,width,height);context.drawImage(source,0,0,width,height);
    this.canvas.toBlob(async blob=>{try{if(blob&&this.active)this.send(await blob.arrayBuffer());}finally{this.busy=false;}},'image/png');
  }
}
