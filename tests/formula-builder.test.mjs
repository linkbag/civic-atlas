import assert from "node:assert/strict";
import test from "node:test";
import {formulaInputs,compileFormula} from "../dist/formula-engine.js";
import {presets} from "../dist/studio-core.js";
import {formulaParts,functionCall,makeFunction,findInputs,transforms} from "../dist/formula-parts.js";

test("every preset can open and round-trip through the visual editor",()=>{
  for(const [name,,expression] of presets){
    const {parts,depth,holes}=formulaParts(expression);
    assert.deepEqual([depth,holes.length],[0,0],name);
    assert.deepEqual([...new Set(parts.filter(p=>p.kind==="measure").map(p=>p.text))],formulaInputs(expression),name);
    for(const p of parts)assert.equal(expression.slice(p.start,p.end),p.text,name);
  }
});

test("editable spans preserve scientific notation, whitespace, nested calls and unary signs",()=>{
  const expression="  lag( (population + user_region2) / - 2.5e-3, +1 ) ";
  const {parts,depth,holes}=formulaParts(expression);
  assert.deepEqual([depth,holes.length],[0,0]);
  const scalar=parts.find(p=>p.text==="-2.5e-3");
  assert.equal(expression.slice(scalar.start,scalar.end),"- 2.5e-3");
  assert.equal(parts.find(p=>p.text==="+1").kind,"number");
  const fn=functionCall(expression,parts[0]);
  assert.equal(fn.first,"(population + user_region2) / - 2.5e-3");
  assert.equal(expression.slice(fn.start,fn.end),expression.trim());
  const multiple="rolling_corr(lag(population, 1), population, 5)";
  assert.equal(functionCall(multiple,formulaParts(multiple).parts[0]).first,"lag(population, 1)");
  assert.throws(()=>formulaParts("population @ 2"));
});

test("argument slots have stable positions for incremental insertions",()=>{
  for(const [expression,count,depth] of [["",1,0],["population / ",1,0],["population / (",1,1],["(population + 1",0,1],["moving_avg(, 3)",1,0],["rolling_corr(, , 5)",2,0]]){
    const model=formulaParts(expression);
    assert.equal(model.holes.length,count,expression);
    assert.equal(model.depth,depth,expression);
  }
  let expression=makeFunction("rolling_corr","");
  for(const name of ["population","other"]){
    const slot=formulaParts(expression).holes[0];
    expression=expression.slice(0,slot.start)+name+expression.slice(slot.end);
  }
  assert.equal(expression,"rolling_corr(population, other, 5)");
  assert.deepEqual(compileFormula(expression,{population:{unit:"people"},other:{unit:"people"}}).variables,["population","other"]);
  for(const [key] of transforms){
    const arg={to_km:"distance",to_miles:"distance",to_km2:"area",to_mi2:"area",percent:"rate",permille:"rate",share:"rate"}[key]||"population";
    let expr=makeFunction(key,arg);
    if(formulaParts(expr).holes.length){const at=formulaParts(expr).holes[0].start;expr=expr.slice(0,at)+"other"+expr.slice(at)}
    assert.ok(compileFormula(expr,{population:{unit:"people"},other:{unit:"people"},distance:{unit:"km"},area:{unit:"km²"},rate:{unit:"%"}}),expr);
  }
});

const fields=[
  {id:"population",name:"Resident population",nameZh:"常住人口",canonical:true,country:"both"},
  {id:"urban_area_km2",name:"Built-up urban area",nameZh:"建成区面积",canonical:true,country:"both"},
  {id:"us_health",name:"Health prevalence",description:"Estimates describe an area.",country:"US"},
  ...Array.from({length:45},(_,i)=>({id:"native_"+i,name:"Native series "+i,country:"US"})),
  {id:"user_parcels",name:"Surveyed parcels",userDefined:true}
];
const coverage=new Map([["population",2],["native_0",1],["user_parcels",1]]);
test("bilingual name and alias search ranks a matching input even with no annual data",()=>{
  for(const query of ["urban area","urban_area_km2","urban foot","city area","建成区","城区面积"]){
    const choices=findInputs(fields,query,coverage,"catalog",2);
    assert.equal(choices[0].id,"urban_area_km2",query);
    assert.ok(!choices.some(r=>r.id==="us_health"),query);
  }
  assert.equal(findInputs(fields,"居民人数",coverage,"catalog",2)[0].id,"population");
  assert.deepEqual(findInputs(fields,"notinthiscatalog",coverage,"catalog",2),[]);
  assert.deepEqual(findInputs(fields,"??",coverage,"catalog",2),[]);
});

test("full catalog, pending coverage, all regions and private imports use different selection criteria",()=>{
  assert.equal(findInputs(fields,"",coverage,"catalog",2).length,fields.length);
  assert.equal(findInputs(fields,"",coverage,"catalog",2)[0].id,"population");
  assert.deepEqual(findInputs(fields,"",coverage,"all",2).map(v=>v.id),["population"]);
  assert.equal(findInputs(fields,"",coverage,"any",2).length,3);
  assert.deepEqual(findInputs(fields,"urban area",coverage,"any",2),[]);
  assert.deepEqual(findInputs(fields,"",null,"all",2),[]);
  assert.deepEqual(findInputs(fields,"",coverage,"all",0),[]);
  assert.equal(findInputs(fields,"parcels",coverage,"any",2)[0].id,"user_parcels");
  assert.equal(findInputs(fields,"Native series",coverage,"catalog",2).length,45);
});
