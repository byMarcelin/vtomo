const test=require('node:test'),assert=require('node:assert/strict');
const {textOnlyConversation,CHARACTER}=require('../../app/main/character.cjs');
const {Brain}=require('../../app/main/brain.cjs');
test('greeting variants and personal conversation never need a screenshot',()=>{
  for(const text of ['hi','hia','hiii','hiya','heyyy','hi cutie','do u love me','do u know my name','can u repeat','i hate u'])assert.equal(textOnlyConversation(text),true,text);
  for(const text of ['hi, click Save','look at my screen','what is this error?','open the browser','type my name in this box'])assert.equal(textOnlyConversation(text),false,text);
});
test('casual greetings ignore supplied screenshots and activity context on both request paths',async()=>{
  const bodies=[],brain=new Brain({data:{name:'Nia',model:'deepseek-flash',personality:'Playful and goofy'},key:()=> 'test-key'},()=>{},{fetcher:async(_url,options)=>{const body=JSON.parse(options.body);bodies.push(body);return new Response(JSON.stringify({choices:[{message:{content:bodies.length===1?'<happy> hi you':JSON.stringify({message:'heyy',emotion:'happy',mode:'chat',action:null})}}]}));}});
  await brain.ask({text:'hia',image:'private-sql-screen',context:{app:'SQL editor',line:42,wpm:90}});
  await brain.desktopTurn({text:'hia',snapshot:{image:'private-sql-screen',width:400,height:300},allowDesktop:true});
  for(const body of bodies){assert.equal(body.messages.at(-1).content,'hia');assert.equal(JSON.stringify(body).includes('private-sql-screen'),false);assert.equal(JSON.stringify(body).includes('SQL editor'),false);assert.match(body.messages[0].content,/user is your boyfriend/);assert.match(body.messages[0].content,/Never infer his name/);}
  assert.equal(JSON.parse(bodies[1].messages[0].content.split('Runtime: ')[1]).desktopControl,false);
});
test('the relationship and screen rules are shared rather than duplicated between chat modes',()=>{
  const {SYSTEM}=require('../../app/main/brain.cjs'),{DESKTOP_SYSTEM}=require('../../app/main/desktop-protocol.cjs');
  assert.ok(SYSTEM.includes(CHARACTER));assert.ok(DESKTOP_SYSTEM.includes(CHARACTER));assert.match(CHARACTER,/Only know personal facts the user explicitly shared/);assert.match(CHARACTER,/A greeting gets a greeting/);
});
