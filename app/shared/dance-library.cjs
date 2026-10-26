// Nine actual pose treatments per authored routine: 13 clips become 117 variations.
const styles=[
  {suffix:'',label:'',upper:1,lower:1,mirror:false,phase:0,energyShift:0},
  {suffix:'mirror',label:'Mirrored',upper:1,lower:1,mirror:true,phase:0,energyShift:0},
  {suffix:'soft',label:'Soft Flow',upper:.68,lower:.96,mirror:false,phase:.25,energyShift:-.12},
  {suffix:'softMirror',label:'Mirrored Flow',upper:.68,lower:.96,mirror:true,phase:.25,energyShift:-.12},
  {suffix:'arms',label:'Arm Accents',upper:1.14,lower:1,mirror:false,phase:.5,energyShift:.08},
  {suffix:'armsMirror',label:'Mirrored Accents',upper:1.14,lower:1,mirror:true,phase:.5,energyShift:.08},
  {suffix:'groove',label:'Low Groove',upper:.83,lower:.94,mirror:false,phase:.5,energyShift:-.06},
  {suffix:'grooveMirror',label:'Mirrored Groove',upper:.83,lower:.94,mirror:true,phase:.5,energyShift:-.06},
  {suffix:'rebound',label:'Rebound',upper:1.07,lower:1.03,mirror:false,phase:.75,energyShift:.04}
];
function expandDances(catalog){
  return catalog.flatMap(item=>!item.dance?[item]:item.source==='mmd'?[{...item,baseDance:item.id}]:styles.map(style=>({...item,
    id:item.id+(style.suffix?'_'+style.suffix:''),baseDance:item.id,
    label:style.label?`${item.label} · ${style.label}`:item.label,
    energy:Math.max(.1,Math.min(1,item.energy+style.energyShift)),variation:style
  })));
}
module.exports={expandDances};
