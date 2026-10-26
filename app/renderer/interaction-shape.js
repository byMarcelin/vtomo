// Keep the visible character interactive, while the surrounding desktop stays usable.
export class InteractionShape {
  constructor(renderer,send){this.renderer=renderer;this.send=send;this.frame=0;this.last={x:0,y:0};}
  update(points,state,panels){
    if(this.frame++%2)return;
    const gl=this.renderer.getContext(),ratio=gl.drawingBufferWidth/innerWidth;
    const valid=points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));if(!valid.length)return;
    const left=Math.max(0,Math.floor(Math.min(...valid.map(p=>p.x))-70)),right=Math.min(innerWidth,Math.ceil(Math.max(...valid.map(p=>p.x))+70));
    const top=Math.max(0,Math.floor(Math.min(...valid.map(p=>p.y))-70)),bottom=Math.min(innerHeight,Math.ceil(Math.max(...valid.map(p=>p.y))+70));
    const x=Math.floor(left*ratio),y=Math.floor((innerHeight-bottom)*ratio),width=Math.min(gl.drawingBufferWidth-x,Math.ceil((right-left)*ratio)),height=Math.min(gl.drawingBufferHeight-y,Math.ceil((bottom-top)*ratio));
    if(width<=0||height<=0)return;
    const pixels=new Uint8Array(width*height*4);gl.readPixels(x,y,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    const cell=12,pad=22+Math.min(65,Math.hypot(state.x-this.last.x,state.y-this.last.y));this.last={x:state.x,y:state.y};
    const cols=Math.ceil((right-left)/cell),rows=Math.ceil((bottom-top)/cell),rects=[];
    for(let row=0;row<rows;row++){
      let start=-1;
      for(let col=0;col<=cols;col++){
        let occupied=false;
        if(col<cols){
          const fromX=Math.floor(col*cell*ratio),toX=Math.min(width,Math.ceil((col+1)*cell*ratio));
          const fromY=Math.max(0,height-Math.ceil((row+1)*cell*ratio)),toY=Math.min(height,height-Math.floor(row*cell*ratio));
          for(let py=fromY;py<toY&&!occupied;py+=2)for(let px=fromX;px<toX;px+=2)if(pixels[(py*width+px)*4+3]>12){occupied=true;break;}
        }
        if(occupied&&start<0)start=col;
        if(!occupied&&start>=0){rects.push({x:left+start*cell-pad,y:top+row*cell-pad,width:(col-start)*cell+pad*2,height:cell+pad*2});start=-1;}
      }
    }
    for(const element of panels){
      if(element.hidden||element.classList.contains('hidden'))continue;
      const style=getComputedStyle(element);if(style.display==='none'||Number(style.opacity)<.05)continue;
      const r=element.getBoundingClientRect();rects.push({x:r.x-8,y:r.y-8,width:r.width+16,height:r.height+16});
    }
    rects.push({x:state.x-95,y:state.y-50,width:190,height:60});
    this.send(rects);
  }
}
