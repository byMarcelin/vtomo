const {test}=require('node:test');
const assert=require('node:assert/strict');
const {windowRegion}=require('../../app/shared/window-region.cjs');
const contains=(rects,x,y)=>rects.some(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
test('native click opening excludes its pixel from every overlapping region',()=>{
  const rects=windowRegion([{x:20,y:20,width:100,height:100},{x:50,y:40,width:90,height:90}],200,200,{x:75,y:75,width:10,height:10});
  for(let x=75;x<85;x++)for(let y=75;y<85;y++)assert.equal(contains(rects,x,y),false);
  for(const point of [[20,20],[74,80],[85,80],[80,74],[80,85],[139,129]])assert.equal(contains(rects,...point),true);
});
test('window regions clip to display and reject invalid shapes',()=>{
  const rects=windowRegion([null,{}, {x:NaN,y:0,width:20,height:20},{x:-20,y:-10,width:50,height:60},{x:70,y:80,width:100,height:100}],100,100);
  assert.deepEqual(rects,[{x:0,y:0,width:30,height:50},{x:70,y:80,width:30,height:20}]);
});
test('no visible region does not turn the entire overlay into an input blocker',()=>{
  assert.deepEqual(windowRegion([],1920,1080),[{x:0,y:0,width:1,height:1}]);
});
