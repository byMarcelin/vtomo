const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function windowRegion(rectangles,width,height,hole=null){
  const result=[];
  for(const item of rectangles.slice(0,600)){
    if(!item||typeof item!=='object')continue;
    if(!['x','y','width','height'].every(key=>Number.isFinite(item[key])))continue;
    const left=clamp(Math.floor(item.x),0,width),top=clamp(Math.floor(item.y),0,height);
    const right=clamp(Math.ceil(item.x+item.width),0,width),bottom=clamp(Math.ceil(item.y+item.height),0,height);
    if(right<=left||bottom<=top)continue;
    const add=(x,y,w,h)=>{if(w>0&&h>0)result.push({x,y,width:w,height:h});};
    if(!hole||hole.x>=right||hole.y>=bottom||hole.x+hole.width<=left||hole.y+hole.height<=top){add(left,top,right-left,bottom-top);continue;}
    const x1=Math.max(left,hole.x),x2=Math.min(right,hole.x+hole.width),y1=Math.max(top,hole.y),y2=Math.min(bottom,hole.y+hole.height);
    add(left,top,right-left,y1-top);add(left,y2,right-left,bottom-y2);add(left,y1,x1-left,y2-y1);add(x2,y1,right-x2,y2-y1);
  }
  // An empty array means a full rectangular window in Electron.
  return result.length?result:[{x:0,y:0,width:1,height:1}];
}
module.exports={windowRegion};
