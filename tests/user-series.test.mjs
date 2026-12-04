import assert from "node:assert/strict";
import test from "node:test";
import {compileFormula,evaluateFormula} from "../dist/formula-engine.js";
import {importUserCsv,exportUserCsv,getUserSeries,getUserVariables,userSeriesRevision,removeUserSeries} from "../dist/user-series.js";

class MemoryStorage {
  constructor(){this.values=new Map();}
  get length(){return this.values.size;}
  key(i){return [...this.values.keys()][i]??null;}
  getItem(k){return this.values.get(k)??null;}
  setItem(k,v){this.values.set(k,String(v));}
  removeItem(k){this.values.delete(k);}
}
const us={id:"US:place:2507000",country:"US",level:"city",name:"Boston",boundary:"Census place"};
const cn={id:"CN:310000",country:"CN",level:"province",name:"Shanghai",municipality:true,boundary:"Municipality"};
const world={regions:[us,cn],regionMap:new Map([us,cn].map(r=>[r.id,r]))};
const meta={id:"metro_length",name:"Rail length",unit:"km",basis:"none",source:"Operator timetable",definition:"Operational track using the stated city boundary."};
const csv="region,year,value\r\n"+[us.id+",2023,0",us.id+",2024,12.7",cn.id+",2024,54.4",cn.id+",2023,"].join("\r\n");

test("compact import, scoped annual data and formula provenance roundtrip without model or network",async()=>{
  const storage=new MemoryStorage(),before=userSeriesRevision();
  const out=await importUserCsv(csv,world,meta,{storage});
  assert.deepEqual(out,{id:"user_metro_length",total:4});
  assert.ok(userSeriesRevision()>before);
  const [v]=getUserVariables(storage);assert.equal(v.userDefined,true);assert.equal(v.unit,"km");assert.equal(v.basis,"");
  const a=getUserSeries(us.id,v.id,world,storage),b=getUserSeries(cn.id,v.id,world,storage);
  assert.equal(a.level,"city");assert.equal(a.available,true);
  assert.deepEqual(a.points,[[2023,0],[2024,12.7]]);
  assert.deepEqual(b.points,[[2023,null],[2024,54.4]]);
  assert.equal(b.observations[0].reason,"Value missing in supplied data.");
  const expr=compileFormula("change(user_metro_length)",{[v.id]:v});
  const trend=evaluateFormula(expr,{[v.id]:a.observations},[2024]).rows[0];
  assert.equal(trend.value,12.7);
  assert.deepEqual(trend.evidence.map(e=>e.regionId),[us.id,us.id]);
  assert.equal(trend.evidence[0].sourceName,meta.source);assert.equal(trend.evidence[0].userProvided,true);
  assert.match(trend.evidence[0].sourceDefinition,/stated city boundary/);
  const fresh=new MemoryStorage();
  await importUserCsv(exportUserCsv(v.id,storage),world,{}, {storage:fresh});
  assert.deepEqual(getUserSeries(us.id,v.id,world,fresh).points,a.points);
  assert.deepEqual(getUserSeries(cn.id,v.id,world,fresh).points,b.points);
  await removeUserSeries(v.id,fresh);
  assert.equal(getUserSeries(us.id,v.id,world,fresh),null);
  assert.deepEqual(getUserSeries(us.id,v.id,world,storage).points,a.points);
});

test("RFC4180 quotes, BOM, Unicode, CRLF definitions and per-observation source links survive export",async()=>{
  const storage=new MemoryStorage(),csv='\uFEFFregion,year,value,definition,source,source_url,reason\r\n'+us.id+
    ',2025,2.5e1,"Measured over two\r\nregions","Department, ""Example""",https://example.gov/table-1,\r\n'+cn.id+
    ',2025,,"本市辖区","示例年鉴",https://example.gov/table-2,"未公开"';
  await importUserCsv(csv,world,meta,{storage});
  const a=getUserSeries(us.id,"user_metro_length",world,storage).observations[0];
  const b=getUserSeries(cn.id,"user_metro_length",world,storage).observations[0];
  assert.equal(a.value,25);assert.equal(a.evidence.sourceName,'Department, "Example"');
  assert.equal(a.evidence.sourceDefinition,"Measured over two\r\nregions");
  assert.equal(b.reason,"未公开");assert.equal(b.evidence.sourceUrl,"https://example.gov/table-2");
  const exported=exportUserCsv("user_metro_length",storage);
  assert.match(exported,/"Department, ""Example"""/);
  const fresh=new MemoryStorage();await importUserCsv(exported,world,{}, {storage:fresh});
  assert.equal(getUserSeries(us.id,"user_metro_length",world,fresh).observations[0].evidence.sourceDefinition,a.sourceDefinition);
});

