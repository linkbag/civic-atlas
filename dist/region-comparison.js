import {compareWorldResults} from "./world-catalog.js";
import {localized,studioExport} from "./studio-core.js";
import {t} from "./locale-runtime.js";

export const initialRegions=["US:place:3651000","US:place:0644000"];
const layouts=["auto","overlay","panels","table"];
export function comparisonState(query,world){
 const p=new URLSearchParams(query),ids=p.has("r")?p.getAll("r"):initialRegions;
 return {regions:[...new Set(ids)].filter(id=>world.regionMap.has(id)).slice(0,8),
   expression:(p.get("e")||"population").slice(0,1000),name:(p.get("n")||"").slice(0,90),
   layout:layouts.includes(p.get("view"))?p.get("view"):"auto",indexed:p.get("scale")==="index",
   base:/^\d{4}$/.test(p.get("base"))?Number(p.get("base")):null,
   year:/^\d{4}$/.test(p.get("y"))?Number(p.get("y")):null,common:p.get("common")==="1",
   from:p.get("from")||"",to:p.get("to")||""};
}
export function comparisonLink(s){
 const p=new URLSearchParams();
 for(const id of s.regions.length?s.regions:[""])p.append("r",id);
 p.set("e",s.expression||"population");
 if(s.name)p.set("n",s.name);if(s.layout&&s.layout!=="auto")p.set("view",s.layout);
 if(s.indexed){p.set("scale","index");if(s.base)p.set("base",s.base)}
 if(s.year)p.set("y",s.year);if(s.common)p.set("common","1");
 if(s.from)p.set("from",s.from);if(s.to)p.set("to",s.to);
 return "#regions?"+p;
}
export function scopeLabel(g){
 const country=g.country==="US"?t("U.S.","美国"):t("China","中国");
 const level=g.municipality?t("province-level municipality","直辖市"):g.originalLevel==="supplemental"?t("reporting area","统计地区"):
   g.level==="state"?(g.country==="US"?t("state / district","州级辖区"):t("province-level region","省级地区")):
   g.level==="city"?(g.country==="US"?t("Census place","普查地"):t("city jurisdiction","城市辖区")):t("national","全国");
 return country+" · "+level;
}
export function comparisonDisplay(calc,s){
 const {series,years,common,ids}=calc;
 const active=series.filter(x=>x.rows.some(r=>Number.isFinite(r.value)));
 const mixed=new Set(active.map(x=>x.region.level)).size>1;
 const matched=active.length?compareWorldResults(active.map(x=>x.fields),ids,active.map(x=>x.unitKey),
   active.map(x=>x.rows),{allowMixedLevels:true}):calc.judgement;
 const displayShared=active.length>0&&matched.allowed;
 const sameNominalGDP=s.expression.trim()==="gdp"&&active.length===series.length&&series.every(x=>{
   const f=x.fields.gdp;return f?.canonical&&f.basis==="current"&&["USD","CNY","HKD","TWD","MOP"].includes(f.unit);
 });
 const maps=series.map(x=>new Map(x.rows.map(r=>[r.year,r])));
 // An index needs the same, positive base observation in every selected region.
 const bases=(displayShared||sameNominalGDP)?common.filter(y=>maps.every(m=>m.get(y)?.value>0)).sort((a,b)=>a-b):[];
 const base=bases.includes(s.base)?s.base:bases[0]??null;
 const indexed=s.indexed&&base!==null;
 const shared=indexed||displayShared;
 const overflowYears=new Set();
 const charts=series.map((x,i)=>({...x,unit:indexed?t("Index","指数"):x.unit,
   rows:x.rows.map(r=>{
     if(!indexed||!Number.isFinite(r.value))return r;
     const index=(r.value/maps[i].get(base).value)*100;
     if(Number.isFinite(index))return {...r,value:index};
     overflowYears.add(r.year);
     return {...r,value:null};
   })}));
 const commonShown=common.filter(y=>!overflowYears.has(y));
 const shown=s.common?commonShown:years;
 if(s.common){
   const selected=new Set(shown);
   for(const x of charts)x.rows=x.rows.filter(row=>selected.has(row.year));
 }
 const preferred=s.layout==="auto"?(active.length>4||!shared?"panels":"overlay"):s.layout;
 const layout=preferred==="overlay"&&!shared?"panels":preferred;
 const year=shown.includes(s.year)?s.year:commonShown[0]??shown[0]??null;
 const notes=[localized(matched,"reason")];
 if(mixed)notes.unshift(t("These jurisdictions have different administrative levels. A city may be part of a selected state or province. Totals describe each full jurisdiction.","所选辖区行政层级不同。城市可能位于所选州或省之内，总量反映各自完整辖区。"));
 if(active.length<series.length)notes.unshift(t("Some regions have no reported value for this measure in the selected period.","部分地区在所选时段没有该指标的数值。"));
 if(indexed&&sameNominalGDP&&!displayShared)notes.splice(notes.length-1,1,t("Each region’s current-price GDP is indexed in its own currency. Inflation affects these growth paths.","各地区使用本币现价 GDP 计算指数，增长轨迹受通胀影响。"));
 if(indexed&&s.base&&s.base!==base)notes.push(t("The requested base year is unavailable. Using ","所选基年不可用，当前基年为 ")+base+t(".","。"));
 if(overflowYears.size)notes.push(t("Index results beyond the numeric range appear as gaps. Original observations are available in the reported-values view.","超出数值范围的指数结果留空，原始观测可在原始数值视图中查看。"));
 return {layout,shared,indexed,canIndex:base!==null,base,bases,shown,year,maps,charts,notes,common:commonShown,decision:matched};
}
export function comparisonExport(calc,s,display){
 const raw=studioExport(calc.series,display.shown,s.expression,s.name,{reason:display.notes.join(" "),reasonZh:display.notes.join(" ")});
 const values=new Map(display.charts.flatMap(x=>x.rows.map(r=>[x.region.id+"|"+r.year,r.value])));
 return [raw[0].concat(["display_value","display_unit","index_base_year"]),
   ...raw.slice(1).map(row=>row.concat([values.get(row[0]+"|"+row[1])??null,display.indexed?"index":row[3],display.indexed?display.base:""]))];
}
