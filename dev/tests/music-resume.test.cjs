const test=require('node:test'),assert=require('node:assert/strict');
const {DanceIntent,canDance}=require('../../app/shared/companion-state.cjs');
const {MusicMode}=require('./load-renderer-module.cjs')('music-mode.js');

test('continuous music resumes after a greeting without requiring silence or a new song',t=>{
  let now=0;t.mock.method(performance,'now',()=>now);
  const music=new MusicMode(),intent=new DanceIntent();
  const audible={playing:true,peak:.16};
  assert.equal(music.update(audible).active,true);
  intent.conversation(now);
  assert.equal(intent.musicPaused,false);
  for(let frame=0;frame<180;frame++){
    now+=1000/60;const state=music.update(audible),speaking=now<900;
    const dancing=intent.requested(state.active)&&canDance({mood:'happy',speaking,conversationUntil:intent.conversationUntil,now});
    if(now<2000)assert.equal(dancing,false);else assert.equal(dancing,true);
    assert.equal(state.active,true);
  }
});
test('a deliberate music pause survives conversation and clears for the next song',()=>{
  const intent=new DanceIntent();intent.toggle(true,0);assert.equal(intent.musicPaused,true);
  intent.conversation(100);intent.observeMusic(true);assert.equal(intent.requested(true),false);
  intent.observeMusic(false);assert.equal(intent.requested(true),true);
});
test('resuming music still respects upset moods, active speech, and desktop tasks',()=>{
  const intent=new DanceIntent();intent.conversation(0);assert.equal(intent.requested(true),true);
  for(const state of [{mood:'angry'},{mood:'sad'},{speaking:true},{taskBusy:true}])assert.equal(canDance({...state,conversationUntil:intent.conversationUntil,now:3000}),false);
  assert.equal(canDance({mood:'happy',conversationUntil:intent.conversationUntil,now:3000}),true);
});
