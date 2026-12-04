import {test,before,after} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {data} from "../dist/data.js";
import {loadWorldCatalog} from "../dist/world-catalog.js";
import {answerAtlas,currentScope} from "../dist/workspace-assistant.js";
import {catalogSearch,readAtlasSeries,runAtlasCalculation,searchRegions} from "../dist/atlas-query.js";

const base="https://fixture.invalid/atlas/",orig=globalThis.fetch;
let world;
before(async()=>{
  globalThis.document={baseURI:base};
  globalThis.fetch=async input=>{
    const url=new URL(input,base);assert.equal(url.origin,"https://fixture.invalid");
    return new Response(await readFile(new URL("../dist/"+url.pathname.slice(7),import.meta.url)));
  };
  world=await loadWorldCatalog();
});
after(()=>{globalThis.fetch=orig;delete globalThis.document});
test("raw values, cross-country calculation and sources retain evidence",async()=>{
  const calculated=await answerAtlas(world,"Compare the natural increase in California and Guangdong in 2024",currentScope(world,"#world"));
  assert.equal(calculated.kind,"analysis");
  assert.deepEqual(calculated.observations.map(r=>[r.region,r.period,Math.round(r.value*1000)]).sort(),[["CN:广东","2024",3690],["US:state:06","2024",2847]]);
  assert.ok(calculated.observations.every(o=>o.inputs.length===2&&o.sourceUrl));
  const q=await answerAtlas(world,"核对广东2024年出生率",currentScope(world,"#china"));
  assert.equal(q.observations[0].value,8.89);
  const sources=await catalogSearch(world,{kind:"sources",query:"",country:"CN"});
  assert.ok(sources.matches.length>0&&sources.matches.every(s=>s.country==="CN"&&s.url));
});
test("Studio unsaved edits, US comparisons, explicit region and period are respected",async()=>{
  data.studioContext={expression:"population",regions:["CN:广东","US:state:06"],draft:true,from:"2021",to:"2022",common:true};
  const studio=currentScope(world,"#lab?e=older");
  assert.equal(studio.draft,true);
  const r=await answerAtlas(world,"Calculate the current formula.",studio);
  assert.equal(r.commonYears,2);assert.equal(r.observations.length,4);assert.equal(r.to,"2022");
  const us=currentScope(world,"#compare/household_income/state%3A06/state%3A48/2022");
  assert.deepEqual(us.regions,["US:state:06","US:state:48"]);assert.equal(us.period,"2022");
  const explicit=await answerAtlas(world,"birth rate in Guangdong in 2024",us);
  assert.equal(explicit.place,"Guangdong");assert.deepEqual(explicit.observations.map(v=>v.value),[8.89]);
});
test("search returns scoped matches, empty results, missing periods and ambiguous names",async()=>{
  assert.equal(searchRegions(world,"旧金山")[0].id,"US:place:0667000");
  const missing=await readAtlasSeries(world,{region_id:"CN:广东",indicator_id:"birth_rate",periods:["1850"]});
  assert.equal(missing.observations[0].value,null);assert.ok(missing.observations[0].gap);
  const ambiguity=await answerAtlas(world,"population in Springfield",currentScope(world,"#world"));
  assert.equal(ambiguity.kind,"directory");assert.ok(ambiguity.matches.length>=2);
  const found=await answerAtlas(world,"indicators: zzzzzzzzz",currentScope(world,"#china"));
  assert.equal(found.matches.length,0);
  await assert.rejects(()=>runAtlasCalculation(world,{expression:"gdp",regions:["XX:invalid"]}));
  await assert.rejects(()=>readAtlasSeries(world,{region_id:"CN:广东",indicator_id:"birth_rate",periods:["2024","invalid"]}));
});
test("local evidence keeps units separate, missing values and national scopes",async()=>{
  const args={regions:["US:state:06","CN:广东"],from:"2022",to:"2022"};
  const g=await runAtlasCalculation(world,{...args,expression:"gdp / population"});
  assert.equal(new Set(g.observations.map(x=>x.unit)).size,2);assert.ok(g.comparison);
  const zero=await runAtlasCalculation(world,{...args,expression:"population / (population - population)"});
  assert.ok(zero.observations.every(p=>p.value===null&&p.gap));
  const region=await answerAtlas(world,"regions: San Francisco",currentScope(world,"#china"));
  assert.equal(region.matches[0].id,"US:place:0667000");
});

test("manual commands honor typed arithmetic, postal abbreviations, and unknown jurisdictions",async()=>{
  const s=currentScope(world,"#world");
  const a=await answerAtlas(world,"gdp / population for CA and Guangdong in 2022",s);
  assert.equal(a.expression,"gdp / population");
  assert.deepEqual([...a.regions].sort(),["CN:广东","US:state:06"]);
  const b=await answerAtlas(world,"population in Atlantis",currentScope(world,"#china/"+encodeURIComponent("广东")));
  assert.equal(b.name,"regions");assert.deepEqual(b.matches,[]);
});
