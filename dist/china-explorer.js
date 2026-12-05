import {comparisonMeasureCN} from "./world-catalog.js";
import {data} from "./data.js";
import {isChinese} from "./locale-runtime.js";
import {esc,t,number,option,sourceLink,trend,download} from "./world-ui.js";
import {loadWorldCatalog,loadChinaSourceRows,loadWorldSeries} from "./world-catalog.js";

const label=r=>isChinese()?r.name:(r.nameEn||r.name)+(r.nameEn?" · "+r.name:"");
const keyLink=(r,m)=>"#china/"+encodeURIComponent(r)+ (m?"/"+encodeURIComponent(m):"");
const displayMetric=m=>(isChinese()?m.name:(m.nameEn||m.name))+" · "+m.unit;
const types={province:["Province-level","省级"],city:["City","城市"],supplemental:["Other and historical","补充及历史地区"]};
const categories={"房地产":"Housing","社会运行":"Social services and infrastructure","财政债务":"Public finance and debt","人口民生":"Population and wellbeing","医疗卫生":"Health","产业贸易":"Industry and trade","经济总量":"Economy","就业收入":"Employment and income"};
const statuses={"已采集":"Reported","单位已订正":"Unit corrected","原表合计不符":"Source totals differ","原表未单列":"Not separately reported","原表留白":"Blank in source","原表空白":"Blank in source","原表空缺":"Missing in source"};
const statusLabel=s=>isChinese()?s:statuses[s]||s;
const categoryLabel=c=>isChinese()?c:categories[c]||c;
const metricWords=m=>[m.name,m.nameEn,m.unit,m.basis,m.category,categories[m.category],/生产总值/.test(m.name)?"GDP gross domestic product":""].join(" ").toLowerCase();
function regionType(r){return r.municipality?t("Province-level municipality","直辖市"):t(...(types[r.level]||types.supplemental))}
export function matchChinaRegions(regions,query,level="") {
 const q=query.trim().toLowerCase();
 return regions.filter(r=>(!level || (level==="target"?r.target:level==="city"?r.level==="city"||r.municipality:r.level===level))
   && [r.name,r.nameEn].join(" ").toLowerCase().includes(q));
}
const title=(k,en,zh)=>'<div class="world-title"><div class="world-kicker">'+esc(k)+'</div><h1>'+t(en,zh)+'</h1></div>';
function stats(i){
 const s=i.summary;
 return '<div class="world-stats">'+[[s.targetRegions,t("target regions","目标地区")],[s.metrics,t("indicator names","指标名称")],[s.numeric,t("published values","有值观测")],[s.gaps,t("source gaps","来源缺值")]].map(([v,n])=>'<div><strong>'+number(v)+'</strong><span>'+n+'</span></div>').join("")+'</div>';
}
function regionList(el,i,state){
 el.innerHTML=title("JINGWEI  /  经纬观测","China regions","中国地区") + stats(i)+'<div class="world-filters"><label>'+t("Find a region","查找地区")+'<input id="cn-find" type="search" placeholder="'+t("Name in English or Chinese","输入中文或英文名称")+'"></label><label>'+t("Region group","地区分类")+'<select id="cn-level">'+option("",t("All published regions","全部已发布地区"))+option("target",t("Target regions","目标地区"))+Object.entries(types).map(([k,v])=>option(k,k==="city"?t("Target cities and municipalities","目标城市及直辖市"):t(...v))).join("")+'</select></label></div><div class="world-regions"></div>';
 const input=el.querySelector("#cn-find"),level=el.querySelector("#cn-level");
 input.value=state.query;level.value=state.level;
 const draw=()=>{state.query=input.value;state.level=level.value;
 const rows=matchChinaRegions(i.regions,state.query,state.level);
 el.querySelector(".world-regions").innerHTML=rows.map(r=>'<a class="world-region" href="'+keyLink(r.id)+'"><b>'+esc(label(r))+'</b><small>'+esc(regionType(r))+' · '+number(r.numeric)+' '+t("values","个数值")+'</small></a>').join("")||'<p>'+t("No regions match.","无匹配地区。")+'</p>';};
 el.querySelector("input").oninput=el.querySelector("select").onchange=draw;draw();
}
// Order a mixed-frequency evidence table by the end of its reporting period.
// At the same end date show the annual, quarter and month in that order.
function periodKey(value) {
 const text=String(value),m=/^(\d{4})(?:-(?:Q([1-4])|(0?[1-9]|1[0-2])))?$/.exec(text);
 if(!m)return -1;
 const month=m[2]?Number(m[2])*3:m[3]?Number(m[3]):12;
 return Number(m[1])*1000+month*10+(m[2]?1:m[3]?0:2);
}
export const sortSourceRows=rows=>[...rows].sort((a,b)=>periodKey(b[0])-periodKey(a[0])||
 String(a[0]).localeCompare(String(b[0]))||String(b[6]||"").localeCompare(String(a[6]||""))||a[4]-b[4]);

