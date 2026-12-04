import {isChinese} from "./locale-runtime.js";
import {compareWorldResults} from "./world-catalog.js";
import {compileFormula,evaluateFormula,formulaInputs,FormulaError} from "./formula-engine.js";
import {esc,t} from "./world-ui.js";

export const storageKey="civic-atlas.formulas.v1";
export const presets=[
 ["Natural increase","人口自然增长率","birth_rate - death_rate"],
 ["Population balance from births, deaths and migration","出生、死亡与净迁移形成的人口变动","births - deaths + net_migration"],
 ["Population growth","人口增长率","pct_change(population, 1)"],
 ["GDP per resident","人均地区生产总值","gdp / population"],
 ["Annual real GDP growth","实际 GDP 年增长率","real_gdp_growth"],
 ["Three-year mean birth rate","三年平均出生率","moving_avg(birth_rate, 3)"],
 ["Weighted birth-rate history","出生率加权历史","convolve(birth_rate, 0.5, 0.3, 0.2)"],
 ["Lagged marriage and birth correlation","滞后婚姻登记与出生率相关性","rolling_corr(lag(marriage_registrations / population, 1), birth_rate, 5)"],
 ["Urban rail density","城市轨道交通密度","metro_km / urban_area_km2"],
 ["Output per built-up area","单位建成区面积产出","gdp / urban_area_km2"],
 ["Net migration per 1,000 residents","每千人净迁移量","permille(net_migration / population)"]
];
export const defaultRegions=["US:state:06","CN:广东"];
export const label=o=>(isChinese()?o.nameZh:o.name)||o.name;
export const localized=(o,k)=>o?.[isChinese()?k+"Zh":k]||o?.[k]||"";
export function errorMessage(error){
 if(!isChinese()||!(error instanceof FormulaError))return error.message;
 const messages={syntax:"表达式语法有误",invalid_token:"表达式含不支持的字符",unknown_function:"此函数不受支持",
   unknown_variable:"未找到输入变量",unit_mismatch:"单位、币种、价格基准或比率尺度不兼容",
   window:"时间窗口必须为允许范围内的整数",weights:"卷积权重必须为有限常数，且不能全为零",
   arity:"函数参数数量错误",empty_expression:"请填写表达式",expression_limit:"表达式过长或嵌套过深",
   invalid_series:"输入序列含无效观测",duplicate_year:"同一指标在同一年存在多个观测",
   non_finite:"请输入有限数值",period_limit:"输出范围最多为 400 年"};
 return (messages[error.code]||"无法计算此表达式")+" · "+error.message;
}
export function gapReason(p,fields){
 if(!p||!isChinese()||!p.reason)return p?.reason||"";
 if(p.reasonCode==="zero_denominator")return "分母或基年值为零。";
 if(p.reasonCode==="constant_series")return "至少一个序列在窗口内没有变化，无法计算相关系数。";
 if(p.reasonCode==="non_finite")return "计算结果超出有限数值范围。";
 if(p.reasonCode==="missing_input"){
   const missing=p.evidence.find(e=>e.missingReason);
   if(missing){
     const f=fields[missing.variable];
     const reason=f?.available===false?localized(f,"reason"):p.reason.startsWith("No published value for ")?"此年无已报告数值。":p.reason;
     return missing.variable+" · "+missing.year+" · "+reason;
   }
 }
 return p.reason;
}
export function readRecipes(){
 const raw=localStorage.getItem(storageKey);if(!raw)return [];
 const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error(t("Could not read saved indicators.","无法读取已保存指标。"));
 return rows.filter(r=>r&&typeof r.name==="string"&&typeof r.expression==="string"&&Array.isArray(r.regions))
   .map(r=>({version:1,name:r.name.slice(0,90),expression:r.expression.slice(0,1000),regions:r.regions.filter(id=>typeof id==="string").slice(0,8),
     from:String(r.from??""),to:String(r.to??""),common:r.common===true}));
}
export function setupState(query,world){
 const p=new URLSearchParams(query),supplied=p.getAll("r"),ids=supplied.length?supplied:defaultRegions;
 return {regions:[...new Set(ids)].filter(id=>world.regionMap.has(id)).slice(0,8),name:p.get("n")?.slice(0,90)||"",expression:p.has("e")?p.get("e").slice(0,1000):presets[0][2],from:p.get("from")||"",to:p.get("to")||"",common:p.get("common")==="1"};
}
export function studioLink(s){
 const p=new URLSearchParams();
 for(const id of s.regions)p.append("r",id);
 p.set("e",s.expression);
 if(s.name)p.set("n",s.name);
 if(s.from)p.set("from",s.from);
 if(s.to)p.set("to",s.to);
 if(s.common)p.set("common","1");
 return "#lab?"+p;
}
export function formulaHelp(){
 const entries=[
   ["a + b, a - b, a * b, a / b",t("Addition and subtraction require matching units and price bases. GDP divided by population keeps the source currency per person.","加减法要求单位、币种和价格基准一致。GDP 除以人口所得人均值保留原币种。")],
   ["to_km(x), to_miles(x), to_km2(a), to_mi2(a)",t("Convert a length or area explicitly. For rail density use to_km(user_rail) / to_km2(user_area). Source units may be m, km, ft, mi or their squared forms. Feet and miles use the international definitions.","显式换算长度或面积。轨道密度可使用 to_km(user_rail) / to_km2(user_area)。输入可用米、公里、英尺、英里或相应面积单位。英尺和英里采用国际定义。")],
   ["lag(x, n), change(x, n), pct_change(x, n)",t("Read the value n calendar years ago, the difference, or the percentage change from that year. The default lag is one year.","分别取 n 年前的值、与 n 年前的差值，或相对该年的百分比变化。默认滞后一年。")],
   ["moving_avg(x, n)",t("Mean of n consecutive years ending in the selected year. Every input year needs a value.","以所选年为末年的连续 n 年均值，所需年份均须有值。")],
   ["convolve(x, w0, w1, …)",t("Weighted sum. w0 applies to the current year, w1 to the previous year. Weights are used as entered and may be negative. A zero weight skips that year.","加权和。w0 对应当年，w1 对应上一年。权重按原值使用，可以为负；零权重跳过该年。")],
   ["rolling_corr(lag(x, 1), y, 5)",t("Pearson correlation between last year’s x and this year’s y across five complete annual pairs. At least three pairs and variation in both series are required. Association alone cannot establish a causal effect.","使用五组连续年度配对，计算上一年 x 与当年 y 的皮尔逊相关系数。至少需要三组配对且两组数据均有变化。相关性无法单独证明因果。")],
   ["share(x), percent(x), permille(x)",t("Convert dimensionless rates to a fraction, percent or per 1,000. Multiplying a population by a per-1,000 rate uses its fractional value. A zero denominator creates a gap.","将无量纲比率换算为小数、百分比或千分比。人口乘以千分率时按小数计算。分母为零时留空。")]
 ];
 return '<details id="lab-reference"><summary>'+t("Formula reference","公式说明")+'</summary><dl>'+entries.map(([syntax,help])=>'<dt><code>'+esc(syntax)+'</code></dt><dd>'+esc(help)+'</dd>').join("")+
   '</dl><p>'+t("Select a result to inspect the exact input years, source definitions and missing observations. Save a named formula to reuse it in this browser.","可点击结果查看所用年份、来源定义与缺失观测。为公式命名并保存后，可在此浏览器再次使用。")+'</p></details>';
}

