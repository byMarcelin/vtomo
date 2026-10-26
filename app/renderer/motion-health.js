// Find moving sections of a clip without changing the downloaded asset.
export function activeDanceRanges(clip,boneNames=null){
  const tracks=clip.tracks.filter(t=>t.name.endsWith('.quaternion')&&(!boneNames||boneNames.has(t.name.slice(0,-11))));
  if(!tracks.length||clip.duration<1||tracks.some(t=>Array.from(t.values).some(v=>!Number.isFinite(v))))return [];
  const samples=tracks.map(t=>t.createInterpolant()),moving=[];
  for(let time=0;time<clip.duration-.2;time+=.5){
    let angle=0;
    for(const sample of samples){const a=Array.from(sample.evaluate(time)),b=sample.evaluate(Math.min(clip.duration,time+.5));const dot=Math.abs(a.reduce((sum,v,i)=>sum+v*b[i],0));angle=Math.max(angle,2*Math.acos(Math.min(1,dot)));}
    if(angle>.035)moving.push(time);
  }
  const ranges=[];
  for(const t of moving){const last=ranges.at(-1);if(last&&t-last.end<=1.5)last.end=t+.5;else ranges.push({start:t,end:t+.5});}
  return ranges.filter(r=>r.end-r.start>=2.5).map(r=>({start:Math.max(0,r.start-.2),end:Math.min(clip.duration,r.end+.2)}));
}