export function chinaTrendRows(series) {
 return series.observations.map(row=>({year:row.year,value:row.value===null?null:row.originalValue}));
}

export function chinaExportRows(region,metric,raw,sources,release) {
 const header=["region","indicator","basis","unit","period","value","source_url","status","observation_id","sha256","retrieved_at","older_snapshot","credit","terms","source_id","source_title","publisher","catalogue","release","series_id"];
 return [header,...raw.map(([period,value,id,status,observation,hash,retrieved,older])=>{
   const s=sources[id]||{};
   return [region.name,metric.name,metric.basis,metric.unit,period,value,s.url,status,observation,hash,retrieved,!!older,
     s.credit,s.terms,id,s.title,s.publisher,s.catalogue,release,metric.id];
 })];
}

function observationTable(rows,sources,notes){
 return '<div class="world-scroll"><table><thead><tr>'+[
   t("Period","观测期"),t("Original value","原始值"),t("Status","状态"),t("Source and evidence","来源及证据")
 ].map(x=>'<th>'+x+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>{
   const [period,value,id,status,observation,hash,retrieved,older]=row,s=sources[id]||{};
   const note=notes.get(String(period)),extra=note?'<br>'+esc(note):'';
   const links=[sourceLink(s.url,t("Original source","原始来源"))];
   if(s.catalogue&&s.catalogue!==s.url)links.push(sourceLink(s.catalogue,t("Source catalogue","来源目录")));
   if(s.terms)links.push(sourceLink(s.terms,t("Terms of use","使用条款")));
   return '<tr><td>'+esc(period)+'</td><td>'+esc(Number.isFinite(value)?String(value):"—")+'</td><td>'+esc(statusLabel(status))+
     (older?' · '+t("earlier vintage","较早版本"):'')+extra+'</td><td><details><summary>'+esc(s.title||s.publisher||id)+
     '</summary><p>'+links.join(' · ')+'</p><p>'+esc(s.credit||s.publisher||"")+'</p><p>'+
     t("Retrieved","获取于")+' '+esc(retrieved)+' · '+t("Observation","观测")+' #'+esc(observation)+
     '</p><p>SHA-256 <code>'+esc(hash||"—")+'</code></p></details></td></tr>';
 }).join("")+'</tbody></table></div>';
}