test("rejects ambiguous input, duplicates, invalid values and unsafe provenance atomically",async()=>{
  const storage=new MemoryStorage();await importUserCsv(csv,world,meta,{storage});
  const prior=exportUserCsv("user_metro_length",storage);
  for(const [bad,defaults] of [
    ["region,year,value\n"+us.id+",2026,NaN",meta],
    ["region,year,value\n"+us.id+",2026,0x10",meta],
    ["region,year,value\n"+us.id+",2026,1e999",meta],
    ["region,year,value\n"+us.id+",2026-Q1,2",meta],
    ["region,year,value\n"+us.id+",2026,2\n"+us.id+",2026,3",meta],
    ["region,year,value\n"+us.id+",2026,2\nUNKNOWN,2026,2",meta],
    ["region,year,value,value\n"+us.id+",2026,2,2",meta],
    ["region,year,value\n"+us.id+',2026,"2"junk',meta],
    ["region,year,value,source_url\n"+us.id+",2026,1,javascript:unsafe",meta],
    ["region,year,value,source_url\n"+us.id+",2026,1,https://user:password@example.gov/data",meta],
    ["region,year,value\n"+us.id+',2026,"unfinished',meta],
    ["region,year,value,source\n"+us.id+",2026,1,",{...meta,source:""}],
    ["region,year,value\n"+us.id+",2026,1",{...meta,unit:""}],
    ["region,year,value\n"+us.id+",2026,1",{...meta,basis:""}],
    ["region,year,value\n"+us.id+",2026,1",{...meta,id:"bad(id)"}],
    ["region,year,value,id\n"+us.id+",2026,1,different",meta],
    [csv,meta],
  ]){
    await assert.rejects(importUserCsv(bad,world,defaults,{storage}));
    assert.equal(exportUserCsv("user_metro_length",storage),prior);
  }
  const changed="region,year,value\n"+us.id+",2025,15";
  assert.equal((await importUserCsv(changed,world,meta,{storage})).total,5);
  await assert.rejects(importUserCsv("region,year,value\n"+us.id+",2026,15000",world,{...meta,unit:"m"},{storage}));
  await importUserCsv(changed,world,{...meta,unit:"m"},{storage,replace:true});
  assert.equal(getUserVariables(storage)[0].unit,"m");
  assert.equal(getUserSeries(us.id,"user_metro_length",world,storage).annualCount,1);
  assert.equal(getUserSeries(cn.id,"user_metro_length",world,storage).available,false);
});

test("portable export escapes spreadsheet formulas as text without changing original labels or numeric signs",async()=>{
  const storage=new MemoryStorage(),fresh=new MemoryStorage();
  const values={...meta,name:"=literal name",definition:"'original",source:"@report",unit:"USD",basis:"chained 2017"};
  await importUserCsv("region,year,value\n"+us.id+",2025,-2",world,values,{storage});
  const out=exportUserCsv("user_metro_length",storage);
  assert.match(out,/"'=literal name"/);assert.match(out,/"''original"/);assert.match(out,/"'@report"/);assert.match(out,/"-2"/);
  await importUserCsv(out,world,{}, {storage:fresh});
  const expanded=getUserSeries(us.id,"user_metro_length",world,fresh);
  assert.equal(expanded.name,values.name);assert.equal(expanded.sourceDefinition,values.definition);
  assert.equal(expanded.observations[0].sourceName,values.source);assert.equal(expanded.basis,values.basis);
});

test("quota errors and an unrelated corrupt saved item preserve the user's other series",async()=>{
  const storage=new MemoryStorage();await importUserCsv(csv,world,meta,{storage});
  const before=exportUserCsv("user_metro_length",storage);
  storage.setItem("civic-atlas.world.input.v1.user_bad","{");
  storage.setItem("civic-atlas.world.input.v1.user_invalid",JSON.stringify({version:1,id:"user_invalid",name:"X",unit:"m",basis:"none",importedAt:"2025-01-01",rows:[null]}));
  assert.equal(getUserVariables(storage).length,1);
  storage.setItem=()=>{throw Error("Quota");};
  await assert.rejects(importUserCsv("region,year,value\n"+us.id+",2025,2",world,meta,{storage}),/browser storage/);
  assert.equal(exportUserCsv("user_metro_length",storage),before);
});
