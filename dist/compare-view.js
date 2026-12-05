import {offerCalculation} from "./project-store.js";
import {data,icon} from "./data.js";
import {esc,t,number,option,sourceLink,trend,download,colors} from "./world-ui.js";
import {loadWorldCatalog,loadRegionVariables} from "./world-catalog.js";
import {searchRegions,searchMeasures} from "./atlas-query.js";
import {formulaInputs} from "./formula-engine.js";
import {calculateStudioSeries,label,localized,gapReason,studioLink,errorMessage} from "./studio-core.js";
import {comparisonState,comparisonLink,comparisonDisplay,comparisonExport,scopeLabel} from "./region-comparison.js";

const examples=[
 ["Two cities","两个城市",["US:place:3651000","US:place:0644000"]],
 ["City and state","城市与州",["US:place:0667000","US:state:06"]],
 ["Two provinces","两个省",["CN:江苏","CN:浙江"]],
 ["Across countries","跨国城市",["US:place:3651000","CN:广州"]],
 ["Four regions","四个地区",["US:state:06","US:state:48","CN:广东","CN:浙江"]]
];
let remembered="";
const viewOptions=()=>[["auto",t("Automatic","自动")],["overlay",t("Overlay","叠加曲线")],["panels",t("Side by side","并排图")],["table",t("Data table","数据表")]];
export async function comparePage(query=""){
 let world=await loadWorldCatalog();
 const s=comparisonState(query||remembered,world);
 const el=document.createElement("section");el.className="world compare-world";el.setAttribute("translate","no");
 const $=id=>el.querySelector("#rc-"+id);
 let serial=0,calc=null,display=null,focusRow=null;
 const title=()=>s.name||(world.variableMap.has(s.expression)?label(world.variableMap.get(s.expression)):s.expression);
 const setStatus=msg=>{$("status").textContent=msg};
 function remember(){
   remembered=comparisonLink(s).split("?")[1];
   if(el.isConnected)history.replaceState(history.state,"",comparisonLink(s));
   let userInputs=[];try{userInputs=formulaInputs(s.expression).filter(id=>world.variableMap.get(id)?.userDefined)}catch{}
   data.compareContext={view:"world",page:"regions",label:t("Compare regions","地区比较"),regions:[...s.regions],
     userInputs,expression:s.expression,indicator:world.variableMap.has(s.expression)?s.expression:"",from:s.from,to:s.to,common:s.common,
     period:display?.year?String(display.year):""};
   document.dispatchEvent(new Event("atlas-selection"));
 }
 function frame(){
   el.innerHTML='<header class="rc-heading"><div><h1>'+t("Compare regions","地区比较")+'</h1><p>'+t("Choose places and a measure to compare their annual observations.","选择地区和指标，比较各地的年度观测。")+'</p></div><button type="button" class="secondary" id="rc-project">'+t("Add to project","添加到项目")+'</button><button type="button" class="secondary" id="rc-copy">'+icon("link",16)+' '+t("Copy view link","复制视图链接")+'</button></header>'+
   '<div class="rc-examples" aria-label="'+t("Example selections","示例选区")+'">'+examples.map(([en,zh],i)=>'<button type="button" data-example="'+i+'">'+t(en,zh)+'</button>').join("")+'</div>'+
   '<section class="world-panel rc-config"><div class="rc-region-config"><h2>'+t("Regions","地区")+' <small id="rc-count"></small></h2><div class="rc-chips" id="rc-chips"></div>'+
   '<div class="rc-searchbar"><label>'+t("Add a region","添加地区")+'<input type="search" id="rc-find" autocomplete="off" placeholder="'+t("City, state or province","城市、州或省")+'"></label><label>'+t("Country","国家")+'<select id="rc-country">'+option("",t("Both countries","中美两国"))+option("US",t("United States","美国"))+option("CN",t("China","中国"))+'</select></label></div><div class="rc-matches" id="rc-matches"></div></div>'+
   '<div class="rc-measure"><h2>'+t("Measure","指标")+'</h2><label>'+t("Find a measure","检索指标")+'<input id="rc-query" type="search" placeholder="'+t("Population, GDP, birth rate…","人口、GDP、出生率…")+'"></label><label>'+t("Annual indicator","年度指标")+'<select id="rc-metric"></select></label><a id="rc-studio" class="world-source"></a></div></section>'+
   '<p id="rc-status" role="status"></p><div id="rc-results" aria-busy="true"></div>';
   $("find").oninput=matches;$("country").onchange=matches;
   $("find").onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();$("matches").querySelector("button:enabled")?.click()}};
   $("query").oninput=measures;
   $("metric").onchange=e=>{s.expression=e.target.value;s.name=s.expression===initialExpression?initialName:"";s.base=null;focusRow=null;refresh()};
   $("chips").onclick=e=>{const id=e.target.closest("[data-rm]")?.dataset.rm;if(!id)return;
     s.regions=s.regions.filter(g=>g!==id);s.base=null;focusRow=null;chips();refresh();$("find").focus()};
   $("matches").onclick=e=>{const id=e.target.closest("[data-add]")?.dataset.add;
     if(!id||s.regions.includes(id)||s.regions.length>=8)return;
     s.regions.push(id);s.base=null;focusRow=null;$("find").value="";chips();refresh();$("find").focus()};
   el.querySelector(".rc-examples").onclick=e=>{const button=e.target.closest("[data-example]");if(!button)return;
     s.regions=examples[Number(button.dataset.example)][2].filter(id=>world.regionMap.has(id));s.expression="population";s.name="";
     Object.assign(s,{year:null,base:null,from:"",to:"",indexed:false,common:false,layout:"auto"});focusRow=null;
     $("query").value="";$("find").value="";$("country").value="";chips();measures();refresh()};
   $("project").hidden=Boolean(data.projectReadOnly);
   $("project").onclick=()=>offerCalculation({label:s.name||world.variableMap.get(s.expression)?.name||s.expression,expression:s.expression,regions:[...s.regions],from:s.from,to:s.to,common:s.common});
   $("copy").onclick=async()=>{const url=new URL(comparisonLink({...s,base:display?.indexed?display.base:s.base,year:display?.year??s.year}),location.href).href;
     try{await navigator.clipboard.writeText(url);setStatus(t("View link copied.","视图链接已复制。"))}
     catch{let input=$("link");if(!input){input=document.createElement("input");input.id="rc-link";input.readOnly=true;input.setAttribute("aria-label",t("Comparison link","比较链接"));$("copy").after(input)}input.value=url;input.focus();input.select();setStatus(t("Copy the selected link.","请复制所选链接。"))}};
   chips();measures();
 }
 const initialExpression=s.expression,initialName=s.name;
 function measures(){
   const q=$("query").value,found=q?searchMeasures(world.variables,q,"",60):world.variables.filter(v=>v.canonical);
   let list=found.map(v=>[v.id,label(v)+(v.canonical?"":" · "+(v.country||"")+" · "+(localized(v,"description")||v.id).slice(0,70))]);
   if(!list.some(([id])=>id===s.expression))list.unshift([s.expression,title()]);
   $("metric").innerHTML=list.map(([id,name])=>option(id,name,s.expression)).join("");
 }
 function chips(){
   $("count").textContent=s.regions.length+" / 8";
   $("chips").innerHTML=s.regions.map((id,i)=>{const g=world.regionMap.get(id);return '<button type="button" data-rm="'+esc(id)+'" aria-label="'+esc(t("Remove ","移除 ")+label(g))+'"><i style="background:'+colors[i]+'"></i><span>'+esc(label(g))+'<small>'+esc(scopeLabel(g))+'</small></span><b aria-hidden="true">×</b></button>'}).join("");matches();
 }
 function matches(){
   const q=$("find").value.trim(),country=$("country").value;
   $("matches").innerHTML=s.regions.length>=8?'<small>'+t("Eight regions selected. Remove one to add another.","已选择八个地区，移除一个后可继续添加。")+'</small>':
     !(q||country)?"" : searchRegions(world,q,country,18).filter(g=>!s.regions.includes(g.id)).slice(0,6).map(g=>'<button type="button" data-add="'+esc(g.id)+'"><span>'+esc(label(g))+'</span><small>'+esc(scopeLabel(g))+' ＋</small></button>').join("")||'<small>'+t("No matching regions.","没有匹配的地区。")+'</small>';
 }
 async function refresh(){
   const token=++serial;calc=null;display=null;remember();setStatus("");const box=$("results");box.setAttribute("aria-busy","true");
   $("studio").textContent=t("Edit in Formula Studio","在公式工作台编辑")+" →";$("studio").href=studioLink(s);
   if(!s.regions.length){box.setAttribute("aria-busy","false");box.innerHTML='<div class="world-panel">'+t("Add a region to begin.","请添加地区以开始比较。")+'</div>';return}
   box.innerHTML='<div class="world-panel">'+t("Loading observations…","正在加载观测…")+'</div>';
   try{
     const ids=formulaInputs(s.expression);
     const groups=await Promise.all(s.regions.map(id=>loadRegionVariables(id,ids)));
     if(token!==serial||!el.isConnected)return;
     calc=calculateStudioSeries(s.expression,groups,s.regions.map(id=>world.regionMap.get(id)),s.from,s.to);
     render();
   }catch(e){if(token===serial){box.innerHTML='<p class="world-panel" role="alert">'+esc(errorMessage(e))+'</p>';if(s.from||s.to){const reset=document.createElement("button");reset.className="secondary";reset.textContent=t("Reset year range","重置年份范围");reset.onclick=()=>{s.from="";s.to="";refresh()};box.append(reset)}}}
   finally{if(token===serial)box.setAttribute("aria-busy","false")}
 }
 function render(){
   if(!calc)return;
   display=comparisonDisplay(calc,s);
   const d=display,shared=d.shared,box=$("results"),unit=d.indexed?t("Index","指数")+" · "+d.base+" = 100":d.charts.find(x=>x.rows.some(p=>Number.isFinite(p.value)))?.unit||"";
   const ascending=[...d.shown].sort((a,b)=>a-b),values=d.charts.flatMap(x=>x.rows.map(p=>p.value).filter(Number.isFinite));
   const domain=shared&&values.length?[Math.min(...values),Math.max(...values)]:undefined;
   const points=d.charts.map(x=>new Map(x.rows.map(r=>[r.year,r])));
   const canChart=values.length>0;
   const axisText=shared?t("Shared scale","统一标尺"):t("Individual value scales","各图独立数值标尺");
   const table=()=>'<div class="world-scroll rc-table" tabindex="0" role="region" aria-label="'+t("Observations by year and region","各年各地区观测")+'"><table><caption>'+esc(title())+'</caption><thead><tr><th scope="col">'+t("Year","年份")+'</th>'+d.charts.map(x=>'<th scope="col">'+esc(x.name)+'<small>'+esc(d.indexed?unit:x.unit)+'</small></th>').join("")+'</tr></thead><tbody>'+d.shown.map(y=>'<tr><th scope="row">'+y+'</th>'+points.map((m,i)=>'<td><button type="button" data-point="'+i+'" data-y="'+y+'">'+number(m.get(y)?.value)+'</button></td>').join("")+'</tr>').join("")+'</tbody></table></div>';
   const chart=()=>d.layout==="overlay"?trend(d.charts,unit,{inspect:true,years:ascending,patterns:true}):'<div class="rc-panels">'+d.charts.map((x,i)=>'<article><h3><i style="background:'+colors[i]+'"></i>'+esc(x.name)+'</h3><small>'+esc(x.unit)+' · '+axisText+'</small>'+trend([x],x.unit,{inspect:true,years:ascending,domain,offset:i,legend:false,patterns:true})+'</article>').join("")+'</div>';
   box.innerHTML='<section class="world-panel rc-reading"><div class="rc-result-title"><div><h2>'+esc(title())+'</h2><p>'+esc(d.common.length?t("Common years","共同有值年份")+" · "+d.common.length+" ("+d.common.at(-1)+"–"+d.common[0]+")":t("No common year with reported values.","没有均有数值的共同年份。"))+'</p></div><button type="button" class="secondary" id="rc-export">'+icon("download",15)+' CSV</button></div>'+
     '<div class="rc-viewbar"><div class="rc-segment" role="group" aria-label="'+t("Comparison layout","比较布局")+'">'+viewOptions().map(([k,v])=>'<button type="button" data-layout="'+k+'" aria-pressed="'+(s.layout==="auto"?k==="auto":d.layout===k)+'" '+(k==="overlay"&&!shared?"disabled":"")+'>'+v+'</button>').join("")+'</div><label>'+t("Value scale","数值尺度")+'<select id="rc-scale">'+option("level",t("Reported values","原始数值"),d.indexed?"":"level")+'<option value="index" '+(d.indexed?"selected ":"")+(!d.canIndex?"disabled":"")+'>'+t("Index · base = 100","指数 · 基年 = 100")+'</option></select></label>'+
     (d.indexed?'<label>'+t("Base year","基年")+'<select id="rc-base">'+d.bases.map(y=>option(String(y),y,String(d.base))).join("")+'</select></label>':"")+'</div>'+
     '<div class="rc-qualifier">'+d.notes.filter(Boolean).map(n=>'<p>'+esc(n)+'</p>').join("")+(!shared?'<p>'+t("Original values are available in separate panels and the table.","可在并排图及数据表中查看各自的原始数值。")+'</p>':"")+
     (!d.canIndex?'<p>'+t("An index needs compatible measures and a positive value for every region in the same base year.","计算指数要求指标可比，且所有地区在同一基年有正值。")+'</p>':"")+'</div>'+
     '<div class="rc-chart">'+(d.layout==="table"?table():canChart?'<div class="rc-axis">'+esc(d.layout==="overlay"?unit:axisText)+'</div>'+chart():'<p>'+t("No numeric observations in this selection.","此选项没有数值观测。")+'</p>')+'</div>'+
     '<div class="rc-period"><label>'+t("Inspect year","查看年份")+'<select id="rc-year" '+(!d.shown.length?"disabled":"")+'>'+d.shown.map(y=>option(String(y),y,String(d.year))).join("")+'</select></label><label class="rc-check"><input type="checkbox" id="rc-common" '+(s.common?"checked":"")+'>'+t("Only years with all values","仅各地都有数值的年份")+'</label><details id="rc-range"><summary>'+t("Year range","年份范围")+'</summary><form><label>'+t("From","起始年")+'<input type="number" id="rc-from" min="1800" max="2200" value="'+esc(s.from)+'"></label><label>'+t("Through","结束年")+'<input type="number" id="rc-to" min="1800" max="2200" value="'+esc(s.to)+'"></label><button class="secondary">'+t("Apply","应用")+'</button></form></details></div>'+
     '<div id="rc-values" class="rc-values"></div><section id="rc-evidence" tabindex="-1"></section></section>';
   function inspect(i,y){
     const x=calc.series[i],row=d.maps[i].get(y);
     if(!x)return;
     const evidence=(row?.evidence||[]).map(e=>'<li><code>'+esc(e.variable)+'</code> · '+esc(e.year)+' · '+number(e.inputValue)+' '+esc(e.inputUnit)+
       (e.moe!=null?' · 90% MOE ±'+number(e.moe):"")+(e.ci95?' · 95% CI '+esc(e.ci95.join(" – ")):"")+' '+sourceLink(e.sourceUrl,e.sourceName)+
       '<small>'+esc(e.sourceDefinition||e.missingReason||"")+'</small></li>').join("");
     $("evidence").innerHTML='<h3>'+esc(x.name)+' · '+y+'</h3><p>'+esc(localized(x.region,"boundary"))+'</p><p>'+t("Reported result","原始结果")+' · '+number(row?.value)+' '+esc(x.unit)+'</p><p>'+esc(gapReason(row,x.fields)||"")+'</p>'+(evidence?'<ul>'+evidence+'</ul>':"");
     focusRow={i,y};
   }
   function yearValues(y){
     $("values").innerHTML=d.charts.map((x,i)=>'<button type="button" data-point="'+i+'" data-y="'+(y??"")+'" '+(y===null?"disabled":"")+'><span>'+esc(x.name)+'</span><strong>'+number(points[i].get(y)?.value)+'</strong><small>'+esc(d.indexed?unit:x.unit)+' · '+esc(y??"—")+'</small></button>').join("");
     for(const dot of box.querySelectorAll("[data-chart-year]"))dot.classList.toggle("chosen-year",Number(dot.dataset.chartYear)===y);
   }
   yearValues(d.year);
   if(focusRow&&d.shown.includes(focusRow.y)&&focusRow.i<d.charts.length)inspect(focusRow.i,focusRow.y);
   $("year").onchange=e=>{s.year=Number(e.target.value);d.year=s.year;focusRow=null;$("evidence").replaceChildren();yearValues(s.year);remember()};
   box.onclick=e=>{const b=e.target.closest("[data-layout],[data-point],[data-chart-year]");if(!b)return;
     if(b.dataset.layout){s.layout=b.dataset.layout;render();box.querySelector('[data-layout="'+s.layout+'"]').focus();return}
     const idx=Number(b.dataset.point??b.dataset.chartRegion),y=Number(b.dataset.y??b.dataset.chartYear);if(!d.shown.includes(y))return;
     s.year=y;d.year=y;$("year").value=String(y);yearValues(y);inspect(idx,y);remember();$("evidence").focus({preventScroll:true});$("evidence").scrollIntoView({block:"nearest"})};
   $("scale").onchange=e=>{s.indexed=e.target.value==="index";render();$("scale").focus()};
   if($("base"))$("base").onchange=e=>{s.base=Number(e.target.value);render();$("base").focus()};
   $("common").onchange=e=>{s.common=e.target.checked;render();$("common").focus()};
   $("range").querySelector("form").onsubmit=e=>{e.preventDefault();const from=$("from").value,to=$("to").value;if(from&&to&&+from>+to){setStatus(t("The start year exceeds the end year.","起始年晚于结束年。"));return}s.from=from;s.to=to;focusRow=null;refresh()};
   $("export").onclick=()=>download("civic-atlas-regional-comparison.csv",comparisonExport(calc,s,d));remember();
 }
 return {el,mount(){frame();refresh();
   el.addEventListener("atlas-language",()=>{const a=$("find").value,b=$("query").value,c=$("country").value;frame();$("find").value=a;$("query").value=b;$("country").value=c;matches();measures();refresh()});
   const updates=async()=>{const next=await loadWorldCatalog();if(el.isConnected){world=next;refresh()}};
   document.addEventListener("atlas-private-updated",updates);
   document.addEventListener("atlas-route",()=>{serial++;document.removeEventListener("atlas-private-updated",updates)},{once:true})}};
}