async function regionView(el,world,regionId,metricId,remember,state){
 const i=world.china,r=i.regions.find(g=>g.id===regionId);
 if(!r)throw Error(t("Unknown China geography.","未知中国地区。"));
 const raw=await loadChinaSourceRows(world,regionId),ids=Object.keys(raw);
 const available=ids.map(id=>i.metrics[id]).sort((a,b)=>displayMetric(a).localeCompare(displayMetric(b),isChinese()?"zh-CN":"en")||a.basis.localeCompare(b.basis,"zh-CN"));
 const options={chinaIndexUrl:world.indexUrl};
 const gdp=metricId?null:await loadWorldSeries("CN:"+r.id,"gdp",options);
 let selected=metricId||(gdp?.available?gdp.nativeId:null)||available.find(m=>raw[m.id].some(x=>Number.isFinite(x[1])))?.id||available[0]?.id;
 let revision=0;
 el.innerHTML='<div class="world-kicker"><a href="#china-regions">'+t("China regions","中国地区")+'</a> / '+esc(regionType(r))+
   '</div><h1>'+esc(label(r))+'</h1><div class="world-filters"><label>'+t("Geography","地区")+'<select id="cn-region">'+
   i.regions.map(g=>option(g.id,label(g)+" · "+regionType(g),r.id)).join("")+'</select></label><label>'+
   t("Find an indicator","检索指标")+'<input id="cn-query" type="search" placeholder="'+t("Name, unit or reporting basis","名称、单位或统计口径")+
   '"></label></div><label>'+t("Indicator and reporting basis","指标与统计口径")+'<select id="cn-indicator"></select></label><div id="cn-series"></div>';
 const selector=el.querySelector("#cn-indicator"),panel=el.querySelector("#cn-series");
 function fill(q) {
   const matches=available.filter(m=>metricWords(m).includes(q.trim().toLowerCase()));
   selector.innerHTML=matches.map(m=>option(m.id,displayMetric(m)+" · "+m.basis,selected)).join("");
   selector.disabled=!matches.length;
   if(!q&&selected&&!Object.hasOwn(raw,selected))selector.selectedIndex=-1;
 }
 async function show(id) {
   const version=++revision;
   if(!Object.hasOwn(raw,id)||!Object.hasOwn(i.metrics,id)){
     panel.innerHTML='<p class="world-empty">'+t("No matching series for this region.","该地区无匹配序列。")+'</p>';return;
   }
   const metric=i.metrics[id],all=sortSourceRows(raw[id]),series=await loadWorldSeries("CN:"+r.id,id,options);
   if(version!==revision)return;
   const rows=chinaTrendRows(series),notes=new Map();
   for(const row of series.records){
     if(row.additionalEvidence?.length){
       const conflicting=row.reason?.includes("Conflicting");
       notes.set(row.period,conflicting?t("Conflicting observations; excluded from calculations","观测值冲突，计算时留空"):
         t("Matching observations from multiple records","多条记录一致"));
     }
   }
   const query=new URLSearchParams({r:"CN:"+r.id,e:id});
   const compare=new URLSearchParams({r:"CN:"+r.id,e:comparisonMeasureCN(world,world.regionMap.get("CN:"+r.id),raw,id)});
   panel.innerHTML='<article class="world-panel"><div class="world-kicker">'+esc(categoryLabel(metric.category))+'</div><h2>'+esc(displayMetric(metric))+
     '</h2><p>'+esc(metric.basis)+'</p>'+(rows.length?trend([{name:label(r),rows}],metric.unit):'')+
     '<div class="world-actions">'+(series.annualCount?'<a class="secondary" href="#regions?'+esc(compare.toString())+'">'+t("Compare this region","比较此地区")+'</a>':"")+(rows.some(p=>p.value!==null)?'<a class="secondary" href="#lab?'+esc(query.toString())+'">'+
     t("Use in formula studio","在公式工作台中使用")+'</a>':'')+'<button class="secondary" id="cn-csv">'+t("Download series CSV","导出序列 CSV")+
     '</button></div></article><h2>'+t("Source observations","来源观测")+' <small>'+number(all.length)+'</small></h2>'+observationTable(all,i.sources,notes);
   panel.querySelector("#cn-csv").onclick=()=>download("jingwei-"+r.id+"-"+id+".csv",chinaExportRows(r,metric,all,i.sources,i.release));
 }
 function choose(id) {
   selected=id;
   if(id){history.replaceState(history.state,"",keyLink(r.id,id));document.dispatchEvent(new Event("atlas-selection"));remember(id)}
   show(id).catch(e=>panel.textContent=e.message);
 }
 el.querySelector("#cn-region").onchange=e=>location.hash=keyLink(e.target.value);
 const search=el.querySelector("#cn-query");search.value=state.query;
 search.oninput=()=>{state.query=search.value;fill(state.query);choose(selector.value)};
 selector.onchange=()=>choose(selector.value);
 fill(state.query);await show(state.query?selector.value:selected);
}
const publicConsole="https://linkbag.github.io/jingwei-macro/";
let connectedConsole=null;

