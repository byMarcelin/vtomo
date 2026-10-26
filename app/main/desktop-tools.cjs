const {parseDecision}=require('./desktop-protocol.cjs');
const {taskTool}=require('./tasks.cjs');
const emotion={type:'string',enum:['neutral','happy','soft','okay','amazed','confused','shocked','sad','angry']};
const message={type:'string',description:'Your short natural spoken line. Narration does not replace executing the tool.'};
const tool=(name,description,properties,required)=>({type:'function',function:{name,description,parameters:{type:'object',properties,required,additionalProperties:false}}});
const DESKTOP_TOOLS=[
  tool('use_desktop','Execute the next step of an authorized desktop task. A clear request already authorizes its necessary steps; do not ask the user to say go. One action, then inspect its result.',{
    message,emotion,action:{type:'object',properties:{kind:{type:'string',enum:['click','type','key','scroll','wait']},x:{type:'number'},y:{type:'number'},text:{type:'string'},replace:{type:'boolean',description:'Replace the existing textbox value in the same focused typing action.'},field:{type:'string',enum:['text','vroid_hex'],description:'vroid_hex only for a VRoid color-code field: RGB/RGBA digits, no #.'},key:{type:'string'},amount:{type:'number',description:'Scroll distance: negative down, positive up, usually 240–600.'},direction:{type:'string',enum:['up','down']},ms:{type:'number'}},required:['kind'],additionalProperties:false},
    plan:{type:'array',items:{type:'string'},description:'Short ordered checklist for the whole user request, retaining unfinished steps. Scroll within the relevant item grid if more choices are below/above.'},
    completed:{type:'array',items:{type:'string'},description:'Only steps verified in the current or previous screenshots.'},
    observation:{type:'string',description:'What the fresh screenshot proves; include a failed previous attempt and how this action fixes it.'}
  },['message','action','plan','completed','observation']),
  tool('finish_task','Finish only when the complete requested result is visible, or pause for genuinely missing information. A progress remark is not completion.',{message,emotion,status:{type:'string',enum:['done','needs_input']},evidence:{type:'string',description:'Visible evidence for completion, or the specific missing choice/value needed from the user.'},completed:{type:'array',items:{type:'string'}}},['message','status','evidence']),
  tool('change_outfit','Actually wear a different ready outfit from Wardrobe. This is a built-in character ability: never navigate Settings to change your own clothes. Pick one yourself when asked to choose.',{message,emotion,path:{type:'string',description:'Exact available Wardrobe path.'},changing:{type:'string',description:'Your short off-screen remark while getting changed.'},ready:{type:'string',description:'Your own reveal line.'}},['message','path','changing','ready'])
];
function boundedList(value){return Array.isArray(value)?value.filter(v=>typeof v==='string'&&v.trim()).slice(0,12).map(v=>v.trim().slice(0,240)):[];}
function parseToolChoice(choice,snapshot){
  const calls=choice?.tool_calls;
  if(!calls?.length)return parseDecision(choice?.content||'',snapshot);
  if(calls.length!==1)throw new SyntaxError('Choose exactly one next tool; inspect its result before another action.');
  const call=calls[0],args=JSON.parse(call.function?.arguments||'{}'),name=call.function?.name;
  let data={message:args.message,emotion:args.emotion};
  if(name==='use_desktop')data={...data,mode:'desktop',action:args.action};
  else if(name==='change_outfit')data={...data,mode:'outfit',outfit:{path:args.path,changing:args.changing,ready:args.ready}};
  else if(name==='finish_task'){
    if(!['done','needs_input'].includes(args.status)||typeof args.evidence!=='string'||!args.evidence.trim())throw new SyntaxError('Finish needs a status and evidence.');
    data={...data,mode:args.status==='done'?'desktop':'chat',action:args.status==='done'?{kind:'done'}:null};
  }else if(taskTool(name))data={...data,mode:'chat',action:null};
  else throw new SyntaxError('Use an available companion tool.');
  const decision=parseDecision(JSON.stringify(data),snapshot);
  decision.progress={plan:boundedList(args.plan),completed:boundedList(args.completed),observation:typeof args.observation==='string'?args.observation.slice(0,700):'',status:args.status||'working',evidence:typeof args.evidence==='string'?args.evidence.slice(0,700):''};
  decision.toolCall={id:call.id,type:'function',function:{name,arguments:call.function.arguments}};
  return decision;
}
module.exports={DESKTOP_TOOLS,parseToolChoice};
