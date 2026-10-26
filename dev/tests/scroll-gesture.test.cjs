const test=require('node:test'),assert=require('node:assert/strict');
const {ScrollGesture}=require('../../app/shared/scroll-gesture.cjs');
test('scroll hand makes a smooth stroke in either direction and triggers once during contact',()=>{
  for(const amount of [-360,360]){
    const gesture=new ScrollGesture({id:'scroll',target:{x:500,y:400},amount,avatarHeight:300,side:'left'}),frames=[];let contacts=0;
    for(let frame=0;frame<90;frame++){
      const state=gesture.update(1/60);frames.push(state);
      if(state.ready&&state.weight>.99){contacts++;gesture.sent=true;}
    }
    assert.equal(contacts,1);assert.equal(frames.at(-1).done,true);assert.equal(frames.at(-1).weight,0);
    assert.ok(frames.every(f=>f.target.x===500&&Math.abs(f.target.y-400)<=15));
    assert.equal(Math.sign(frames.at(-1).target.y-frames[0].target.y),Math.sign(amount));
    assert.ok(frames.slice(1).every((f,i)=>Math.abs(f.target.y-frames[i].target.y)<2));
  }
});
