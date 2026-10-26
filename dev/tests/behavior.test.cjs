const test=require('node:test');const assert=require('node:assert/strict');
const {selectReaction,parseReply,safeHistory,GazeTracker}=require('../../app/main/behavior.cjs');
const sample={focus:{password:false},focusAgeMs:100,idleMs:100,wpm:80,burstWpm:150,corrections:0};
test('fast bursts react immediately, then respect the cooldown',()=>{assert.equal(selectReaction(sample,100000,0).emotion,'shocked');assert.equal(selectReaction(sample,100000,95000),null);});
test('short typing bursts react before the 15-second average catches up',()=>{
  assert.equal(selectReaction({...sample,wpm:6,burstWpm:18,instantWpm:90},100000,0).emotion,'amazed');
  assert.equal(selectReaction({...sample,wpm:9,burstWpm:26,instantWpm:126},100000,0).emotion,'shocked');
  assert.equal(selectReaction({...sample,wpm:1,burstWpm:2,instantWpm:6},100000,0),null);
});
test('mouse movement wins until a newer keystroke restores the caret',()=>{
  const gaze=new GazeTracker();const t={mouse:{x:100,y:100},focus:{x:400,y:500,source:'caret'},focusAgeMs:50,idleMs:5000};
  assert.equal(gaze.target(t,10000).source,'caret');
  assert.equal(gaze.target({...t,mouse:{x:200,y:100}},10125).source,'mouse');
  assert.equal(gaze.target({...t,mouse:{x:200,y:100},idleMs:20},10250).source,'caret');
  assert.equal(gaze.target({...t,mouse:{x:300,y:100},idleMs:145},10375).source,'mouse');
  assert.equal(gaze.target({...t,mouse:{x:300,y:100},idleMs:20000},30000).source,'mouse');
  assert.equal(gaze.target({...t,focusAgeMs:3000},14000).source,'mouse');
  assert.equal(gaze.target(t,15000,false).source,'mouse');
});
test('private fields and stale focus never trigger reactions',()=>{assert.equal(selectReaction({...sample,focus:{password:true}},100000,0),null);assert.equal(selectReaction({...sample,focusAgeMs:3000},100000,0),null);});
test('corrections lead to curiosity and mid-speed bursts get expressive okay',()=>{assert.equal(selectReaction({...sample,wpm:25,burstWpm:20,corrections:15},100000,0).emotion,'confused');assert.equal(selectReaction({...sample,wpm:30,burstWpm:70},100000,0).emotion,'okay');});
test('emotion tags are separated from spoken text; unknown tags do not force happiness',()=>{assert.deepEqual(parseReply('<okay> Okaaay… I see you!'),{emotion:'okay',text:'Okaaay… I see you!'});assert.equal(parseReply('<script>hello').emotion,'neutral');});
test('DeepSeek can select a known motion but cannot request applause',()=>{
  assert.deepEqual(parseReply('<soft><pose:sitSad> Taking a little break.'),{emotion:'soft',pose:'sitSad',text:'Taking a little break.'});
  assert.equal(parseReply('<happy><pose:clap> Hello.').pose,undefined);
});
test('stale caret data holds the last focus until the mouse actually moves',()=>{
  const gaze=new GazeTracker();const t={mouse:{x:100,y:100},focus:{x:600,y:400,source:'caret'},focusAgeMs:100,idleMs:50};
  const target=gaze.target(t,10000);assert.equal(target.source,'caret');
  assert.deepEqual(gaze.target({...t,focusAgeMs:4000,idleMs:5000},15000),target);
  assert.equal(gaze.target({...t,mouse:{x:200,y:100},focusAgeMs:4000,idleMs:6000},16000).source,'mouse');
});
test('caption reactions wait for sustained typing rather than a simple action',()=>{
  assert.equal(selectReaction({...sample,instantWpm:150,typingStreakMs:1500,streakKeys:12},100000,0),null);
  assert.ok(selectReaction({...sample,instantWpm:150,typingStreakMs:15000,streakKeys:90},100000,0));
});
test('history drops image payloads and system messages',()=>{const result=safeHistory([{role:'system',content:'bad'},{role:'user',content:[{type:'image_url',image_url:{url:'data:secret'}}]},{role:'assistant',content:'Hi'}]);assert.deepEqual(result,[{role:'assistant',content:'Hi'}]);});
