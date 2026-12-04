import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {loadWorldCatalog,loadWorldSeries,loadRegionVariables,listRegionVariables,compareWorldSeries,compareWorldInputs,compareWorldResults} from "../dist/world-catalog.js";
import {compileFormula,evaluateFormula} from "../dist/formula-engine.js";
import {importUserCsv} from "../dist/user-series.js";

const base = "http://127.0.0.1:8080/atlas/", assets=fileURLToPath(new URL("../dist/",import.meta.url));
const originalFetch=globalThis.fetch, originalDoc=globalThis.document;
before(()=>{
  globalThis.document={baseURI:base};
  globalThis.fetch=async path=>{
    const url=new URL(path,base);
    if(url.origin!==new URL(base).origin)throw Error("Unexpected remote request");
    const relative=decodeURIComponent(url.pathname).replace(/^\/atlas\//,"");
    const b=await readFile(resolve(assets,relative));
    return new Response(b,{status:200,headers:{"Content-Type":"application/json"}});
  };
});
after(()=>{globalThis.fetch=originalFetch;globalThis.document=originalDoc;});
const get=loadWorldSeries;

test("resolves source-backed US and China concepts in the same catalog",async()=>{
  const w=await loadWorldCatalog();
  assert(w.regionMap.has("US:state:06")&&w.regionMap.has("CN:广东")&&w.regionMap.has("CN:广州"));
  assert.equal(w.regionMap.get("CN:香港").level,"state");
  assert.equal(w.regionMap.get("CN:北京").municipality,true);
  const guangdong=await loadRegionVariables("CN:广东",["gdp","population","birth_rate","death_rate","real_gdp_growth"]);
  for(const s of Object.values(guangdong)){
    assert(s.available,s.id);
    const r=s.observations.find(r=>r.year===2023);
    assert(Number.isFinite(r.value),s.id);
    assert(r.sourceUrl.startsWith("https://")||r.sourceUrl.startsWith("http://"));
    assert.match(r.sha256,/^[a-f0-9]{64}$/);
    assert.equal(r.evidence.observationId,r.observationId);
  }
  for(const [id,scale,unit] of [["gdp",1e8,"CNY"],["population",1e4,"people"]]){
    const s=guangdong[id],r=s.observations.find(r=>r.value!==null);
    assert.equal(s.unit,unit); assert.equal(r.value,r.originalValue*scale);
  }
  const growth=guangdong.real_gdp_growth.observations.find(r=>r.value!==null);
  assert(Math.abs(growth.value-(growth.originalValue-100))<1e-10);
  assert.equal(guangdong.gdp.observations.find(r=>r.year===2025).value,14584680000000);
});
test("currency, input availability, harmonized rates and city boundaries govern comparisons",async()=>{
  const [us,cn]=await Promise.all(["US:state:06","CN:广东"].map(g=>get(g,"gdp")));
  assert(!compareWorldSeries([us,cn]).allowed);
  const ratios=await compareWorldInputs(["US:state:06","CN:广东"],["gdp","population"],["USD/person","CNY/person"]);
  assert.equal(ratios.level,"incompatible");
  const growth=await compareWorldInputs(["US:state:06","CN:广东"],["gdp"],["%","%"]);
  assert.equal(growth.level,"qualified");
  const pop=await Promise.all(["US:place:3651000","CN:广州"].map(g=>get(g,"population")));
  const compare=compareWorldSeries(pop);assert.equal(compare.level,"qualified");assert(compare.commonYears.includes(2023));
  assert.equal((await get("US:place:3651000","gdp")).available,false);
  assert.equal((await get("CN:台湾","population")).available,false,"Household registration excluded from resident population");
  assert.equal((await get("CN:佛山","urban_area_km2")).available,false,"Municipal land must not proxy built-up footprint");
  assert.equal((await get("CN:广东","net_international_migration")).available,false);
  const q=await get("CN:广东","marriage_registrations"),r=q.observations.find(r=>r.value!==null);
  assert.equal(q.unit,"pairs");assert.equal(r.value,r.originalValue*10000);
});
test("native subannual series remain browsable and keep original frequency",async()=>{
  const w=await loadWorldCatalog();
  const variables=await listRegionVariables("CN:三亚");
  const sub=variables.find(m=>m.periodCount>0&&m.annualCount===0);
  assert(sub);assert(w.variableMap.has(sub.id));
  const s=await get("CN:三亚",sub.id);
  assert(s.records.length>0);assert.equal(s.observations.length,0);
  assert(!compareWorldSeries([s]).allowed);
});
test("flagged Chinese aggregates stay visible but cannot feed a calculation",async()=>{
  const m=(await listRegionVariables("CN:广东")).find(x=>x.nameZh==="地方政府债券偿还本金"&&x.description.includes("财政部12月月报"));
  assert(m);
  const s=await get("CN:广东",m.id);
  const r=s.records.find(r=>r.status==="原表合计不符");
  assert(r);assert(Number.isFinite(r.value));
  const o=s.observations.find(o=>o.year===r.year);
  assert.equal(o.value,null);assert.match(o.reason,/reconcile/);assert.equal(o.evidence.originalValue*s.scale,r.value);
});
test("annual gaps and evidence survive without rounding or forward filling",async()=>{
  const s=await get("US:state:06","population"),gap=s.observations.find(r=>r.year===2020);
  assert.equal(gap.value,null);assert(gap.reason.includes("2020"));
  const r=s.observations.find(r=>r.year===2023);
  assert.equal(r.value,r.evidence.originalValue);assert(r.sourceUrl.endsWith("ACSDT1Y2023.B01003"));
  assert.equal(compareWorldSeries([s,{...s,observations:[{year:1700,value:1}],annualCount:1}]).allowed,false);
  await assert.rejects(()=>get("US:state:999","population"),/Unknown atlas region/);
  await assert.rejects(()=>get("CN:广东","__proto__"),/Unknown atlas variable/);
});

test("two real cohorts use evaluated common years including single-year and zero-year selections",async()=>{
  const ids=["population"],fields=await Promise.all(["US:place:3651000","CN:广州"].map(r=>loadRegionVariables(r,ids)));
  const outputs=fields.map(f=>evaluateFormula(compileFormula("pct_change(population)",f),{population:f.population.observations}));
  const keys=outputs.map(s=>s.unitKey), only2023=outputs.map(s=>s.rows.filter(r=>r.year===2023));
  const one=compareWorldResults(fields,ids,keys,only2023);
  assert.equal(one.level,"qualified");assert.deepEqual(one.commonYears,[2023]);
  const none=compareWorldResults(fields,ids,keys,[only2023[0],outputs[1].rows.filter(r=>r.year===2017)]);
  assert.equal(none.allowed,false);assert.match(none.reason,/no common year/i);
  const empty=compareWorldResults(fields,ids,keys,[[],[]]);
  assert.equal(empty.level,"incompatible");
});
test("Guangdong marriage and birth example uses the prior resident denominator and five annual pairs",async()=>{
  const ids=["marriage_registrations","population","birth_rate"];
  const f=await loadRegionVariables("CN:广东",ids);
  const input=Object.fromEntries(ids.map(k=>[k,f[k].observations]));
  const val=(k,y)=>input[k].find(o=>o.year===y).value;
  const calc=expr=>evaluateFormula(compileFormula(expr,f),input).rows;
  const lag=calc("lag(marriage_registrations / population * 1000, 1)");
  assert.equal(lag.find(r=>r.year===2024).value,val("marriage_registrations",2023)/val("population",2023)*1000);
  const correlations=calc("rolling_corr(lag(marriage_registrations / population * 1000, 1), birth_rate,5)");
  const five=[2020,2021,2022,2023,2024];
  const xs=five.map(y=>val("marriage_registrations",y-1)/val("population",y-1)*1000),ys=five.map(y=>val("birth_rate",y));
  const centered=a=>a.map(v=>v-a.reduce((s,n)=>s+n,0)/a.length),x=centered(xs),y=centered(ys);
  const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0);
  const expected=dot(x,y)/Math.sqrt(dot(x,x)*dot(y,y));
  const actual=correlations.find(r=>r.year===2024);
  assert(Math.abs(actual.value-expected)<1e-10);assert.equal(actual.evidence.length,15);
  assert.equal(correlations.find(r=>r.year===2025).value,null);
});
test("manual data refreshes an open catalog, preserves baseline formulas and qualifies shared axes",async()=>{
  const values=new Map();
  const storage={get length(){return values.size},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:storage});
  try{
    const w=await loadWorldCatalog(),rids=["US:state:06","CN:广东"],vids=["population","user_area"];
    const headers="region,year,value,definition,source,source_url";
    const defaults={id:"area",name:"Area",unit:"km²",basis:"none"};
    const body=definition=>headers+"\nUS:state:06,2023,100,Same tested footprint,QA,https://example.org/us\nCN:广东,2023,200,"+definition+",QA,https://example.org/cn";
    assert.equal(w.variableMap.has("user_area"),false);
    await importUserCsv(body("Same tested footprint"),w,defaults);
    assert(w.variableMap.has("user_area"));assert(w.variables.some(m=>m.id==="user_area"));
    const fields=await Promise.all(rids.map(g=>loadRegionVariables(g,vids)));
    const out=fields.map(f=>evaluateFormula(compileFormula("population / user_area",f),{population:f.population.observations,user_area:f.user_area.observations}));
    const evalResult=()=>compareWorldResults(fields,vids,out.map(s=>s.unitKey),out.map(s=>s.rows));
    const compare=evalResult();assert.equal(compare.level,"qualified");assert.deepEqual(compare.commonYears,[2023]);
    assert.match(compare.reason,/denominator/);
    assert.equal(fields[0].user_area.observations[0].evidence.sourceUrl,"https://example.org/us");
    assert((await listRegionVariables(rids[0])).some(m=>m.id==="user_area"));
    await importUserCsv(body("Unmatched registration footprint"),w,defaults,{replace:true});
    const mismatch=await compareWorldInputs(rids,vids,out.map(s=>s.unitKey));
    assert.equal(mismatch.allowed,false);assert.match(mismatch.reason,/definitions differ/);
    const mixed=await compareWorldInputs(["US:place:3651000","CN:广东"],["population"],["people","people"]);
    assert.equal(mixed.allowed,false);
  }finally{
    if(descriptor)Object.defineProperty(globalThis,"localStorage",descriptor);
    else delete globalThis.localStorage;
  }
});

