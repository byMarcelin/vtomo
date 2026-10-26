const MOODS = new Set(['neutral','happy','amazed','confused','shocked','okay','thinking','soft','sad','angry']);
function selectReaction(t, now, lastAt = 0) {
  if (!t || t.focus?.password || t.focusAgeMs > 2000 || t.idleMs > 2000 || now-lastAt < 45000) return null;
  const speed=Math.max(t.instantWpm||0,t.burstWpm||0);
  if(t.typingStreakMs!=null&&(t.typingStreakMs<8000||t.streakKeys<35))return null;
  if (speed >= 115) return {emotion:'shocked',cue:'shocked'};
  if (t.corrections >= 12 && t.wpm >= 12) return {emotion:'confused',cue:'confused'};
  if (speed >= 78 || t.wpm >= 75) return {emotion:'amazed',cue:'amazed'};
  if (speed >= 48) return {emotion:'okay',cue:'okay'};
  return null;
}
function parseReply(raw) {
  const match = raw.match(/^\s*<([a-z]+)>\s*/i);
  const emotion = match && MOODS.has(match[1].toLowerCase()) ? match[1].toLowerCase() : 'neutral';
  let text=raw.replace(/^\s*<[a-z]+>\s*/i,'').trim();
  const matchPose=text.match(/^<pose:([a-z0-9]+)>\s*/i);
  const allowed=new Set(['wave','relax','thinking','blush','surprised','jump','raise2','nod','headtilt','sad','sit','sitSad','sitLean','sitCheer','sitLook','idle4','handsOnHips','hipRest']);
  let pose;
  if(matchPose){if(allowed.has(matchPose[1])&&(!['angry','sad'].includes(emotion)||['thinking','nod','headtilt','sad','sitSad','sitLook','handsOnHips','hipRest'].includes(matchPose[1])))pose=matchPose[1];text=text.slice(matchPose[0].length).trim();}
  if(/^<pose[^>]*$/.test(text))text='';
  return {emotion,text,...(pose?{pose}:{})};
}
function safeHistory(history) {
  return history.filter(m=>['user','assistant'].includes(m.role)).map(m=>({role:m.role,content:typeof m.content==='string'?m.content:Array.isArray(m.content)?m.content.filter(p=>p.type==='text'&&typeof p.text==='string').map(p=>p.text).join('\n'):'',...(m.role==='assistant'&&MOODS.has(m.emotion)?{emotion:m.emotion}:{})})).filter(m=>m.content.trim()).slice(-16).map(m=>({...m,content:m.content.slice(0,4000)}));
}
// The most recent deliberate action wins: pointer motion, then typing at a caret.
// Keep this state independent of captions, so a caption cooldown never freezes gaze.
class GazeTracker {
  constructor(){this.mouse=null;this.movedAt=-Infinity;this.typedAt=-Infinity;this.lastTarget=null;}
  target(t,now,focusTracking=true){
    if(this.mouse&&Math.hypot(t.mouse.x-this.mouse.x,t.mouse.y-this.mouse.y)>=2)this.movedAt=now;
    this.mouse={...t.mouse};
    if(t.idleMs<2000)this.typedAt=Math.max(this.typedAt,now-t.idleMs);
    const focus=focusTracking&&t.focusAgeMs<2000&&t.focus?.x!=null&&['caret','focus'].includes(t.focus.source);
    const mouseWins=this.movedAt>this.typedAt;
    if(focus&&!mouseWins)this.lastTarget={x:t.focus.x,y:t.focus.y,source:t.focus.source};
    else if(mouseWins||!focusTracking||!this.lastTarget)this.lastTarget={...t.mouse,source:'mouse'};
    return {...this.lastTarget};
  }
}
module.exports={selectReaction,parseReply,safeHistory,MOODS,GazeTracker};
