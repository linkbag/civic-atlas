import assert from "node:assert/strict";
import {createResearchNormalizer, researchPhrases, researchPatterns} from "../dist/locale-research.js";

const places=[
  {id:"US",name:"United States",type:"nation"},
  {id:"state:17",abbr:"IL",name:"Illinois",type:"state"},
  {id:"state:25",abbr:"MA",name:"Massachusetts",type:"state"},
  {id:"state:36",abbr:"NY",name:"New York",type:"state"},
  {id:"place:3651000",state:"NY",name:"New York",type:"city"},
  {id:"place:1772000",state:"IL",name:"Springfield",type:"city"},
  {id:"place:2567000",state:"MA",name:"Springfield",type:"city"}
];
const terms={US:["美国"],"state:17":["伊利诺伊州"],"state:25":["马萨诸塞州"],"state:36":["纽约州","纽约"],
  "place:3651000":["纽约市","纽约"],"place:1772000":["斯普林菲尔德"],"place:2567000":["斯普林菲尔德"]};
const catalog={geographies:Object.fromEntries(places.map(g=>[g.id,g])),metrics:{unemployment_rate:{name:"Unemployment rate"}}};
const normalize=createResearchNormalizer(catalog,new Map([["Unemployment rate","失业率"]]),g=>terms[g.id]);
assert.equal(normalize("Which states had the highest unemployment in 2025?"),"Which states had the highest unemployment in 2025?");
assert.match(normalize("比较纽约州和纽约市2025年的失业率"),/compare New York state New York NY 2025 Unemployment rate/);
assert.match(normalize("比较伊利诺伊州斯普林菲尔德与马萨诸塞州斯普林菲尔德的人口"),/compare Springfield IL Springfield MA population/);
assert.match(normalize("斯普林菲尔德的人口"),/^Springfield population$/);
assert.match(normalize("2020年有数据缺口吗"),/^2020 gaps/);
assert.match(normalize("哪些州的失业率最高"),/states Unemployment rate highest/);
assert.equal(normalize("若干不存在的事物"),"unrecognized topic");
const translate=text=>{
  if(researchPhrases[text])return researchPhrases[text];
  for(const [pattern,value] of researchPatterns)if(pattern.test(text))return text.replace(pattern,value);
  return text;
};
assert.equal(translate("Each $100 of reported revenue corresponded to $5.75 of debt service in FY 2025."),"2025 财年，每 100 美元申报收入对应 5.75 美元还本付息支出。");
assert.match(translate("The source lacks the inputs needed to express debt service per $100 of city tax collections for this fiscal year. The latest published revenue for this city is FY 2025."),/税款.*2025 财年/);
assert.match(translate("October 2025 · unavailable"),/2025年10月 · 无数据/);
assert.match(translate("2026 Q3"),/^2026年第三季度$/);
assert.match(translate("From FY 2023 to FY 2024, California debt changed +2.7% and own-source revenue changed +4.3%. Debt relative to own-source revenue moved -0.8 percentage points."),/2023.*2024.*California.*\+2.7%.*\+4.3%.*-0.8 个百分点/);
assert.match(translate("95% model confidence interval 8.4% – 10.9%"),/95% 模型置信区间 8.4% – 10.9%/);
// Exercise the actual evidence engine using published files; all network/model access is refused.
const {readFile} = await import("node:fs/promises");
globalThis.document={createElement:()=>({}),head:{append(){}}};
globalThis.location=new URL("http://localhost/");
const {data}=await import("../dist/data.js");
const {answer}=await import("../dist/copilot.js");
const root=new URL("../dist/data/",import.meta.url);
const json=async url=>JSON.parse(await readFile(url,"utf8"));
data.release=await json(new URL("current.json",root));
const folder=new URL("releases/"+data.release.release+"/",root);
data.base=folder.href;
data.catalog=await json(new URL("catalog.json",folder));
globalThis.fetch=async url=>{
  assert.ok(url.startsWith(folder.href),"Only published release files may be requested");
  return {ok:true,json:()=>json(new URL(url))};
};
const context={ids:["US"],metrics:[]};
const sf=await answer("旧金山2023年糖尿病的估计值是多少",context);
assert.deepEqual(sf.scope.ids,["place:0667000"]);
assert.ok(sf.ms.includes("places_diabetes"));
assert.match(sf.html,/9\.6%/);
assert.match(sf.html,/8\.4% – 10\.9%/);
assert.match(sf.html,/locationid=0667000/);
const missing=await answer("费城2023年糖尿病数据是否缺失",context);
assert.match(missing.html,/No published age-adjusted estimate/);
const named=await answer("比较加州和得州2025年家庭收入",context);
assert.deepEqual(named.scope.ids,["state:06","state:48"]);
assert.match(named.html,/\$102,159/);
const boston=await answer("波士顿2025年还本付息支出是多少",context);
assert.ok(boston.ms.includes("ma_city_debt_service"));
assert.match(boston.html,/\$268,526,788/);
const ambiguous=await answer("斯普林菲尔德人口是多少",context);
assert.match(ambiguous.html,/Which geography did you mean/);
assert.match(ambiguous.html,/Springfield, IL/);
assert.match(ambiguous.html,/Springfield, MA/);
assert.match(ambiguous.html,/Springfield, MO/);
console.log("Verified bilingual research intent, dates, ratios and ambiguity, plus source-linked Chinese evidence for San Francisco, Philadelphia, Boston, California and Texas with no model or network access.");