async function localAction(action,method) {
 const res=await fetch("/api/china/"+action,{method,cache:"no-store"});
 if(!res.headers.get("content-type")?.includes("json"))throw Error(t("Start the local workstation to use collection controls.","请先启动本地工作站。"));
 const body=await res.json();
 if(!res.ok)throw Error(body.error||t("The workstation request failed.","工作站请求失败。"));
 return body;
}
export function localConsoleURL(input){
 const u=new URL(input);
 if(u.protocol!=="http:"||!["127.0.0.1","localhost","[::1]"].includes(u.hostname)||u.username||u.password)throw Error(t("Invalid local console address.","本地控制台地址无效。"));
 return u.href;
}
async function connectConsole(button,status){
 button.disabled=true;
 try{
   status.textContent=t("Connecting to Jingwei…","正在连接经纬工作站…");
   const {url}=await localAction("console","POST");
   connectedConsole=localConsoleURL(url);
   if(button.isConnected){
     if(location.hash==="#china-console/local")nativeConsole(button.closest("section.world"),connectedConsole);
     else location.hash="#china-console/local";
   }
 }catch(error){status.textContent=error.message;button.disabled=false}
}
function sources(el,i,state){
 const local=data.chinaWorkstation===true;
 const distribution=i.distribution==="public"?t("Reviewed public release","经审核的公开版本"):t("Local ledger snapshot","本机台账快照");
 el.innerHTML=title("JINGWEI  /  经纬观测","Sources & collection","数据来源与采集")+
   '<section class="world-panel"><h2>'+t("China data collection","中国数据采集")+'</h2><p>'+
   (local?t("Run the Jingwei collectors and review documents in the local console, then synchronize its ledger to update this atlas.","在本地经纬控制台运行采集器、审阅原件，然后同步台账以更新本图集。"):
   t("Browse the published evidence here. Collection and ledger synchronization are available in the local workstation.","这里可浏览公开证据。本地工作站支持运行采集器与同步台账。"))+
   '</p><p>'+esc(distribution)+' · '+esc(i.generatedAt)+' · '+sourceLink(i.attribution,t("Source credits","来源署名"))+'</p><div class="world-actions">'+
   (local?'<button id="cn-console" class="secondary" disabled>'+t("Open local console","打开本地控制台")+'</button><button id="cn-sync" class="secondary" disabled>'+
   t("Synchronize local ledger","同步本机台账")+'</button>':'')+'<a class="secondary" href="#china-console">'+t("Jingwei research views","经纬专题研究")+
   '</a> '+sourceLink("https://github.com/linkbag/civic-atlas/blob/main/docs/WORLD-DATA.md",t("Set up manual collection","配置手动采集"))+'</div><p id="cn-state" role="status"></p></section><h2>'+t("Source directory","来源目录")+' <small>'+number(i.summary.sources)+'</small></h2>'+
   '<input aria-label="'+t("Filter sources","筛选来源")+'" placeholder="'+t("Search title or publisher","检索标题或发布机构")+
   '"><div class="cn-source-list"></div><button class="secondary" id="cn-more">'+t("Show more","显示更多")+'</button>';
 const input=el.querySelector("input");input.value=state.query;
 function draw(){
   const q=state.query.trim().toLowerCase();
   const matches=Object.values(i.sources).filter(s=>[s.publisher,s.title,s.credit,s.url].join(" ").toLowerCase().includes(q));
   el.querySelector(".cn-source-list").innerHTML=matches.slice(0,state.limit).map(s=>'<p>'+sourceLink(s.url,s.title)+'<br><small>'+esc(s.credit||s.publisher)+
     (s.catalogue&&s.catalogue!==s.url?' · '+sourceLink(s.catalogue,t("Catalogue","目录")):'')+(s.terms?' · '+sourceLink(s.terms,t("Terms","条款")):'')+'</small></p>').join("")||t("No sources match.","无匹配来源。");
   el.querySelector("#cn-more").hidden=state.limit>=matches.length;
 }
 input.oninput=()=>{state.query=input.value;state.limit=30;draw()};
 el.querySelector("#cn-more").onclick=()=>{state.limit+=40;draw()};
 draw();
 if(!local)return;
 const status=el.querySelector("#cn-state"),sync=el.querySelector("#cn-sync"),open=el.querySelector("#cn-console");
 open.onclick=()=>connectConsole(open,status);
 async function monitor(afterSync=false){
   if(!status.isConnected)return;
   const s=await localAction("status","GET");
   if(!status.isConnected)return;
   sync.disabled=!s.configured||s.running;open.disabled=!s.configured;
   if(s.running){
     status.textContent=t("Synchronizing the local ledger…","正在同步本机台账…");
     setTimeout(()=>monitor(true).catch(e=>status.textContent=e.message),1600);
   }else if(s.error)status.textContent=s.error;
   else if(s.indexUrl&&s.indexUrl!==data.chinaIndexUrl)location.reload();
   else if(afterSync)status.textContent=t("Ledger synchronized. This snapshot is current.","台账已同步。当前已是最新快照。");
   else status.textContent=s.configured?t("Local ledger connected.","本机台账已连接。"):
     t("Install the China collectors with Python 3.12 (python ops/install_jingwei.py), then restart the workstation. To use an existing installation, start it with --jingwei-root PATH.","使用 Python 3.12 运行 python ops/install_jingwei.py 安装中国采集器，然后重启工作站。如已有经纬工作站，请用 --jingwei-root PATH 指向其目录。");
 }
 sync.onclick=async()=>{try{sync.disabled=true;await localAction("sync","POST");await monitor(true)}catch(e){sync.disabled=false;status.textContent=e.message}};
 return ()=>monitor().catch(e=>status.textContent=e.message);
}
function nativeConsole(el,url){el.innerHTML=title("JINGWEI  /  经纬观测","Jingwei research console","经纬研究控制台")+'<p><a href="#china-sources">'+t("Sources & collection","数据来源与采集")+'</a> · '+sourceLink(url,t("Open console in a tab","在标签页中打开控制台"))+'</p><iframe class="world-frame" title="Jingwei Macro" src="'+esc(url)+'"></iframe>'}
export async function chinaPage(view,regionId,metricId){
 const world=await loadWorldCatalog(),i=world.china,el=document.createElement("section");el.className="world";el.setAttribute("translate","no");
 const state={query:"",level:"",limit:30};
 let onMount=null;
 const paint=async()=>{if(view==="china-regions")regionList(el,i,state);else if(view==="china-sources")onMount=sources(el,i,state);else if(view==="china-console"){
   if(regionId!=="local"||!data.chinaWorkstation)nativeConsole(el,publicConsole);
   else if(connectedConsole)nativeConsole(el,connectedConsole);
   else{
     el.innerHTML=title("JINGWEI  /  经纬观测","Local Jingwei console","本地经纬控制台")+'<a href="#china-sources">'+t("Sources & collection","数据来源与采集")+'</a><div class="world-actions"><button id="cn-connect" class="secondary">'+t("Connect to the local console","连接本地控制台")+'</button></div><p role="status"></p>';
     const button=el.querySelector("#cn-connect");button.onclick=()=>connectConsole(button,el.querySelector("[role=status]"));
   }
 }else if(regionId)await regionView(el,world,regionId,metricId,id=>{metricId=id},state);else{
 el.innerHTML=title("中国  /  JINGWEI MACRO","China observatory","中国区域观察站")+'<p class="world-lead">'+t("Explore provincial and city data with the reporting basis, original units, and source behind each observation.","探索各省市宏观数据，查看每条观测的统计口径、原始单位及来源。")+'</p>'+stats(i)+'<div class="world-actions"><a class="primary" href="#china-regions">'+t("Browse regions","浏览地区")+'</a><a class="secondary" href="#lab">'+t("Compare & derive indicators","比较与计算指标")+'</a></div><h2>'+t("Province-level regions","省级地区")+'</h2><div class="world-regions">'+i.regions.filter(r=>r.level==="province").map(r=>'<a class="world-region" href="'+keyLink(r.id)+'"><b>'+esc(label(r))+'</b><small>'+esc(r.firstYear??"—")+' – '+esc(r.lastYear??"—")+' · '+number(r.numeric)+' '+t("values","个数值")+'</small></a>').join("")+'</div>';
 }if(el.isConnected)onMount?.()};await paint();return {el,mount(){el.addEventListener("atlas-language",()=>paint().catch(e=>el.textContent=e.message));onMount?.()}};
}
