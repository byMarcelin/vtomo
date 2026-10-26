const {expandDances}=require('./dance-library.cjs');
const catalog=expandDances(require('./motion-catalog.json'));
const applause=new Set(['clap','clap2','clap3']);
const entries=new Map(catalog.map(x=>[x.id,x]));
const standing=catalog.filter(x=>x.auto&&!x.seated&&!x.internal&&!applause.has(x.id)).map(x=>x.id);
const featured=catalog.filter(x=>x.featured).map(x=>x.id);
const playful=['wave','blush','lookAround','raise','raise2','relax','thinking','talk1','talk2','talk3','talk4','talk5','jump'];
const seated=catalog.filter(x=>x.seated&&!x.internal&&!applause.has(x.id)).map(x=>x.id);
const dances=catalog.filter(x=>x.dance).map(x=>x.id);
class MotionPolicy {
  constructor(random=Math.random){this.random=random;this.recent=[];this.standingPicks=0;this.danceUsed=new Set();this.danceFamilies=[];}
  pick(pool,current){
    const options=pool.filter(id=>id!==current&&!this.recent.slice(-5).includes(id)&&!applause.has(id));
    const candidates=options.length?options:pool.filter(id=>id!==current&&!applause.has(id));
    const id=candidates[Math.floor(this.random()*candidates.length)]||'idle';this.recent.push(id);this.recent=this.recent.slice(-8);return id;
  }
  nextStanding(current){const pool=this.standingPicks++%2===0?featured:[...standing,...playful];return this.pick(pool,current);}
  nextSeated(current){return this.pick(seated,current);}
  nextDance(current,energy=0.5){
    let pool=dances;
    if(energy>=0.75){pool=dances.filter(id=>(entries.get(id)?.energy||0.5)>=0.7);}
    else if(energy<=0.45){pool=dances.filter(id=>(entries.get(id)?.energy||0.5)<=0.65);}
    if(!pool.length)pool=dances;
    let available=pool.filter(id=>id!==current&&!this.danceUsed.has(id));
    if(!available.length){for(const id of pool)this.danceUsed.delete(id);available=pool.filter(id=>id!==current);}
    const varied=available.filter(id=>!this.danceFamilies.slice(-3).includes(entries.get(id).baseDance));
    const candidates=varied.length?varied:available;
    const families=[...new Set(candidates.map(id=>entries.get(id).baseDance))];
    const family=families[Math.floor(this.random()*families.length)];
    const choices=candidates.filter(id=>entries.get(id).baseDance===family);
    const id=choices[Math.floor(this.random()*choices.length)]||current;
    this.danceUsed.add(id);this.danceFamilies.push(entries.get(id)?.baseDance);this.danceFamilies=this.danceFamilies.slice(-3);
    return id;
  }
  reaction({streakMs=0,keys=0,mood='neutral',isSeated=false}){
    if(mood==='angry')return isSeated?'sitLook':this.pick(['handsOnHips','hipRest','headtilt']);
    if(isSeated)return mood==='sad'?'sitSad':this.pick(['sitNod','sitLook','sitShift','sitCheer']);
    if(mood==='sad')return 'sad';
    if(mood==='confused'||mood==='thinking')return this.pick(['thinking','headtilt','look','look2']);
    if(streakMs>=12000&&keys>=65)return this.pick(['nod','nod2','raise2','blush']);
    return null;
  }
}
module.exports={catalog,entries,applause,standing,seated,featured,dances,MotionPolicy};
