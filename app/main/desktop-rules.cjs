const fs=require('node:fs');
const {isTaskCorrection}=require('./app-guides.cjs');
class DesktopRules {
  constructor(file){this.file=file;this.rules=[];try{this.rules=JSON.parse(fs.readFileSync(file,'utf8')).filter(r=>typeof r.app==='string'&&typeof r.rule==='string').slice(-24);}catch{}}
  learn(text,app=''){
    if(!isTaskCorrection(text)||!/(?:click|scroll|typ(?:e|ing)|input|field|color|colour|hex|hash ?tag|#|replace|select|button)/i.test(text))return;
    const scope=/vroid/i.test(text+' '+app)?'VRoid Studio':String(app).trim().slice(0,100);if(!scope)return;
    const rule=String(text).trim().slice(0,500);if(this.rules.some(r=>r.app===scope&&r.rule===rule))return;
    this.rules.push({app:scope,rule,source:'user correction'});this.rules=this.rules.slice(-24);if(this.file)fs.writeFileSync(this.file,JSON.stringify(this.rules,null,2));
  }
  forApp(app){return this.rules.filter(r=>/vroid/i.test(r.app)?/vroid/i.test(app):r.app.toLowerCase()===String(app).toLowerCase());}
}
module.exports={DesktopRules};