import {calculateStudioSeries} from "../dist/studio-core.js";
import {comparisonState,comparisonLink,comparisonDisplay,comparisonExport} from "../dist/region-comparison.js";
async function comparisonCase(regions,expression="population",options={}){
 const w=await loadWorldCatalog(),groups=await Promise.all(regions.map(id=>loadRegionVariables(id,[expression])));
 const state={...comparisonState("",w),regions,expression,...options};
 const calc=calculateStudioSeries(expression,groups,regions.map(id=>w.regionMap.get(id)),state.from,state.to);
 return {calc,state,display:comparisonDisplay(calc,state)};
}
test("city-to-state levels can be plotted with boundary notes and the original Studio rules remain strict",async()=>{
 const {calc,display}=await comparisonCase(["US:place:0667000","US:state:06"]);
 assert.equal(calc.judgement.allowed,false);assert.equal(display.layout,"overlay");
 assert.match(display.notes.join(" "),/part of a selected state/);
 assert(!display.notes.join(" ").includes("Supplemental"));
 assert.equal(display.maps[0].get(2025).value,826079);
});
test("cross-country levels, a shared index base and CSV trace to annual source evidence",async()=>{
 const regionIds=["US:place:3651000","CN:广州"];
 const {display,calc,state}=await comparisonCase(regionIds,"population",{layout:"table",indexed:true,base:2019,common:true});
 assert.equal(display.shared,true);assert.equal(display.base,2019);assert.equal(display.shown.length,5);
 assert.equal(display.shown.includes(2020),false);
 for(const s of display.charts)assert.equal(s.rows.find(p=>p.year===2019).value,100);
 const [header,...rows]=comparisonExport(calc,state,display);
 const r=rows.find(row=>row[0]==="CN:广州"&&row[1]===2024);
 assert.equal(r[2],18978000);assert.equal(r[header.indexOf("index_base_year")],2019);
 assert.ok(r[header.indexOf("display_value")]>100);assert.match(r[header.indexOf("evidence_json")],/https:/);
 const w=await loadWorldCatalog();assert.deepEqual(comparisonState(comparisonLink(state).split("?")[1],w),state);
});
test("local-currency GDP levels are split and explicitly rebased growth can share an axis",async()=>{
 const {calc,state,display}=await comparisonCase(["US:state:06","CN:广东"],"gdp",{layout:"overlay"});
 assert.equal(display.layout,"panels");assert.equal(display.shared,false);assert.equal(display.canIndex,true);
 const index=comparisonDisplay(calc,{...state,indexed:true});
 assert.equal(index.shared,true);assert.equal(index.layout,"overlay");assert.match(index.notes.join(" "),/own currency/);
});
test("no shared year, unavailable measures and invalid selection links keep missing values explicit",async()=>{
 const sparse=await comparisonCase(["US:state:06","CN:广东"],"net_international_migration",{indexed:true,common:true});
 assert.deepEqual(sparse.display.shown,[]);assert.equal(sparse.display.canIndex,false);
 const {calc,state}=await comparisonCase(["US:state:06","US:state:48"],"population",{from:"2100",to:"2101"});
 assert.deepEqual(comparisonDisplay(calc,state).common,[]);assert.equal(comparisonDisplay(calc,state).shared,false);
 const w=await loadWorldCatalog(),ids=w.regions.slice(0,12).map(g=>g.id);
 const params=new URLSearchParams([["r","unknown"],["r",ids[0]],...ids.map(id=>["r",id]),["view","bogus"]]);
 const valid=comparisonState(params,w);assert.equal(valid.regions.length,8);assert.equal(valid.layout,"auto");
 assert.deepEqual(comparisonState("r=",w).regions,[]);
});
