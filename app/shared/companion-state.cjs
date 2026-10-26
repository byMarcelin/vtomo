const isUpset=mood=>mood==='angry'||mood==='sad';
function canDance({mood,speaking=false,thinking=false,taskBusy=false,conversationUntil=0,now=0}={}){return !isUpset(mood)&&!speaking&&!thinking&&!taskBusy&&now>=conversationUntil;}
function attentionWeight(idleMs,timeSeconds){return idleMs<6000?(Math.floor(timeSeconds/4)%2===0?1:.35):.55;}
class DanceIntent {
  constructor(){this.manual=false;this.musicPaused=false;this.conversationUntil=0;}
  conversation(now){this.manual=false;this.conversationUntil=now+2000;}
  toggle(dancing,now){this.manual=!dancing;this.musicPaused=!this.manual;if(this.manual)this.conversationUntil=now;}
  observeMusic(detected){if(!detected)this.musicPaused=false;}
  requested(musicActive){return this.manual||musicActive&&!this.musicPaused;}
}
module.exports={isUpset,canDance,attentionWeight,DanceIntent};
