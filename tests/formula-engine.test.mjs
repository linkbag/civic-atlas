import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {compileFormula, evaluateFormula, FormulaError} from "../dist/formula-engine.js";

const inputs = {
  gdp: {unit:"USD",basis:"current"}, real:{unit:"USD",basis:"chained 2017"},
  cny:{unit:"CNY"}, fx:{unit:"CNY / USD"}, pop:{unit:"people"}, area:{unit:"km²"},
  metro:{unit:"km"}, births:{unit:"per 1,000"}, deaths:{unit:"‰"}, share_pct:{unit:"%"},
};
const evaluate = (expr, series, years) => evaluateFormula(compileFormula(expr, inputs),series,years);
const pairs = (...values) => values.map((value,i) => [2020+i,value]);
const value = (expr, values) => evaluate(expr,Object.fromEntries(Object.entries(values).map(([k,v]) => [k,pairs(v)]))).rows[0].value;
const near = (a,b,tolerance=1e-12) => assert.ok(Math.abs(a-b)<=tolerance*Math.max(1,Math.abs(b)), a+" ≠ "+b);
const throwsCode = (fn,code) => assert.throws(fn,e => e instanceof FormulaError && e.code===code);

test("parses precedence, left-associative division, scientific constants and parenthesized signs", () => {
  near(value("-(gdp/pop) + 2.5e-1 * (cny / fx) / pop",{gdp:120,pop:10,cny:640,fx:8}),-10);
  assert.equal(value("24 / 4 / 2 * pop",{pop:1}),3);
  assert.equal(value("-.5 * pop + +2 * pop",{pop:2}),3);
  const compiled = compileFormula("gdp / pop",inputs);
  assert.equal(compiled.unit,"USD / people");
  assert.deepEqual(compiled.variables,["gdp","pop"]);
  assert.equal(compiled.unitKey,compileFormula("local",{local:{unit:"USD / people",basis:"current"}}).unitKey);
  assert.equal(compiled.unitKey,compileFormula("cny/fx/pop",inputs).unitKey);
  assert.notEqual(compiled.unitKey,compileFormula("cny/pop",inputs).unitKey);
  assert.notEqual(compiled.unitKey,compileFormula("real/pop",inputs).unitKey);
});

test("enforces currencies, reference prices, dimensions and explicit rate scales", () => {
  for(const expr of ["cny+gdp","gdp-real","pop+area","births-share_pct","share(gdp)"])
    throwsCode(()=>compileFormula(expr,inputs),"unit_mismatch");
  assert.equal(compileFormula("metro/area",inputs).unit,"1 / km");
  assert.equal(compileFormula("births*2",inputs).unit,"per 1,000");
  assert.equal(compileFormula("births*pop",inputs).unit,"people");
  near(value("pop*(births-deaths)",{pop:100000,births:12,deaths:8}),400);
  near(value("percent(births-deaths)",{births:12,deaths:8}),0.4);
  near(value("permille(share_pct)",{share_pct:5}),50);
  near(value("share(share_pct)",{share_pct:5}),0.05);
  near(value("percent(cny/(gdp*fx))",{cny:7,gdp:2,fx:7}),50);
});

