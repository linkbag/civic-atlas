import test from "node:test";
import assert from "node:assert/strict";
import {formulaInputs} from "../dist/formula-engine.js";
import {calculateStudioSeries, studioExport} from "../dist/formula-studio.js";

const ca = {id:"US:state:06",country:"US",level:"state",name:"California",nameZh:"加州"};
const gd = {id:"CN:广东",country:"CN",level:"state",name:"Guangdong",nameZh:"广东"};
const field = (region,id,unit,values,settings={}) => {
  const {nativeId=id,userDefined=false,release=null,sourceDefinition="Annual totals",basis=""} = settings;
  const observations = values.map(([year,value]) => ({year,value,sourceDefinition,
    reason:value===null?"Publisher withheld this observation.":"",
    evidence:{sourceName:"Survey",sourceDefinition,year,release,nativeId,regionId:region.id}}));
  return {id,nativeId,unit,region,regionId:region.id,userDefined,release,sourceDefinition,basis,
    country:region.country,canonical:!userDefined,caveat:"Compare reporting boundaries.",caveatZh:"核对统计边界。",
    available:values.length>0,hasValues:values.some(([,v])=>v!==null),observations,annualCount:observations.length,
    unavailableReason:!values.length?"Missing for this jurisdiction.":""};
};
const receipts = (result,expression) => {
  const [header,...rows] = studioExport(result.series,result.years,expression,"Test indicator",result.judgement);
  return rows.map(row=>Object.fromEntries(header.map((key,i)=>[key,row[i]])));
};

test("catalog dependencies match the grammar for signed exponents and functions", () => {
  assert.deepEqual(formulaInputs("1.e2 * x + 2e-3 * lag(y,1) - x"),["x","y"]);
  assert.throws(()=>formulaInputs("unknown(x)"),{code:"unknown_function"});
});

test("cross-currency growth uses only common output years, retains calendar gaps and boundary caveats", () => {
  const groups = [{gdp:field(ca,"gdp","USD",[[2020,100],[2021,110],[2022,120]])},
    {gdp:field(gd,"gdp","CNY",[[2021,80],[2022,84]])}];
  const r = calculateStudioSeries("pct_change(gdp)",groups,[ca,gd],2020,2023);
  assert.deepEqual(r.years,[2023,2022,2021,2020]);
  assert.deepEqual(r.common,[2022]);
  assert.equal(r.judgement.level,"qualified");
  assert.match(r.judgement.reason,/boundaries/);
  assert.deepEqual(r.judgement.commonYears,[2022]);
  assert.equal(r.series[1].rows.find(p=>p.year===2022).value,5);
  const missing = r.series[1].rows.find(p=>p.year===2021);
  assert.equal(missing.value,null);
  assert.equal(missing.evidence.find(e=>e.year===2020).missingReason,missing.reason);
  const levels = calculateStudioSeries("gdp",groups,[ca,gd]);
  assert.equal(levels.judgement.allowed,false);
  assert.deepEqual(levels.series.map(s=>s.unit),["USD","CNY"]);
  const cropped = calculateStudioSeries("pct_change(gdp)",groups,[ca,gd],2020,2021);
  assert.equal(cropped.judgement.allowed,false);
  assert.deepEqual(cropped.common,[]);
});

test("entirely missing geographies retain actionable evidence across the selected grid", () => {
  const noArea = field(gd,"area","km²",[]), published = field(ca,"area","km²",[[2022,null]],{release:"r2"});
  const r = calculateStudioSeries("area",[{area:published},{area:noArea}],[ca,gd],2021,2022);
  assert.deepEqual(r.series[1].rows.map(p=>p.year),[2021,2022]);
  assert.equal(r.series[1].rows[1].reason,noArea.unavailableReason);
  assert.equal(r.series[1].rows[1].evidence[0].missingReason,noArea.unavailableReason);
  assert.equal(r.series[0].rows[1].evidence[0].missingReason,"Publisher withheld this observation.");
  assert.deepEqual(calculateStudioSeries("area",[{area:noArea}],[gd]).years,[]);
  assert.throws(()=>calculateStudioSeries("area",[{area:noArea}],[gd],2025,2023),/year range/);
  assert.throws(()=>calculateStudioSeries("area",[{area:noArea}],[gd],1800,2200),/400/);
  assert.throws(()=>calculateStudioSeries("area",[],[]),/region/);
});

