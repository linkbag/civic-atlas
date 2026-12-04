import {data} from "./data.js";
import {isChinese,language} from "./locale-runtime.js";
import {loadWorldCatalog,loadRegionVariables,compareWorldResults} from "./world-catalog.js";
import {compileFormula,evaluateFormula,formulaInputs,FormulaError} from "./formula-engine.js";
import {esc,t,number,option,trend,sourceLink,download} from "./world-ui.js";
import {mountCustomSeries,userSeriesRevision} from "./user-series.js";

const storageKey="civic-atlas.formulas.v1";
const presets=[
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
const defaultRegions=["US:state:06","CN:广东"];
const label=o=>(isChinese()?o.nameZh:o.name)||o.name;
const localized=(o,k)=>o?.[isChinese()?k+"Zh":k]||o?.[k]||"";
function errorMessage(error){
 if(!isChinese()||!(error instanceof FormulaError))return error.message;
 const messages={syntax:"表达式语法有误",invalid_token:"表达式含不支持的字符",unknown_function:"此函数不受支持",
   unknown_variable:"未找到输入变量",unit_mismatch:"单位、币种、价格基准或比率尺度不兼容",
   window:"时间窗口必须为允许范围内的整数",weights:"卷积权重必须为有限常数，且不能全为零",
   arity:"函数参数数量错误",empty_expression:"请填写表达式",expression_limit:"表达式过长或嵌套过深",
   invalid_series:"输入序列含无效观测",duplicate_year:"同一指标在同一年存在多个观测",
   non_finite:"请输入有限数值",period_limit:"输出范围最多为 400 年"};
 return (messages[error.code]||"无法计算此表达式")+" · "+error.message;
}
function gapReason(p,fields){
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
function readRecipes(){
 const raw=localStorage.getItem(storageKey);if(!raw)return [];
 const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error(t("Could not read saved indicators.","无法读取已保存指标。"));
 return rows.filter(r=>r&&typeof r.name==="string"&&typeof r.expression==="string"&&Array.isArray(r.regions))
   .map(r=>({version:1,name:r.name.slice(0,90),expression:r.expression.slice(0,1000),regions:r.regions.filter(id=>typeof id==="string").slice(0,8),
     from:String(r.from??""),to:String(r.to??""),common:r.common===true}));
}
function setupState(query,world){
 const p=new URLSearchParams(query),supplied=p.getAll("r"),ids=supplied.length?supplied:defaultRegions;
 return {regions:[...new Set(ids)].filter(id=>world.regionMap.has(id)).slice(0,8),name:p.get("n")?.slice(0,90)||"",expression:p.has("e")?p.get("e").slice(0,1000):presets[0][2],from:p.get("from")||"",to:p.get("to")||"",common:p.get("common")==="1"};
}
function configureURL(s){const p=new URLSearchParams();for(const id of s.regions)p.append("r",id);p.set("e",s.expression);if(s.name)p.set("n",s.name);if(s.from)p.set("from",s.from);if(s.to)p.set("to",s.to);if(s.common)p.set("common","1");history.replaceState(history.state,"","#lab?"+p);}
function formulaHelp(){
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
function origin(field){
 if(field.userDefined)return "user_import";
 if(field.private||field.nativeId?.startsWith("private_"))return "private_acquisition";
 return "published";
}
function originLabel(kind){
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
export async function formulaStudio(query=""){
 const world=await loadWorldCatalog(),s=setupState(query,world);
 const el=document.createElement("section");el.setAttribute("translate","no");el.className="world studio";
 let vars=[],runNumber=0,last=null,draftNumber=0,editNumber=0,promptDraft="",calculating=false;
 function notice(msg){el.querySelector("#lab-status").textContent=msg}
 function variables(){vars=world.variables}
 function dirty(){editNumber++;runNumber++;last=null;calculating=false;el.querySelector("#lab-result").replaceChildren();el.querySelector("#lab-save").disabled=true;notice(t("Run to update the results.","运行公式以更新结果。"))}
 function paint(){
 variables();
 el.innerHTML='<div class="world-kicker">'+t("REGIONAL ANALYSIS","区域分析")+'</div><h1>'+t("Formula studio","公式工作台")+'</h1><p class="world-lead">'+t("Apply one calculation to several regions. Trace each result to its source observations.","将同一公式应用于多个地区，并追溯每个结果的来源观测。")+'</p><div class="lab-grid"><section class="world-panel lab-editor"><h2>'+t("Calculation","计算公式")+'</h2><label>'+t("Start from a measure","选择起始指标")+'<select id="lab-preset">'+option("",t("Custom formula","自定义公式"))+presets.map(([en,zh,e])=>option(e,t(en,zh),s.expression)).join("")+'</select></label><label>'+t("Expression","表达式")+'<textarea id="lab-expr" maxlength="1000" rows="2" spellcheck="false" dir="ltr">'+esc(s.expression)+'</textarea></label><div class="lab-insert"><label>'+t("Find an input","查找输入指标")+'<input id="lab-var-find" type="search" placeholder="'+t("Population, GDP, metro…","人口、GDP、地铁…")+'"></label><label>'+t("Input variable","输入变量")+'<select id="lab-var"></select></label><button type="button" id="lab-insert" class="secondary">'+t("Insert","插入")+'</button></div><p class="lab-help" id="var-def"></p>'+formulaHelp()+'</section><section class="world-panel"><h2>'+t("Geographies","地区选择")+'</h2><div id="lab-chips"></div><label>'+t("Find a geography","查找地区")+'<input id="lab-geo-find" type="search" placeholder="'+t("State, province or city","州、省或城市")+'"></label><div class="lab-inline"><select id="lab-geo" aria-label="'+t("Available geographies","可选地区")+'"></select><button type="button" class="secondary" id="lab-add">'+t("Add","添加")+'</button></div><div class="lab-range"><label>'+t("From year","起始年")+'<input id="lab-from" type="number" min="1800" max="2200" placeholder="'+t("Earliest","最早")+'" value="'+esc(s.from)+'"></label><label>'+t("Through year","结束年")+'<input id="lab-to" type="number" min="1800" max="2200" placeholder="'+t("Latest","最近")+'" value="'+esc(s.to)+'"></label></div><label class="lab-check"><input type="checkbox" id="lab-common" '+(s.common?"checked":"")+'>'+t("Show common years only","仅显示共同有值年份")+'</label></section></div><div class="world-actions"><button id="lab-run" class="primary">'+t("Run calculation","运行计算")+'</button><input aria-label="'+t("Indicator name","指标名称")+'" id="lab-name" maxlength="90" value="'+esc(s.name)+'" placeholder="'+t("Name this indicator","为该指标命名")+'"><button id="lab-save" class="secondary" disabled>'+t("Save indicator","保存指标")+'</button></div><p id="lab-status" role="status"></p><div id="lab-result"></div><details class="world-panel"><summary>'+t("Saved indicators","已保存指标")+'</summary><div id="lab-saved"></div></details><div id="lab-custom" class="world-panel"></div>'+
 (data.formulaAI?'<details class="world-panel"><summary>'+t("Draft an indicator with MiMo","使用 MiMo 起草指标")+'</summary><p>'+t("Send your question and input names and units to Xiaomi. The workstation calculates the draft against your selected regions.","将问题、输入名称和单位发送给小米。本机根据所选地区计算草稿。")+'</p><label>'+t("Describe the calculation","描述计算方法")+'<textarea id="lab-prompt" rows="2" maxlength="1400"></textarea></label><button class="secondary" id="lab-ai">'+t("Generate formula","生成公式")+'</button><p id="lab-ai-status" role="status"></p></details>':"");
 const $=id=>el.querySelector("#"+id),expr=$("lab-expr");
 function varOptions(){variables();const q=$("lab-var-find").value.trim().toLowerCase(),items=vars.filter(v=>[v.id,v.name,v.nameZh,v.unit,v.description].join(" ").toLowerCase().includes(q)).slice(0,160);$("lab-var").innerHTML=items.map(v=>option(v.id,label(v)+" · "+v.id)).join("");variableInfo()}
 function variableInfo(){const v=vars.find(v=>v.id===$("lab-var").value);$("var-def").textContent=v?[v.id,localized(v,"description")||localized(v,"caveat"),v.unit].filter(Boolean).join(" · "):t("No matching input.","未找到匹配输入。")}
 function regionOptions(){const q=$("lab-geo-find").value.toLowerCase().trim();const candidates=world.regions.filter(g=>!s.regions.includes(g.id)&&[g.name,g.nameZh,g.id,g.boundary].join(" ").toLowerCase().includes(q));$("lab-geo").innerHTML=candidates.map(g=>option(g.id,g.country+" · "+label(g))).join("");$("lab-add").disabled=!candidates.length||s.regions.length>=8}
 function chips(){$("lab-chips").innerHTML=s.regions.map(id=>'<button class="lab-chip" type="button" data-remove="'+esc(id)+'" aria-label="'+esc(t("Remove ","移除 ")+label(world.regionMap.get(id)))+'">'+esc(label(world.regionMap.get(id)))+' ×</button>').join("");regionOptions()}
 $("lab-chips").onclick=e=>{const id=e.target.closest("[data-remove]")?.dataset.remove;if(id){s.regions=s.regions.filter(k=>k!==id);chips();dirty()}};
 $("lab-add").onclick=()=>{const id=$("lab-geo").value;if(!id||s.regions.includes(id)||s.regions.length>=8)return;s.regions.push(id);chips();dirty()};
 $("lab-geo-find").oninput=regionOptions;$("lab-var-find").oninput=varOptions;$("lab-var").onchange=variableInfo;
 $("lab-insert").onclick=()=>{if(!$("lab-var").value)return;expr.setRangeText($("lab-var").value,expr.selectionStart,expr.selectionEnd,"end");expr.focus();expr.oninput()};
 expr.oninput=()=>{s.expression=expr.value;$("lab-preset").value=s.expression;dirty()};
 $("lab-name").oninput=e=>{
   s.name=e.target.value;editNumber++;
   const title=$("lab-result").querySelector("h2");if(title)title.textContent=s.name||s.expression;
 };
 $("lab-preset").onchange=e=>{if(!e.target.value)return;s.expression=expr.value=e.target.value;s.name=$("lab-name").value=e.target.selectedOptions[0].textContent;dirty();run()};
 $("lab-from").oninput=e=>{s.from=e.target.value;dirty()};$("lab-to").oninput=e=>{s.to=e.target.value;dirty()};$("lab-common").onchange=e=>{s.common=e.target.checked;dirty();run()};
 $("lab-run").onclick=run;expr.onkeydown=e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();run()}};
 function saved(){
   try{
     const all=readRecipes(),list=$("lab-saved");
     list.innerHTML=all.length?all.map((r,i)=>'<div><button class="secondary lab-recipe" data-recipe="'+i+'">'+esc(r.name)+'<code>'+esc(r.expression)+'</code></button> '+
       '<button class="secondary" data-remove-recipe="'+i+'" aria-label="'+esc(t("Remove saved indicator ","移除已保存指标 ")+r.name)+'">'+t("Remove","移除")+'</button></div>').join(""):
       t("Saved on this browser. Run a formula and give it a name to keep it here.","保存在此浏览器中。运行公式并为其命名后即可保存。");
     list.onclick=e=>{
       const btn=e.target.closest("[data-recipe],[data-remove-recipe]");if(!btn)return;
       const remove=btn.hasAttribute("data-remove-recipe"),r=all[Number(remove?btn.dataset.removeRecipe:btn.dataset.recipe)];
       if(!remove){Object.assign(s,{...r,regions:r.regions.filter(id=>world.regionMap.has(id)).slice(0,8)});editNumber++;paint();run();return}
       if(!window.confirm(t("Remove this saved indicator from this browser? ","从此浏览器移除这个已保存指标？ ")+r.name))return;
       try{
         const current=readRecipes(),match=current.findIndex(row=>JSON.stringify(row)===JSON.stringify(r));
         if(match<0){saved();notice(t("This saved indicator changed in another tab. Review its current version.","该指标已在其他标签页更改，请核对当前版本。"));return}
         current.splice(match,1);localStorage.setItem(storageKey,JSON.stringify(current));saved();
         notice(t("Removed the saved indicator ","已移除保存的指标 ")+r.name);
       }catch(error){notice(error.message)}
     };
   }catch(error){$("lab-saved").textContent=error.message}
 }
 $("lab-save").onclick=()=>{try{if(!last)return;if(last.customRevision!==null && last.customRevision!==userSeriesRevision()){dirty();return}if(!s.name.trim()){notice(t("Enter an indicator name first.","请先填写指标名称。"));$("lab-name").focus();return}const all=readRecipes(),row={version:1,...s,name:s.name.trim(),regions:[...s.regions]};const old=all.find(r=>r.name===row.name);if(old&&(old.expression!==row.expression||old.regions.join()!==row.regions.join()||old.from!==row.from||old.to!==row.to||old.common!==row.common)&&!confirm(t("Replace the saved indicator with this version?","用此版本替换保存的指标？")))return;localStorage.setItem(storageKey,JSON.stringify([...all.filter(r=>r.name!==row.name),row]));saved();configureURL(s);notice(t("Indicator saved in this browser.","指标已保存在此浏览器。"))}catch(e){notice(e.message)}};
 if($("lab-prompt")){
   $("lab-prompt").value=promptDraft;
   $("lab-prompt").oninput=e=>{promptDraft=e.target.value;draftNumber++;$("lab-ai-status").textContent=""};
 }
 if($("lab-ai"))$("lab-ai").onclick=async()=>{const q=$("lab-prompt").value.trim();if(!q)return;const button=$("lab-ai"),output=$("lab-ai-status"),id=++draftNumber,revision=editNumber;button.disabled=true;output.textContent=t("Requesting a formula…","正在请求公式…");
 try{variables();let used=[];try{used=formulaInputs(s.expression)}catch{}const selected=$("lab-var").value,tokens=q.toLowerCase().split(/\s+/).filter(k=>k.length>2);const ranked=vars.map(v=>[v,(used.includes(v.id)||selected===v.id?100:0)+(v.canonical?20:0)+tokens.filter(k=>[v.id,v.name,v.nameZh].join(" ").toLowerCase().includes(k)).length*4]).sort((a,b)=>b[1]-a[1]);const res=await fetch("/api/private/formula",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({question:q,locale:language(),variables:ranked.slice(0,60).map(([v])=>({id:v.id,name:label(v),unit:v.unit}))})});const r=await res.json();if(!res.ok)throw Error(r.error);if(id!==draftNumber||revision!==editNumber||!button.isConnected){if(button.isConnected)output.textContent=t("Draft discarded because the form changed.","输入已更改，本次草稿已忽略。");return}output.textContent=r.note;if(!r.expression)return;const proposed=formulaInputs(r.expression);if(!proposed.length||proposed.some(k=>!world.variableMap.has(k)))throw Error(t("The draft references an unavailable input. Your expression was kept.","草稿引用了不可用输入，原表达式已保留。"));s.expression=expr.value=r.expression;$("lab-preset").value=r.expression;s.name=$("lab-name").value=r.name;dirty();await run()}catch(e){output.textContent=errorMessage(e)}finally{button.disabled=false}};
 chips();varOptions();saved();mountCustomSeries($("lab-custom"),world,()=>{variables();varOptions();dirty()});
 }
 async function run(){
 const id=++runNumber;last=null;calculating=true;const result=el.querySelector("#lab-result");result.innerHTML="";el.querySelector("#lab-save").disabled=true;
 try{
 if(!s.regions.length)throw Error(t("Select at least one region.","请至少选择一个地区。"));
 const expression=s.expression.trim(),ids=formulaInputs(expression),revision=userSeriesRevision();variables();
 if(!ids.length)throw Error(t("Include at least one source variable.","请至少使用一个来源变量。"));
 for(const k of ids)if(!vars.some(v=>v.id===k))throw Error(t("Unknown input","未知输入")+" · "+k);
 notice(t("Reading source observations…","正在读取来源观测…"));
 const groups=await Promise.all(s.regions.map(gid=>loadRegionVariables(gid,ids)));
 if(id!==runNumber||!el.isConnected)return;
 const {series,judgement,years,common}=calculateStudioSeries(expression,groups,s.regions.map(gid=>world.regionMap.get(gid)),s.from,s.to);
 const usesCustom=groups.some(fields=>Object.values(fields).some(v=>v.userDefined));
 if(usesCustom&&revision!==userSeriesRevision()){dirty();return}
 const maps=series.map(x=>new Map(x.rows.map(p=>[p.year,p])));
 const shown=s.common?common:years,aligned=judgement.allowed;
 const displayed=series.map(x=>({...x,rows:s.common?x.rows.filter(p=>common.includes(p.year)):x.rows}));
 last={series,expression,customRevision:usesCustom?revision:null};configureURL(s);el.querySelector("#lab-save").disabled=!series.some(x=>x.rows.some(p=>p.value!==null));
 const note=localized(judgement,"reason");
 const details=(x,k)=>{
   const f=x.fields[k],kind=origin(f);
   return '<li><code>'+esc(k)+'</code> · '+esc(f.nativeId||k)+' · '+esc(originLabel(kind))+
     (kind==="published"&&f.release?' · <code>'+esc(f.release)+'</code>':'')+'<p>'+
     esc(f.available===false?localized(f,"reason"):f.sourceDefinition||f.description||"")+
     (f.basis?' · '+esc(f.basis):'')+'</p>'+
     (localized(f,"caveat")?'<p>'+esc(localized(f,"caveat"))+'</p>':'')+'</li>';
 };
 const unavailable=series.filter(x=>x.error).map(x=>'<li>'+esc(x.name)+' · '+esc(errorMessage(x.error))+'</li>').concat(series.flatMap(x=>ids.filter(k=>!x.fields[k].hasValues).map(k=>'<li>'+esc(x.name)+' · <code>'+esc(k)+'</code> · '+
   esc(localized(x.fields[k],"reason") || t("No reported values in this series.","此序列缺少已报告数值。"))+'</li>')));
 const gapHelp=unavailable.length?'<div><ul>'+unavailable.join("")+'</ul><p>'+t("Choose a geography with published coverage or import a documented source series below.","可选择有数据覆盖的地区，或在下方导入附有来源的指标。")+'</p></div>':'';
 result.innerHTML='<section class="world-panel lab-output"><div class="world-kicker">'+t("CALCULATED SERIES","计算序列")+'</div><h2>'+esc(s.name||presets.find(p=>p[2]===expression)?.[isChinese()?1:0]||expression)+'</h2><code>'+esc(expression)+'</code><p class="lab-notice">'+esc(note)+(series.length>1?' · '+number(common.length)+' '+t("common years","个共同年份"):'')+'</p>'+
 gapHelp+(aligned?trend(displayed,series[0].unit):displayed.map(x=>'<div class="lab-facet"><b>'+esc(x.name+" · "+x.unit)+'</b>'+trend([x],x.unit)+'</div>').join(""))+
 '<div class="world-actions"><button class="secondary" id="lab-csv">'+t("Export results and sources","导出结果及来源")+'</button></div><div class="world-scroll"><table><thead><tr><th>'+t("Year","年份")+'</th>'+series.map(x=>'<th>'+esc(x.name)+'<small>'+esc(x.unit)+'</small></th>').join("")+'</tr></thead><tbody>'+shown.map(y=>'<tr><th>'+y+'</th>'+maps.map((m,k)=>'<td><button class="lab-cell" data-year="'+y+'" data-region="'+k+'">'+number(m.get(y)?.value)+'</button></td>').join("")+'</tr>').join("")+'</tbody></table></div><p class="lab-help">'+t("Select a table value to inspect its inputs. Derived estimates use point values. Source uncertainty is available with the inputs.","点击数值以核对输入。衍生计算使用点估计，可查阅原指标的不确定性。")+'</p><section id="lab-evidence" aria-live="polite"></section><details><summary>'+t("Input definitions and releases","输入口径与来源版本")+'</summary>'+series.map(x=>'<h3>'+esc(x.name)+'</h3><p>'+esc(localized(x.region,"boundary"))+'</p><ul>'+ids.map(k=>details(x,k)).join("")+'</ul>').join("")+'</details></section>';
 result.querySelector("tbody").onclick=e=>{const btn=e.target.closest("[data-year]");if(!btn)return;const i=+btn.dataset.region,y=+btn.dataset.year,p=maps[i].get(y);result.querySelector("#lab-evidence").innerHTML='<h3>'+esc(series[i].name+" · "+y)+'</h3><p>'+esc(gapReason(p,series[i].fields))+'</p>'+((p?.evidence||[]).map(v=>'<p><code>'+esc(v.variable)+'</code> · '+v.year+' · '+number(v.inputValue)+' '+esc(v.inputUnit)+' '+sourceLink(v.sourceUrl,v.sourceName)+' '+esc(v.missingReason||"")+(v.sourceDefinition?'<small> · '+esc(v.sourceDefinition)+'</small>':"")+(v.moe!=null?' · 90% MOE ±'+number(v.moe):'')+(v.ci95?' · 95% CI '+esc(v.ci95.join(" – ")):'')+'</p>').join("")||esc(t("No source observation in this period.","本期无来源观测。")))};
 result.querySelector("#lab-csv").onclick=()=>download("civic-atlas-derived.csv",studioExport(series,shown,expression,s.name,judgement));
 const anyDisplayed=displayed.some(x=>x.rows.some(p=>Number.isFinite(p.value)));
 notice(anyDisplayed?t("Calculation complete.","计算完成。"):t("No numeric results in this selection. Check the year range, input coverage and missing-value reasons.","此选项没有数值结果。请检查年份范围、输入覆盖及缺失原因。"));
 }catch(e){if(id===runNumber)notice(errorMessage(e))}
 finally{if(id===runNumber)calculating=false}
 }
 function changeLanguage(){
   const repeat=Boolean(last)||calculating, form=el.querySelector("#lab-custom form");
   const draft=Array.from(form.elements).filter(input=>input.name).map(input=>({
     name:input.name,value:input.value,checked:input.checked,file:input.type==="file"&&input.files.length?input:null}));
   const open=[...el.querySelectorAll("details")].filter(d=>d.open)
     .map(d=>d.id||d.querySelector("[id]")?.id|| (d.classList.contains("world-custom-inputs")?"lab-custom":""));
   const searchIds=["lab-var-find","lab-geo-find"], selections=["lab-var","lab-geo"];
   const choices=new Map([...searchIds,...selections].map(id=>[id,el.querySelector("#"+id)?.value||""]));
   editNumber++;runNumber++;paint();
   const newForm=el.querySelector("#lab-custom form");
   for(const field of draft){
     const input=newForm.elements.namedItem(field.name);
     if(!input)continue;
     if(field.file)input.replaceWith(field.file);
     else if(input.type==="checkbox")input.checked=field.checked;
     else if(input.type!=="file")input.value=field.value;
   }
   for(const id of open){
     if(!id)continue;
     const target=el.querySelector("#"+id);
     const disclosure=id==="lab-custom"?target?.querySelector("details"):target?.closest("details");
     if(disclosure)disclosure.open=true;
   }
   for(const id of searchIds){const input=el.querySelector("#"+id);input.value=choices.get(id);input.oninput();}
   for(const id of selections){const input=el.querySelector("#"+id);if([...input.options].some(o=>o.value===choices.get(id)))input.value=choices.get(id);}
   el.querySelector("#lab-var").onchange();
   if(repeat)run();else dirty();
 }
 paint();return {el,mount(){run();el.addEventListener("atlas-language",changeLanguage)}};
}
