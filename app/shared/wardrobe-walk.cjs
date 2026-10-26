class WardrobeWalk {
  constructor({width,floor,avatarHeight=520,x=145}){
    if(!Number.isFinite(width)||width<=0||!Number.isFinite(floor)||!Number.isFinite(avatarHeight)||avatarHeight<=0||!Number.isFinite(x))throw new Error('The outfit walk needs valid screen bounds.');
    const inset=Math.min(40,width/2);this.width=width;this.floor=floor;this.home=Math.max(inset,Math.min(width-inset,x));this.x=this.home;this.side=this.home<width/2?-1:1;this.outside=this.side<0?-avatarHeight*.7:width+avatarHeight*.7;this.phase='leaving';this.speed=310;this.hiddenSent=false;this.doneSent=false;
  }
  return(){if(this.phase!=='done')this.phase='returning';}
  update(dt){
    let event=null;
    if(this.phase==='leaving'||this.phase==='returning'){
      const target=this.phase==='leaving'?this.outside:this.home,delta=target-this.x,step=this.speed*(Number.isFinite(dt)?Math.min(Math.max(dt,0),.1):0);
      this.x+=Math.sign(delta)*Math.min(Math.abs(delta),step);
      if(Math.abs(this.x-target)<.01){this.x=target;if(this.phase==='leaving'){this.phase='hidden';if(!this.hiddenSent){this.hiddenSent=true;event='hidden';}}else{this.phase='done';if(!this.doneSent){this.doneSent=true;event='done';}}}
    }
    return {x:this.x,y:this.floor,phase:this.phase==='leaving'||this.phase==='returning'?'stroll':'idle',motion:this.phase==='leaving'||this.phase==='returning'?'taskWalk':'idle',busy:this.phase!=='done',direction:this.phase==='returning'?-this.side:this.side,kind:'outfit',event};
  }
}
module.exports={WardrobeWalk};