test("explicit distance and area conversions preserve native scale, unit and evidence throughout a density calculation", () => {
  const vars={rail:{unit:"miles"},footprint:{unit:"ft²"},metric:{unit:"km"},area:{unit:"平方公里"},
    survey:{unit:"U.S. survey feet"},trips:{unit:"passenger miles"},cash:{unit:"USD"}};
  const data={rail:[{year:2022,value:10,evidence:{sourceName:"Track table"}}],
    footprint:[[2022,5280*5280]],metric:[[2022,16.09344]],area:[[2022,1.609344**2]],cash:[[2022,100]]};
  const run=expr=>evaluateFormula(compileFormula(expr,vars),data,[2022]);
  for(const expr of ["rail + metric","footprint - area","to_km(footprint)","to_km2(rail)",
    "to_km(trips)","to_mi2(cash)","to_miles(survey)","to_km(rail / area)","to_km(cash * rail)"])
    throwsCode(()=>compileFormula(expr,vars),"unit_mismatch");
  throwsCode(()=>compileFormula("to_km()",vars),"arity");
  const normalized=run("to_km(rail) / to_km2(footprint)"), p=normalized.rows[0];
  assert.equal(normalized.unit,"1 / km");
  assert.equal(normalized.unitKey,run("metric / area").unitKey);
  near(p.value,run("metric / area").rows[0].value);
  assert.deepEqual(p.evidence.map(e=>[e.inputUnit,e.inputValue]),[["miles",10],["ft²",5280**2]]);
  assert.equal(p.evidence[0].sourceName,"Track table");
  assert.notEqual(run("rail / footprint").unitKey,normalized.unitKey);
  near(run("to_miles(metric) / to_mi2(area)").rows[0].value,10);
  near(run("to_km(rail) + metric").rows[0].value,32.18688);
  near(run("to_mi2(rail * metric)").rows[0].value,100);
  near(run("cash / to_km2(footprint)").rows[0].value,100/1.609344**2);
  near(run("to_km(to_miles(metric))").rows[0].value,16.09344);
  for(const alias of ["英尺","foot","feet","ft"]){
    const r=evaluateFormula(compileFormula("to_km(x)",{x:{unit:alias}}),{x:[[2022,5280]]});
    assert.equal(r.unit,"km");near(r.rows[0].value,1.609344);
  }
  for(const alias of ["square feet","sq. ft","ft^2","平方英尺","ft2"]){
    assert.equal(compileFormula("to_km2(x)",{x:{unit:alias}}).unit,"km²");
  }
  const gap=evaluateFormula(compileFormula("to_km(rail)",vars),{rail:[[2022,null]]}).rows[0];
  assert.equal(gap.reasonCode,"missing_input");assert.equal(gap.evidence[0].inputUnit,"miles");
});

test("uses calendar years, reports missingness, preserves source evidence and zero", () => {
  const series = {gdp:[
    {year:2020,value:0,evidence:{sourceUrl:"https://example.gov/table",geography:"US:test"}},
    {year:2022,value:18},{year:2023,value:null,reason:"Withheld by publisher."},
  ]};
  const rows = evaluate("change(gdp)",series).rows;
  assert.deepEqual(rows.map(r => r.year),[2020,2021,2022,2023]);
  assert.deepEqual(rows.map(r => r.value),[null,null,null,null]);
  assert.equal(rows[2].reasonCode,"missing_input");
  assert.match(rows[2].reason,/2021/);
  assert.equal(rows[3].reason,"Withheld by publisher.");
  const r = evaluate("change(gdp,2)",series,[2022]).rows[0];
  assert.equal(r.value,18);
  assert.equal(r.evidence.length,2);
  assert.deepEqual(r.evidence[1],{sourceUrl:"https://example.gov/table",geography:"US:test",variable:"gdp",year:2020,inputUnit:"USD",inputValue:0});
  assert.equal(evaluate("pct_change(gdp,2)",series,[2022]).rows[0].reasonCode,"zero_denominator");
  assert.equal(value("pop / pop",{pop:0}),null);
  assert.equal(value("gdp / pop",{gdp:0,pop:1}),0);
  assert.deepEqual(evaluate("pop",{}).rows,[]);
  const unavailable = compileFormula("pop",{pop:{unit:"people",unavailableReason:"Boundary not available."}});
  assert.equal(evaluateFormula(unavailable,{},[2022]).rows[0].reason,"Boundary not available.");
});

test("trailing windows and convolution use present then past, never interpolate or renormalize", () => {
  const series = {pop:pairs(10,20,40,100)};
  near(evaluate("moving_avg(pop,3)",series,[2022]).rows[0].value,70/3);
  near(evaluate("pct_change(pop)",series,[2023]).rows[0].value,150);
  near(evaluate("convolve(pop, 1/2, 1/3, 1/6)",series,[2023]).rows[0].value,100/2+40/3+20/6);
  assert.equal(evaluate("convolve(pop,1,-1)",series,[2023]).rows[0].value,60);
  const gapped = {pop:pairs(10,null,40)};
  assert.equal(evaluate("moving_avg(pop,3)",gapped,[2022]).rows[0].value,null);
  const r = evaluate("convolve(pop,1,0,1)",gapped,[2022]).rows[0];
  assert.equal(r.value,50);
  assert.deepEqual(r.evidence.map(d=>d.year),[2022,2020]);
  assert.equal(evaluate("lag(pop,0)",series,[2020]).rows[0].value,10);
  assert.equal(evaluate("pop+lag(pop,0)",series,[2020]).rows[0].evidence.length,1);
});

