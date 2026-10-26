const canvas=document.querySelector('canvas'),context=canvas.getContext('2d'),token=location.pathname.split('/').pop();
let pending=-1,displayed=-1,painting=false;
async function paint(){
  if(painting)return;painting=true;
  try{while(pending>displayed){
    const id=pending,response=await fetch(`/frame/${token}?v=${id}`,{cache:'no-store'});if(!response.ok)throw Error('Frame unavailable');if(response.status===204){displayed=id;continue;}
    const bitmap=await createImageBitmap(await response.blob());if(canvas.width!==bitmap.width||canvas.height!==bitmap.height){canvas.width=bitmap.width;canvas.height=bitmap.height;}
    context.clearRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0);bitmap.close();displayed=Math.max(id,Number(response.headers.get('X-Vtomo-Frame'))||0);window.vtomoFrame=displayed;
  }}catch{setTimeout(paint,1000);}finally{painting=false;}
}
const events=new EventSource(`/events/${token}`);events.onmessage=event=>{pending=JSON.parse(event.data).id;void paint();};
events.onopen=()=>{pending=0;displayed=-1;};
