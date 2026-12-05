import {aliases,normalize} from "./geography.js";
import {geoSearchTerms} from "./locale-catalog.js";
import {formulaInputs} from "./formula-engine.js";
import {loadRegionVariables,loadWorldSeries,listRegionVariables} from "./world-catalog.js";
import {calculateStudioSeries,studioLink} from "./studio-core.js";

const countryOk=(r,c)=>!c||r.country===c||r.country==="both";
export function regionTerms(g) {
 const local=g.country==="US"?[g.officialName,g.abbr,...(aliases[g.nativeId]||[]),...geoSearchTerms({...g,id:g.nativeId})]:[];
 return [...new Set([g.id,g.nativeId,g.name,g.nameZh,g.name?.split(", ")[0],...local].filter(Boolean).map(normalize))];
}
function score(query,terms,fullQuery=false){
 const q=normalize(query);
 if(!q)return 1;
 const words=terms.filter(Boolean).map(normalize);
 if(words.includes(q))return 1000;
 if(words.some(w=>w.startsWith(q)))return 300;
 if(words.some(w=>w.includes(q)))return 160;
 const tokens=q.split(/\s+/).filter(Boolean);
 if(fullQuery)return tokens.every(token=>words.some(w=>w.split(" ").some(part=>part.startsWith(token))))?110:0;
 const hits=tokens.filter(token=>words.some(w=>w.split(" ").includes(token))).length;
 return hits ? 90*hits/tokens.length : 0;
}
export function searchRegions(world,query="",country="",limit=16){
 return world.regions.filter(g=>countryOk(g,country)).map(g=>[g,score(query,regionTerms(g))])
   .filter(([,s])=>s>0).sort((a,b)=>b[1]-a[1]||a[0].name.localeCompare(b[0].name)).slice(0,limit).map(([g])=>g);
}
export function searchMeasures(variables,query="",country="",limit=32,{fullQuery=false}={}){
 const q=normalize(query);
 return variables.filter(v=>v.userDefined||countryOk(v,country)).map(v=>{
   const primary=score(query,[v.id,v.name,v.nameZh,v.nativeId],fullQuery);
   const definitions=[v.category,v.description,v.descriptionZh,v.sourceDefinition];
   const detail=fullQuery&&q.includes(" ")
     ?(definitions.some(d=>normalize(d).includes(q))?160:0)
     :score(query,definitions,fullQuery);
   return [v,Math.max(primary,detail*.28)+(primary||detail? (v.canonical?9:v.userDefined?6:0):0)];
 }).filter(([,s])=>s>0).sort((a,b)=>b[1]-a[1]||a[0].name.localeCompare(b[0].name)).slice(0,limit).map(([v])=>v);
}
const regionLink=g=>g.country==="CN"?"#china/"+encodeURIComponent(g.nativeId):"#profile/"+encodeURIComponent(g.nativeId);
function sourceSummary(e){
 return {variable:e.variable,year:e.year??e.period,value:e.inputValue??e.originalValue,unit:e.inputUnit??e.originalUnit,
    originalValue:e.originalValue,originalUnit:e.originalUnit,sourceName:e.sourceName,sourceUrl:e.sourceUrl,observationId:e.observationId,
    sha256:e.sha256,release:e.release,moe:e.moe,ci95:e.ci95,missingReason:e.missingReason,userProvided:e.userProvided};
}
export async function catalogSearch(world,args){
 const {kind,query="",country="",region_id=""}=args;
 if(typeof query!=="string"||query.length>180||!["","US","CN"].includes(country))throw Error("Invalid catalog search.");
 const region=region_id?world.regionMap.get(region_id):null;
 if(region_id&&!region)throw Error("Choose a valid regional ID from the atlas catalog.");
 let matches=[],url="#world";
 if(kind==="regions"){
   matches=searchRegions(world,query,country).map(g=>({id:g.id,name:g.name,nameZh:g.nameZh,scope:g.boundary,atlasUrl:regionLink(g)}));
 }else if(kind==="indicators"){
   const candidates=region?await listRegionVariables(region_id):world.variables;
   matches=searchMeasures(candidates,query,country,24).map(v=>({id:v.id,name:v.name,nameZh:v.nameZh,unit:v.unit,
     definition:(v.sourceDefinition||v.description||"").slice(0,230),country:v.country,annualCount:v.annualCount,first:v.firstPeriod,last:v.lastPeriod}));
   url=region?regionLink(region):"#lab";
 }else if(kind==="sources"){
   const us=Object.values(world.us.sources).map(s=>({id:s.id,name:s.name,agency:s.agency,url:s.url,country:"US"}));
   const cn=Object.entries(world.china.sources).map(([id,s])=>({id,name:s.title||s.publisher,agency:s.publisher,url:s.url,country:"CN"}));
   matches=[...us,...cn].filter(s=>countryOk(s,country)).map(s=>[s,score(query,[s.name,s.agency,s.id,s.url])])
     .filter(([,s])=>s>0).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([s])=>s);
   url=country==="CN"?"#china-sources":"#sources";
 }else throw Error("Choose regions, indicators or sources.");
 return {kind:"directory",name:kind,scope:"atlas",matches,atlasUrl:url};
}
export async function readAtlasSeries(world,{region_id,indicator_id,periods}){
 const region=world.regionMap.get(region_id);
 if(!region||!world.variableMap.has(indicator_id))throw Error("Find a matching region and indicator first.");
 if(periods!==undefined&&(!Array.isArray(periods)||periods.length>18||periods.some(p=>typeof p!=="string"||!/^\d{4}(?:[-/年].{1,16})?$/.test(p))))throw Error("Choose up to 18 valid source periods.");
 const s=await loadWorldSeries(region_id,indicator_id);
 const map=new Map(s.records.map(r=>[r.period,r])),selected=periods?.length?periods:s.records.slice(-8).map(r=>r.period);
 const observations=selected.map(period=>{const r=map.get(period);return {period,place:region.name,value:r?.value??null,unit:s.unit,sourceUrl:r?.sourceUrl,sourceName:r?.sourceName,
   originalUnit:r?.originalUnit,originalValue:r?.originalValue,sha256:r?.sha256,moe:r?.moe,ci95:r?.ci95,observationId:r?.observationId,
   status:r?.status,sourceDefinition:r?.sourceDefinition, gap:r?.reason||(!r?"No published observation in this period.":""),note:r?.note};});
 return {kind:"series",scope:"atlas",region:region_id,metric:indicator_id,name:s.name,place:region.name,unit:s.unit,basis:s.sourceDefinition||s.description,
   note:s.available?s.caveat:s.reason,observations,sourceUrl:observations.find(r=>r.sourceUrl)?.sourceUrl,releases:world.releases,
   atlasUrl:s.userDefined?studioLink({expression:indicator_id,regions:[region_id]}):!s.nativeId?regionLink(region):
     region.country==="CN"?"#china/"+encodeURIComponent(region.nativeId)+"/"+encodeURIComponent(s.nativeId):
     "#indicator/"+encodeURIComponent(s.nativeId)+"/"+encodeURIComponent(region.nativeId)};
}
export async function runAtlasCalculation(world,args){
 const {expression,regions,from="",to="",common=false,name=""}=args;
 if(typeof expression!=="string"||!expression.trim()||expression.length>1000||!Array.isArray(regions)||regions.length<1||regions.length>8||
    new Set(regions).size!==regions.length||regions.some(r=>!world.regionMap.has(r))||typeof common!=="boolean"||typeof name!=="string")throw Error("Provide one expression and 1–8 distinct atlas regions.");
 const ids=formulaInputs(expression);
 if(!ids.length||ids.some(id=>!world.variableMap.has(id)))throw Error("Choose exact input IDs from the atlas catalog.");
 const groups=await Promise.all(regions.map(id=>loadRegionVariables(id,ids)));
 const result=calculateStudioSeries(expression,groups,regions.map(id=>world.regionMap.get(id)),from,to);
 const years=common?result.common:result.years;
 // Include the latest common year even if one jurisdiction has a newer release.
 const recentValues=result.series.map(s=>s.rows.findLast(row=>Number.isFinite(row.value))?.year).filter(Number.isInteger);
 const sample=[...new Set([...years.slice(0,5),...result.common.slice(0,1),...(common?[]:recentValues)])].sort((a,b)=>b-a);
 const observations=result.series.flatMap(s=>sample.map(year=>{
   const row=s.rows.find(p=>p.year===year);const inputs=(row?.evidence||[]).map(sourceSummary);
   return {place:s.region.name,region:s.region.id,period:String(year),value:row?.value??null,unit:s.unit,gap:row?.reason||"",
     sourceUrl:inputs.find(v=>v.sourceUrl)?.sourceUrl,inputs:inputs.slice(0,6),inputCount:inputs.length};
 }));
 const sources=[...new Map(observations.flatMap(r=>r.inputs).filter(s=>s.sourceUrl).map(s=>[s.sourceUrl,{url:s.sourceUrl,name:s.sourceName}])).values()];
 return {kind:"analysis",scope:"atlas",name:name.slice(0,90)||expression,expression,regions,common,inputs:ids,observations,sources,
   definitions:result.series.flatMap(s=>Object.values(s.fields).map(f=>({region:s.region.id,id:f.id,unit:f.unit,available:f.hasValues,definition:f.sourceDefinition||f.reason||f.description}))),
   comparison:result.judgement.reason,comparisonZh:result.judgement.reasonZh,commonYears:result.common.length,latestCommon:result.common[0]??null,
   from:from||null,to:to||null,periodCount:years.length,releases:world.releases,atlasUrl:studioLink({regions,expression,from,to,common,name})};
}
