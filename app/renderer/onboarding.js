import {CharacterPreview,renderModelGrid} from './character-picker.js';
const $=id=>document.getElementById(id);
export async function onboard(api,settings){
  const root=$('onboarding');root.hidden=false;document.body.classList.add('onboarding-open');
  const setShape=()=>api.interactionShape([{x:0,y:0,width:innerWidth,height:innerHeight}]);setShape();const resize=new ResizeObserver(setShape);resize.observe(root);
  const preview=new CharacterPreview($('onboard-avatar'),$('onboard-preview-status'));
  let models=await api.listModels(),selected=null,step=0,busy=false,portrait=null;
  const locked=!!settings.onboarded;
  $('onboard-name').value=locked?settings.name:'';$('onboard-name').readOnly=locked;$('onboard-name-note').textContent=locked?'Her name is already hers. You’re choosing a new look.':'Her name stays with her. You can change her look later, but her name is permanent.';
  $('onboard-key-wrap').hidden=!!settings.hasKey;$('onboard-voice').checked=!settings.silent;$('onboard-voice').disabled=!!settings.silent;
  function identity(){const name=$('onboard-name').value.trim();$('onboard-live-name').textContent=name||'Someone new';$('onboard-meet-name').textContent=name||'her';$('onboard-summary-name').textContent=name||'Your character';}
  function refresh(){renderModelGrid($('onboard-models'),models,selected?.path,choose);$('onboard-next').disabled=busy||step===1&&!selected||step===2&&!$('onboard-name').value.trim();}
  async function choose(model){busy=true;selected=model;refresh();try{await preview.load(model);portrait=preview.portrait();}catch{selected=null;portrait=null;}busy=false;refresh();}
  function go(next){step=next;root.dataset.step=String(step);for(const panel of root.querySelectorAll('[data-onboard-step]')){const show=Number(panel.dataset.onboardStep)===step;panel.hidden=!show;if(show&&!matchMedia('(prefers-reduced-motion: reduce)').matches)panel.animate([{opacity:0,transform:'translateY(18px)'},{opacity:1,transform:'translateY(0)'}],{duration:480,easing:'cubic-bezier(.2,.8,.2,1)'});}
    root.querySelectorAll('.onboard-progress span').forEach((dot,i)=>dot.classList.toggle('done',i<=step));$('onboard-back').hidden=step===0;$('onboard-next').hidden=step===3;$('onboard-finish').hidden=step!==3;$('onboard-next-label').textContent=step===0?'Let’s meet her':step===1?'That’s her':'A little more us';identity();refresh();if(step===2)$('onboard-name').focus();}
  $('onboard-name').oninput=()=>{identity();refresh();};$('onboard-next').onclick=()=>go(Math.min(3,step+1));$('onboard-back').onclick=()=>go(Math.max(0,step-1));$('onboard-quit').onclick=()=>api.action('quit');
  $('onboard-upload').onclick=async()=>{const result=await api.uploadModel();if(result.ok&&!result.canceled){models=result.models;const added=models.find(m=>m.path===result.paths[0]);if(added)await choose(added);refresh();}else if(result.error)$('onboard-error').textContent=result.error;};
  go(0);const initial=models.find(m=>m.active)||models[0];if(initial)void choose(initial);
  return new Promise(resolve=>{
    $('onboard-finish').onclick=async()=>{
      if(busy||!selected)return;busy=true;$('onboard-finish').disabled=true;$('onboard-error').textContent='';
      try{
        const key=$('onboard-key').value.trim();if(key){$('onboard-error').textContent='Connecting to DeepSeek…';const saved=await api.setKey(key);if(!saved.ok)throw new Error(saved.error);$('onboard-key').value='';}
        const result=await api.completeOnboarding({name:$('onboard-name').value.trim(),avatarPath:selected.path,voice:$('onboard-voice').checked});if(!result.ok)throw new Error(result.error);
        portrait=preview.portrait();resize.disconnect();preview.dispose();
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches)await root.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(1.025)'}],{duration:450,easing:'ease-in',fill:'forwards'}).finished;
        root.hidden=true;document.body.classList.remove('onboarding-open');resolve({settings:result.settings,portrait});
      }catch(error){$('onboard-error').textContent=error.message;busy=false;$('onboard-finish').disabled=false;}
    };
  });
}
