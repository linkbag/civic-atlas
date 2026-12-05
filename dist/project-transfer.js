import {t} from "./locale-runtime.js";

const format="civic-atlas-project/1";
export function projectRecipe(doc){
  return {format,title:doc.title,question:doc.question,notes:doc.notes,indicators:doc.cards.map(({label,analysis:a})=>
    ({label,expression:a.expression,regions:[...a.regions],from:a.from||"",to:a.to||"",common:a.common===true,sourceReleases:a.releases}))};
}
export function parseProjectRecipe(raw){
  const error=()=>Error(t("Choose a Civic Atlas project recipe with a title and up to 24 valid indicator definitions.","请选择带有标题且最多含 24 个有效指标定义的 Civic Atlas 项目配方。"));
  let r;try{r=JSON.parse(raw)}catch{throw error()}
  const string=(v,n,required=false)=>typeof v==="string"&&v.length<=n&&(!required||v.trim().length>0);
  if(!r||r.format!==format||!string(r.title,160,true)||!string(r.question,2500)||!string(r.notes,9000)||!Array.isArray(r.indicators)||r.indicators.length>24)throw error();
  const calculations=r.indicators.map(c=>{
    if(!c||!string(c.label,120,true)||!string(c.expression,1000,true)||!Array.isArray(c.regions)||!c.regions.length||c.regions.length>8||
        new Set(c.regions).size!==c.regions.length||c.regions.some(id=>!string(id,140,true)||!(/^(CN|US):/.test(id)))||
        typeof c.common!=="boolean"||[c.from,c.to].some(y=>typeof y!=="string"||!/^(\d{4})?$/.test(y))||(c.from&&c.to&&c.from>c.to))throw error();
    return {label:c.label,expression:c.expression,regions:c.regions,from:c.from,to:c.to,common:c.common};
  });
  return {patch:{title:r.title,question:r.question,notes:r.notes},calculations};
}
export function downloadProject(doc){
  const url=URL.createObjectURL(new Blob([JSON.stringify(projectRecipe(doc),null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download=doc.title.replace(/[^\p{L}\p{N} _.-]/gu,"").slice(0,95).trim()+".atlas-project.json";
  a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
}
