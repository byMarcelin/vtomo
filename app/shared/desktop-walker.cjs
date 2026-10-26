// Screen pixels: the taskbar is ground, screen edges are walls, grips are magical.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
class DesktopWalker {
  constructor({width,height,floor,avatarHeight=500,reachHeight=avatarHeight*1.04,x=130,shoulderHeight,shoulderOffset,armMin,armMax}){
    this.configure({width,height,floor,avatarHeight,reachHeight,shoulderHeight,shoulderOffset,armMin,armMax});this.x=x;this.y=floor;this.vy=0;this.speed=0;this.phase='idle';this.task=null;
  }
  configure({width,height,floor,avatarHeight,reachHeight=avatarHeight*1.04,shoulderHeight,shoulderOffset,armMin,armMax}){Object.assign(this,{width,height,floor,avatarHeight,reachHeight,shoulderHeight,shoulderOffset,armMin,armMax});if(this.y>floor)this.y=floor;}
  valid(target){return Number.isFinite(target?.x)&&Number.isFinite(target?.y)&&target.x>=0&&target.x<this.width&&target.y>=0&&target.y<this.height;}
  plan(target){
    const h=this.avatarHeight,above=this.floor-target.y,groundReach=this.armMax?this.shoulderHeight+Math.sqrt(Math.max(0,(this.armMax*.96)**2-(h*.035)**2)):this.reachHeight+h*.035;
    const kind=above<h*.36?'bend':above<=groundReach?'reach':above<=groundReach+h*.45?'hop':'wall-jump';
    // Leave room for a bent elbow and keep the body beside the control.
    const side=target.x>this.width-h*.38?-1:target.x<h*.38?1:target.x<this.x?1:-1;
    let clearance=kind==='bend'?.16:.14;
    if(kind==='reach'&&this.armMax){
      const vertical=above-this.shoulderHeight,radius=Math.min(this.armMax*.96,Math.max(this.armMin*1.25,this.armMax*.78,Math.abs(vertical)+h*.015));
      clearance=(this.shoulderOffset+Math.sqrt(Math.max(0,radius*radius-vertical*vertical)))/h;
    }
    const lift=Math.max(0,above-this.reachHeight),effort=kind==='wall-jump'?1:clamp(lift/(h*.45),0,1);
    return {kind,effort,x:clamp(target.x+side*h*clearance,42,this.width-42),y:kind==='bend'||kind==='reach'?this.floor:this.floor-lift};
  }
  start({id,target,holdAfterContact=false,inputKind='click',scrollAmount=0}){
    if(!id||!this.valid(target))return false;
    this.navigation=false;this.task={id,target:{...target},contact:false,inputKind,scrollAmount};this.holdAfterContact=holdAfterContact;this.typing=false;this.cancelled=false;this.anchor=null;this.holdOrigin=null;this.supportId=id;
    this.goal=this.plan(target);this.kind=this.goal.kind;this.effort=this.goal.effort;this.speed=0;this.vy=0;
    if(inputKind==='scroll')this.goal.x=clamp(target.x,this.avatarHeight*.22,this.width-this.avatarHeight*.22);
    this.wall=this.kind==='wall-jump'?(target.x<this.width/2?'left':'right'):null;
    this.wallX=this.wall==='left'?this.avatarHeight*.20:this.width-this.avatarHeight*.20;
    this.destination=this.wall?this.wallX:this.goal.x;this.transition('prepare');return true;
  }
  transition(phase){this.phase=phase;this.age=0;}
  strollTo(x){
    if(this.phase!=='idle'||!Number.isFinite(x))return false;
    this.task=null;this.anchor=null;this.speed=0;this.vy=0;this.wall=null;this.navigation=true;
    this.destination=clamp(x,35,this.width-35);this.transition('stroll');return true;
  }
  cancel(){this.navigation=false;this.task=null;this.typing=false;this.anchor=null;this.speed=0;this.vy=0;this.transition(this.y<this.floor?'fall':'recover');}
  drop(x,y){this.task=null;this.anchor=null;this.x=clamp(x,35,this.width-35);this.y=Math.min(y,this.floor);this.vy=0;this.transition('fall');}
  release(){
    this.holdAfterContact=false;
    if(['holding','contact'].includes(this.phase)){this.anchor=null;this.vy=0;this.transition(this.y<this.floor?'fall':'recover');}
  }
  retarget({id,target,holdAfterContact=false,inputKind='click',scrollAmount=0}){
    if(!id||this.phase!=='holding'||!this.anchor||!this.valid(target))return false;
    const dx=Math.abs(target.x-this.anchor.x),dy=target.y-this.anchor.y;
    const close=Math.hypot(dx,dy)<=this.avatarHeight*.32;
    if(!close)return false;
    const goal=this.plan(target);
    this.task={id,target:{...target},contact:false,inputKind,scrollAmount};this.holdAfterContact=holdAfterContact;this.typing=false;this.goal=goal;
    this.transition('reach');return true;
  }
  launch(phase,x,y,extra=.08){
    const g=this.avatarHeight*3.5,apex=Math.min(this.y,y)-this.avatarHeight*extra;
    const up=Math.sqrt(2*(this.y-apex)/g),down=Math.sqrt(2*(y-apex)/g);
    const duration=up+down,stretch=Math.max(1,Math.abs(x-this.x)/(this.avatarHeight*1.8*Math.max(.01,duration)));
    this.flight={x:this.x,y:this.y,endX:x,endY:y,g:g/(stretch*stretch),vy:-g*up/stretch,duration:duration*stretch};this.anchor=null;this.holdOrigin=null;this.transition(phase);
  }
  update(delta){
    let contact=null,remaining=Math.min(Math.max(delta,0),.5);
    while(remaining>1e-8){
      const dt=Math.min(remaining,1/120);remaining-=dt;this.age=(this.age||0)+dt;
      if(this.phase==='prepare'&&this.age>=.18&&this.y>=this.floor)this.transition('walk');
      if(this.phase==='walk'||this.phase==='stroll'){
        const distance=this.destination-this.x,accel=this.avatarHeight*(this.wall?5:3);this.direction=Math.sign(distance)||this.direction||1;
        const wanted=Math.min(this.avatarHeight*(this.wall?1.7:.95),Math.sqrt(2*accel*Math.abs(distance)));
        this.speed+=clamp(wanted-this.speed,-accel*dt,accel*dt);
        this.x+=this.direction*Math.min(Math.abs(distance),this.speed*dt);
        if(Math.abs(distance)<.8){this.x=this.destination;this.speed=0;if(this.phase==='stroll'){this.navigation=false;this.transition('idle');}else this.transition(this.kind==='hop'||this.wall?'anticipate':'reach');}
      }
      if(this.phase==='anticipate'&&this.age>=.14+.18*this.effort){
        if(this.wall)this.transition('wall-plant');
        else this.launch('hop',this.goal.x,this.goal.y,.015+.07*this.effort);
      }
      if(['wall-rise','wall-kick','hop','transfer'].includes(this.phase)){
        const f=this.flight,t=Math.min(this.age,f.duration),u=t/f.duration;
        this.x=f.x+(f.endX-f.x)*u;this.y=f.y+f.vy*t+.5*f.g*t*t;this.vy=f.vy+f.g*t;
        if(this.age>=f.duration){
          this.x=f.endX;this.y=f.endY;this.vy=0;
          this.transition('contact');
        }
      }
      if(this.phase==='wall-plant'){
        this.y=this.floor-this.avatarHeight*.055*smooth(this.age/.20);
        if(this.age>=.20)this.launch('wall-kick',this.goal.x,this.goal.y,.08);
      }
      if(this.phase==='reach'){
        if(this.age>=.70)this.transition('contact');
      }
      if(this.phase==='contact'&&this.task&&!this.task.contact){
        this.task.contact=true;contact={id:this.task.id,target:this.task.target};
        if(this.holdAfterContact&&this.y<this.floor-5&&!this.anchor){
          this.anchor={...this.task.target};
          if(this.task.inputKind==='scroll'){this.anchor.touchX=this.task.target.x;this.anchor.touchY=this.task.target.y;this.anchor.x=clamp(this.anchor.x+(this.anchor.x>=this.x?1:-1)*this.avatarHeight*.10,8,this.width-8);}
          this.holdOrigin={x:this.x,y:this.y};this.holdTime=0;
        }
        remaining=0;
      }
      if(this.anchor&&this.holdOrigin){
        this.holdTime+=dt;const angle=.025*Math.sin(this.holdTime*2.2),radius=this.avatarHeight*.55;
        this.x=this.holdOrigin.x+Math.sin(angle)*radius;this.y=this.holdOrigin.y+(1-Math.cos(angle))*radius;
      }
      if(this.phase==='contact'&&this.age>=(this.holdAfterContact?.36:.10)){
        if(this.holdAfterContact)this.transition('holding');else {this.anchor=null;this.vy=0;this.transition(this.y<this.floor?'fall':'recover');}
      }
      if(this.phase==='fall'||this.phase==='prepare'&&this.y<this.floor){
        this.vy+=this.avatarHeight*3.5*dt;this.y+=this.vy*dt;
        if(this.y>=this.floor){this.y=this.floor;this.vy=0;this.transition(this.phase==='prepare'?'walk':'recover');}
      }
      if(this.phase==='recover'&&this.age>=.5){this.transition('idle');this.task=null;this.anchor=null;this.wall=null;}
    }
    let motion='idle';
    if(this.phase==='walk'||this.phase==='stroll')motion=this.wall?'taskRun':'taskWalk';
    else if(this.phase==='anticipate')motion='taskLaunch';
    else if(['wall-rise','wall-kick','hop','transfer'].includes(this.phase))motion='taskAir';
    else if(this.phase==='fall')motion='taskFall';
    else if(this.phase==='wall-plant')motion='taskLaunch';
    else if(this.phase==='recover')motion='taskLand';
    else if(['reach','contact','holding'].includes(this.phase))motion=this.y<this.floor-5?(this.holdAfterContact?'taskHang':'taskTouch'):this.kind==='bend'?(this.task.target.y>this.floor-this.avatarHeight*.16?'taskKneel':'taskBend'):'taskReach';
    // Keep the authored jump intact until the final approach. Reaching early
    // pulled the shoulder across the chest for most of the flight.
    const flightReach=['hop','wall-kick','transfer'].includes(this.phase)?smooth((this.age/this.flight.duration-.80)/.18):null;
    if(flightReach>0)motion='taskTouch';
    const grip=this.anchor?{...this.anchor,weight:this.phase==='contact'?smooth(this.age/.20):1,supportId:this.supportId}:null;
    return {x:this.x,y:this.y,phase:this.phase,age:this.age,kind:this.kind,inputKind:this.task?.inputKind,scrollAmount:this.task?.scrollAmount,direction:this.direction||1,motion,contact,busy:this.phase!=='idle',target:this.task?.target,reachProgress:flightReach??(this.phase==='reach'?smooth(this.age/.6):1),effort:this.effort||0,phaseDuration:this.phase==='anticipate'?.14+.18*this.effort:this.phase==='wall-plant'?.20:this.phase==='recover'?.5:null,flightProgress:flightReach!==null?clamp(this.age/this.flight.duration,0,1):null,wall:this.wall,wallX:this.wallX,grip,typing:this.typing,speed:this.speed};
  }
}
module.exports={DesktopWalker};