// Evaluates the same calendar-year grid in every region so each blank cell has
// a concrete explanation, even when a whole input is absent in one geography.
export function calculateStudioSeries(expression, groups, regions, from="", to=""){
 const ids=formulaInputs(expression);
 if(!ids.length)throw Error(t("Include at least one source variable.","请至少使用一个来源变量。"));
 if(!regions.length||groups.length!==regions.length)throw Error(t("Select at least one region with a matching set of inputs.","请至少选择一个具有相应输入集的地区。"));
 if([from,to].some(y=>y!==""&&!/^(?:(?:18|19|20|21)\d{2}|2200)$/.test(String(y)))||(from&&to&&+from>+to))
   throw Error(t("Choose a valid year range between 1800 and 2200.","请选择 1800–2200 年间有效的起止年份。"));
 let first=Infinity,last=-Infinity;
 for(const fields of groups)for(const id of ids)for(const row of fields[id].observations){first=Math.min(first,row.year);last=Math.max(last,row.year)}
 if(from)first=Number(from);if(to)last=Number(to);
 const count=Math.max(0,last-first+1);
 if(count>400)throw Error(t("Choose up to 400 output years.","请选择不超过 400 个输出年份。"));
 const years=Array.from({length:Number.isFinite(count)?count:0},(_,i)=>first+i);
 const series=groups.map((fields,i)=>{
   const base={fields,region:regions[i],name:label(regions[i])};
   try {
     const compiled=compileFormula(expression,fields),inputs=Object.fromEntries(ids.map(k=>[k,fields[k].observations]));
     return {...base,...evaluateFormula(compiled,inputs,years)};
   }catch(error){
     if(!(error instanceof FormulaError)||!["unit_mismatch","missing_unit","invalid_basis"].includes(error.code))throw error;
     const reason=errorMessage(error);
     return {...base,error,unit:"—",unitKey:null,rows:years.map(year=>({year,value:null,reasonCode:error.code,reason,evidence:[]}))};
   }
 });
 if(series.every(x=>x.error)&&series.length)throw series[0].error;
 const judgement=compareWorldResults(groups,ids,series.map(x=>x.unitKey),series.map(x=>x.rows));
 const common=years.filter((y,i)=>series.every(x=>Number.isFinite(x.rows[i].value)));
 return {series,judgement,years:years.reverse(),common:common.reverse(),ids};
}
export function origin(field){
 if(field.userDefined)return "user_import";
 if(field.private||field.nativeId?.startsWith("private_"))return "private_acquisition";
 return "published";
}
export function originLabel(kind){
 return kind==="user_import"?t("User-supplied CSV","用户导入 CSV"):kind==="private_acquisition"?t("Private acquisition","本机采集"):t("Published snapshot","发布快照");
}
export function studioExport(series,years,expression,name,judgement){
 const header=["region_id","year","value","unit","expression","indicator","reason","comparison","source_scope","releases","input_origins_json","evidence_json"];
 const rows=[];
 for(const x of series){
   const byYear=new Map(x.rows.map(row=>[row.year,row]));
   for(const year of years){
     const p=byYear.get(year),evidence=p?.evidence||[];
     const inputs=Object.fromEntries(Object.entries(x.fields).map(([id,field])=>{
       const scope=origin(field),records=evidence.filter(e=>e.variable===id);
       const releases=scope==="published"?[...new Set(records.map(e=>e.release).filter(Boolean))]:[];
       return [id,{scope,unit:field.unit,basis:field.basis||"",nativeId:field.nativeId||null,releases,
         boundary:field.region?.boundary||"",definition:field.sourceDefinition||field.description||"",caveat:field.caveat||""}];
     }));
     const sources=Object.values(inputs),types=[...new Set(sources.map(f=>f.scope))],releases=[...new Set(sources.flatMap(f=>f.releases))];
     rows.push([x.region.id,year,p?.value??null,x.unit,expression,name,p?.reason||"",localized(judgement,"reason"),
       types.length===1?types[0]:"mixed",releases.join(" | "),JSON.stringify(inputs),JSON.stringify(evidence)]);
   }
 }
 return [header,...rows];
}
