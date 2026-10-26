// Draw only on the image sent to vision; desktop pixels and dimensions stay unchanged.
export function drawCoordinateGrid(ctx,width,height,{spacing=160}={}){
  ctx.save();ctx.font='600 12px Segoe UI, sans-serif';ctx.textBaseline='top';ctx.lineWidth=2.5;
  const marks=[];
  for(let y=40;y<height-20;y+=spacing)for(let x=40;x<width-20;x+=spacing){
    ctx.beginPath();ctx.arc(x,y,2.6,0,Math.PI*2);ctx.fillStyle='#ff3852';ctx.fill();
    const label=`${x},${y}`,labelX=Math.min(x+7,width-ctx.measureText(label).width-4),labelY=y+5;
    ctx.strokeStyle='rgba(12,10,14,.9)';ctx.strokeText(label,labelX,labelY);ctx.fillStyle='#ff5368';ctx.fillText(label,labelX,labelY);
    marks.push({x,y});
  }
  ctx.restore();return {spacing,origin:'top-left',labels:'actual image pixels: x,y',marks};
}
export async function annotateScreenshot(image){
  const bitmap=new Image();bitmap.src=image;await bitmap.decode();
  const canvas=document.createElement('canvas');canvas.width=bitmap.naturalWidth;canvas.height=bitmap.naturalHeight;
  const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);
  const grid=drawCoordinateGrid(ctx,canvas.width,canvas.height);
  return {image:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height,grid};
}