test("CSV attributes only referenced releases and distinguishes browser, local, and mixed inputs", () => {
  const published = field(ca,"gdp","USD",[[2022,200],[2023,null]],{release:"published-abc",basis:"current"});
  const imported = field(ca,"user_area","km²",[[2022,5],[2023,8]],{userDefined:true});
  const privateAcquired = field(ca,"households","households",[[2022,5]],{nativeId:"private_acs_b_001"});
  const expr = "gdp / user_area";
  const mixed = calculateStudioSeries(expr,[{gdp:published,user_area:imported}],[ca],2021,2023);
  const exported = receipts(mixed,expr);
  const current = exported.find(row=>row.year===2022);
  assert.equal(current.value,40);
  assert.equal(current.source_scope,"mixed");
  assert.equal(current.releases,"published-abc");
  const origins = JSON.parse(current.input_origins_json);
  assert.deepEqual(origins.gdp.releases,["published-abc"]);
  assert.equal(origins.user_area.scope,"user_import");
  assert.deepEqual(origins.user_area.releases,[]);
  assert.equal(exported.find(row=>row.year===2021).releases,"");
  assert.equal(exported.find(row=>row.year===2023).reason,"Publisher withheld this observation.");
  const raw = JSON.parse(current.evidence_json);
  assert.deepEqual(raw.map(e=>[e.variable,e.inputValue]),[["gdp",200],["user_area",5]]);
  for(const [id,source,scope] of [["user_area",imported,"user_import"],["households",privateAcquired,"private_acquisition"]]){
    const first = receipts(calculateStudioSeries(id,[{[id]:source}],[ca]),id)[0];
    assert.equal(first.releases,"");
    assert.equal(first.source_scope,scope);
  }
});

test("conflicting imported definitions block shared charts and asymmetric unit errors preserve valid regions", () => {
  const groups = [ca,gd].map((g,i)=>({gdp:field(g,"gdp",i?"CNY":"USD",[[2022,100]]),
    user_offset:field(g,"user_offset","USD",[[2022,10]],{userDefined:true,sourceDefinition:i?"Central districts":"Entire jurisdiction"})}));
  const diff = calculateStudioSeries("user_offset",groups,[ca,gd]);
  assert.equal(diff.judgement.allowed,false);
  assert.match(diff.judgement.reason,/definitions differ/);
  const partial = calculateStudioSeries("gdp + user_offset",groups,[ca,gd]);
  assert.equal(partial.series[0].rows[0].value,110);
  assert.equal(partial.series[1].rows[0].value,null);
  assert.equal(partial.series[1].rows[0].reasonCode,"unit_mismatch");
  assert.equal(partial.judgement.allowed,false);
  assert.throws(()=>calculateStudioSeries("gdp + user_offset",[groups[1]],[gd]),{code:"unit_mismatch"});
});

test("comparison indexes require positive bases and preserve original finite readings at display overflow",async()=>{
 const {comparisonDisplay}=await import("../dist/region-comparison.js");
 const fields=[ca,gd].map(g=>({x:field(g,"x","people",[[2020,0],[2021,1],[2022,Number.MAX_VALUE]])}));
 const result=calculateStudioSeries("x",fields,[ca,gd]);
 const display=comparisonDisplay(result,{expression:"x",indexed:true,base:2021,common:true,layout:"overlay"});
 assert(!display.bases.includes(2020));assert.equal(display.base,2021);assert(!display.shown.includes(2022));
 assert.equal(display.maps[0].get(2022).value,Number.MAX_VALUE);
 assert(display.notes.some(n=>n.includes("numeric range")));
 const all=comparisonDisplay(result,{expression:"x",indexed:true,base:2020,common:false,layout:"overlay"});
 assert.equal(all.base,2021);assert.equal(all.charts[0].rows.find(r=>r.year===2022).value,null);
});
