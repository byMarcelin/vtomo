const smooth=(a,b,t)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
class ScrollGesture {
  constructor({id,target,amount,avatarHeight,side}){Object.assign(this,{id,target,amount,avatarHeight,side});this.age=0;this.sent=false;}
  update(dt){
    this.age+=Math.max(0,Math.min(.1,dt));const progress=smooth(.36,1.10,this.age),direction=this.amount<0?1:-1;
    const weight=smooth(.32,.48,this.age)*(1-smooth(1.08,1.30,this.age));
    return {id:this.id,side:this.side,progress,weight,target:{x:this.target.x,y:this.target.y+direction*(.5-progress)*this.avatarHeight*.10},ready:!this.sent&&progress>=.45,done:this.age>=1.3};
  }
}
module.exports={ScrollGesture};