test("rolling correlation aligns lagged annual pairs and guards variance, gaps and extremes", () => {
  const series = {births:pairs(10,20,40,50,80),deaths:pairs(0,100,80,40,20)};
  near(evaluate("rolling_corr(lag(births,1),deaths,4)",series,[2024]).rows[0].value,-1);
  assert.equal(evaluate("rolling_corr(lag(births,1),deaths,4)",series,[2023]).rows[0].value,null);
  const noVariance = {births:pairs(1,1,1),deaths:pairs(0,1,2)};
  assert.equal(evaluate("rolling_corr(births,deaths,3)",noVariance,[2022]).rows[0].reasonCode,"constant_series");
  const x = Number.MAX_VALUE;
  near(evaluate("rolling_corr(births,deaths,3)",{births:pairs(-x,0,x),deaths:pairs(7,8,9)},[2022]).rows[0].value,1);
  near(evaluate("rolling_corr(births,deaths,3)",{births:pairs(1e15,1e15+1,1e15+2),deaths:pairs(7,8,9)},[2022]).rows[0].value,1);
  near(evaluate("pct_change(gdp)",{gdp:pairs(-x,x)},[2021]).rows[0].value,-200);
  assert.equal(evaluate("gdp*2",{gdp:pairs(x)}).rows[0].reasonCode,"non_finite");
});

test("rejects unknown references, invalid syntax and oversized or unbounded workloads", () => {
  for(const expr of ["gdp;alert(1)",'pop["x"]',"1.2.3","gdp pop","()","lag(gdp,)","gdp+","globalThis.process","Math.min(1,1)"])
    assert.throws(()=>compileFormula(expr,inputs),FormulaError);
  throwsCode(()=>compileFormula("constructor",inputs),"unknown_variable");
  throwsCode(()=>compileFormula("nope(pop)",inputs),"unknown_function");
  throwsCode(()=>compileFormula("share()",inputs),"arity");
  throwsCode(()=>compileFormula("1e999",inputs),"non_finite");
  for(const expr of ["lag(gdp,-1)","lag(gdp,pop)","rolling_corr(births,deaths,2)","moving_avg(gdp,1.5)","moving_avg(pop,51)"])
    throwsCode(()=>compileFormula(expr,inputs),"window");
  throwsCode(()=>compileFormula("convolve(gdp,0,0)",inputs),"weights");
  throwsCode(()=>compileFormula("convolve(gdp,1/0)",inputs),"weights");
  throwsCode(()=>compileFormula("convolve(gdp,share_pct)",inputs),"weights");
  throwsCode(()=>compileFormula("lag(lag(lag(pop,50),50),1)",inputs),"window");
  throwsCode(()=>compileFormula("(".repeat(40)+"pop"+")".repeat(40),inputs),"expression_limit");
  throwsCode(()=>evaluate("gdp",{gdp:[[2020,3],[2020,4]]}),"duplicate_year");
  throwsCode(()=>evaluate("gdp",{gdp:[["2020-Q1",3]]}),"period");
  throwsCode(()=>evaluate("gdp",{gdp:pairs(Infinity)}),"invalid_series");
  throwsCode(()=>evaluate("gdp",{gdp:[[1000,8],[2026,9]]}),"period_limit");
  throwsCode(()=>evaluateFormula(JSON.parse(JSON.stringify(compileFormula("gdp",inputs))),{}),"invalid_program");
});

test("reproduces a current-release California per-capita series and natural change rate from source observations", () => {
  const data = new URL("../dist/data/",import.meta.url);
  const read = path => JSON.parse(readFileSync(new URL(path,data),"utf8"));
  const release = read("current.json").release, CA = read("releases/"+release+"/geo/state_06.json");
  const rows = evaluate("gdp/pop",{gdp:CA.gdp.points,pop:CA.population.points}).rows;
  const gdp = new Map(CA.gdp.points), population = new Map(CA.population.points);
  for(const r of rows) {
    const v = gdp.get(r.year), p = population.get(r.year);
    assert.equal(r.value,v == null || p == null || p===0 ? null : v/p);
  }
  assert.ok(rows.filter(r => r.value!==null).length >= 5);
  const year = CA.birth_rate.points.at(-1)[0];
  const r = evaluate("births-deaths",{births:CA.birth_rate.points,deaths:CA.death_rate.points},[year]).rows[0];
  near(r.value,new Map(CA.birth_rate.points).get(year)-new Map(CA.death_rate.points).get(year));
});
