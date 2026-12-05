import {$,data,esc,icon,loadPrivateCatalog,syncResearchRelease} from "./data.js";
import {isChinese,language,t} from "./locale-runtime.js";

const endpoint="/api/private/";
const sessionKey="civic-atlas.private-thread";
const drafts=new Map();
const f=n=>n==null?"—":new Intl.NumberFormat(language(),{maximumFractionDigits:6}).format(n);
const when=s=>s?new Date(s).toLocaleString(language(),{dateStyle:"medium",timeStyle:"short"}):"";
const localLink=(path,label)=>'<a class="pr-link" href="'+esc(path)+'">'+esc(label)+' '+icon("arrow",13)+'</a>';
function external(url,label){
  if(typeof url!=="string"||!url.startsWith("https://"))return "";
  return '<a class="source-link" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+' '+icon("external",12)+'</a>';
}
function sourceLinks(e){
  const source=e.sourceUrl||e.rows?.[0]?.sourceUrl;
  return [external(source,t("Official source","官方来源")),e.atlasUrl?.startsWith("#")?localLink(e.atlasUrl,t("View in atlas","在图集中查看")):""].filter(Boolean).join(" · ");
}
async function api(path,options={}){
  const r=await fetch(endpoint+path,{cache:"no-store",...options});
  const body=await r.json();
  if(!r.ok)throw Error(body.error||("HTTP "+r.status));
  return body;
}
const inline=value=>esc(value).replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>").replace(/\x60([^\x60]+)\x60/g,"<code>$1</code>");
function narrative(text){
  // Only presentation markup is generated here. All model-authored text is escaped.
  const lines=String(text||"").split(/\r?\n/),out=[];
  const cells=line=>line.trim().replace(/^\||\|$/g,"").split("|").map(s=>s.trim());
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();if(!line)continue;
    if(line.includes("|")&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1]||"")){
      const header=cells(line);let rows="";
      for(i+=2;i<lines.length&&lines[i].includes("|");i++)rows+="<tr>"+cells(lines[i]).map(c=>"<td>"+inline(c)+"</td>").join("")+"</tr>";
      i--;out.push('<div class="table-wrap"><table><thead><tr>'+header.map(c=>"<th>"+inline(c)+"</th>").join("")+"</tr></thead><tbody>"+rows+"</tbody></table></div>");
    }else if(/^#{1,5}\s/.test(line)){out.push("<h3>"+inline(line.replace(/^#+\s+/,""))+"</h3>");}
    else if(/^[-*]\s/.test(line)){let items="";while(i<lines.length&&/^[-*]\s/.test(lines[i].trim())){items+="<li>"+inline(lines[i].trim().slice(2))+"</li>";i++}i--;out.push("<ul>"+items+"</ul>");}
    else out.push("<p>"+inline(line)+"</p>");
  }
  return out.join("");
}
const toolNames={
  inspect_workspace:["Review active workspace","核对当前工作区"],catalog_search:["Search the atlas","检索图集"],
  read_atlas_series:["Read source series","读取来源序列"],calculate_indicator:["Evaluate formula","计算公式"],
  read_project:["Read selected project","读取所选项目"],create_project:["Create project","创建项目"],edit_project:["Save project edit","保存项目更改"],propose_project_edit:["Prepare project proposal","生成项目提案"],
  save_indicator:["Save private indicator","保存私有指标"],list_saved_indicators:["Read private indicators","读取私有指标"],
  sync_china:["Synchronize Jingwei","同步经纬台账"],china_sync_status:["Check ledger status","查询台账状态"],
  find_geographies:["Find places","匹配地区"], search_indicators:["Search indicators","检索指标"],
  search_sources:["Search official sources","检索官方来源"],
  review_series:["Review observations","核对观测值"],audit_release:["Audit snapshot","核验快照"],
  search_census:["Search Census tables","检索人口普查局表格"],collect_census:["Fetch Census observations","获取人口普查局观测值"],
  save_observations:["Save verified data","保存已核验数据"],read_briefs:["Read saved briefs","读取研究简报"],
  save_brief:["Save research brief","保存研究简报"],refresh_status:["Check refresh status","查询采集状态"],
  refresh_atlas:["Start source refresh","启动采集"],
};
export function evidence(e){
  if(e.kind==="workspace")return '<p>'+esc([e.label,...(e.regions||[]),e.expression].filter(Boolean).join(" · "))+'</p>';
  if(e.kind==="library")return (e.indicators||[]).map(v=>'<p>'+localLink(v.atlasUrl,v.name)+' · v'+esc(v.version)+'</p>').join("")||t("No saved private indicators.","尚无已保存私有指标。");
  if(e.kind==="china_collection")return '<p>'+esc(e.running?t("Collection running","采集运行中"):t("Collector idle","采集器空闲"))+' · '+esc(e.adapter||(e.adapters||[]).join(", "))+'</p>'+(e.lastRuns||[]).slice(0,3).map(r=>'<small>'+esc(r.adapter+" · "+r.status+" · "+(r.finished_at||r.started_at||""))+'</small>').join("<br>")+sourceLinks(e);
  if(e.kind==="sync")return '<p>'+esc(e.error||(e.running?t("Synchronization is running.","正在同步。"):e.configured?t("Ledger configured. Collector idle.","已配置台账，当前空闲。"):t("No local ledger configured.","尚未配置本地台账。")))+'</p>'+sourceLinks(e);
  if(e.kind==="analysis")return '<p><code>'+esc(e.expression)+'</code></p><p>'+esc(isChinese()?e.comparisonZh:e.comparison)+'</p>'+localLink(e.atlasUrl,t("Open calculation in Studio","在工作台打开计算"))+evidence({...e,kind:"series",atlasUrl:""});
  if(e.kind==="directory"||e.kind==="definitions")return '<p>'+e.matches.slice(0,10).map(m=>(external(m.url,m.name)||(m.atlasUrl?.startsWith("#")?localLink(m.atlasUrl,(isChinese()?m.nameZh:"")||m.name):esc(m.line||(isChinese()?m.nameZh:"")||m.name)))+" <code>"+esc(m.variable||m.id)+"</code>").join(" · ")+'</p>'+sourceLinks(e);
  if(e.kind==="audit")return '<p><code>'+esc(e.release)+'</code> · '+f(e.geographies)+' '+t("geographies verified","个地区通过核验")+'</p><p>'+t("Annual observations","年度观测数")+' '+f(e.counts.observations)+' · '+t("Monthly and quarterly observations","月度及季度观测数")+' '+f(e.counts.monitorObservations)+'</p>'+sourceLinks(e);
  if(e.kind==="refresh")return refreshReceipt(e);
  const allRows=e.rows||e.observations||[], rows=allRows.slice(0,40), unit=e.unit||e.definition?.unit||"";
  const heading=e.name||e.definition?.line||"",showCI=rows.some(r=>Array.isArray(r.ci95)),showMOE=rows.some(r=>Object.hasOwn(r,"moe"));
  let body=rows.map(r=>{
    const bounds=Array.isArray(r.ci95)&&r.ci95.every(Number.isFinite)?r.ci95.map(f).join(" – "):"—";
    const gap=[r.gap,r.note,...(r.notes||[])].filter(Boolean).join(" · ");
    const period=String(r.year||r.period), periodLink=external(r.sourceUrl,period)||esc(period);
    return "<tr><td>"+esc(r.place||e.place||r.geo)+"</td><td>"+periodLink+"</td><td>"+f(r.value)+(!unit&&r.unit?" "+esc(r.unit):"")+(gap?'<small>'+esc(gap)+'</small>':"")+"</td>"+
      (showMOE?"<td>"+f(r.moe)+"</td>":"")+(showCI?"<td>"+esc(bounds)+"</td>":"")+"</tr>";
  }).join("");
  return '<div class="pr-evidence"><b>'+esc(heading)+'</b><div class="pr-meta">'+esc(e.definition?.universe||e.frequency||"")+' · '+esc(unit)+'</div>'+
    (body?'<div class="table-wrap"><table><thead><tr><th>'+t("Place","地区")+'</th><th>'+t("Period","观测期")+'</th><th>'+t("Estimate","估计值")+'</th>'+(showMOE?'<th>'+t("90% MOE","90% 误差幅度")+'</th>':'')+(showCI?'<th>'+t("95% CI","95% 置信区间")+'</th>':'')+'</tr></thead><tbody>'+body+'</tbody></table></div>':"")+
    (allRows.length>rows.length?'<p>'+t('Showing the first','当前显示前')+' '+f(rows.length)+' / '+f(allRows.length)+' '+t('observations.','条观测。')+'</p>':'')+sourceLinks(e)+'</div>';
}
function refreshReceipt(r){
  return '<p>'+t(r.running?"Collection is running.":"Collector is idle.",r.running?"采集任务运行中。":"采集器当前空闲。")+'</p>'+(r.last?.status?'<p>'+t("Last finished run","上一次已结束的采集")+' · '+esc(r.last.status)+' · '+esc(when(r.last.finished))+(r.last.release?' · <code>'+esc(r.last.release)+'</code>':'')+(r.last.reason?'<br>'+esc(r.last.reason):'')+'</p>':'')+localLink("#sources",t("Open collection status","打开采集状态"));
}
function outcome(s){
  const r=s.result||{};
  if(s.status==="failed")return '<p class="pr-error">'+esc(r.error)+'</p>';
  if(s.status==="running")return '<p>'+t("Working…","处理中…")+'</p>';
  if(r.ref||r.kind==="sync"||r.kind==="china_collection")return evidence(r);
  if(r.kind==="project_change")return localLink(r.atlasUrl,r.status==="pending"?t("Review proposed edit","审核更改提案"):t("Open saved project","打开已保存项目"))+" · "+(r.status==="pending"?t("Pending","待审核"):"v"+esc(r.version));
  if(r.kind==="project")return localLink(r.atlasUrl,r.title)+" · v"+esc(r.version);
  if(s.name==="save_indicator")return localLink(r.atlasUrl,r.name)+" · v"+esc(r.version);
  if(r.matches)return '<p>'+r.matches.slice(0,8).map(m=>(external(m.url,m.name)||esc(m.name||m.line||m.title))+" <code>"+esc(m.id||m.variable)+"</code>").join(" · ")+'</p>'+sourceLinks(r);
  if(s.name==="save_observations")return '<p>'+t("Added","新增")+" "+f(r.added)+" · "+t("Revised","修订")+" "+f(r.revised)+" · "+t("Unchanged","相同")+" "+f(r.unchanged)+'</p>'+localLink("#indicator/"+encodeURIComponent(r.metric)+"/"+encodeURIComponent(r.geo),t("Open imported indicator","打开已导入指标"));
  if(s.name==="save_brief")return localLink("#research/brief/"+r.id,r.title)+" · v"+esc(r.version);
  if(s.name==="audit_release")return '<p>'+esc(r.release)+' · '+f(r.geographies)+' '+t("geographies verified","个地区通过核验")+'</p>';
  if(s.name==="refresh_atlas"||s.name==="refresh_status")return refreshReceipt(r);
  if(r.title)return '<p>'+esc(r.title)+' · v'+esc(r.version)+'</p>';
  if(r.briefs)return '<p>'+f(r.briefs.length)+' '+t("saved briefs","份已保存简报")+'</p>';
  return "";
}
import {selection,providerControls,bindProviders,receiptLabel} from "./provider-picker.js";
const statuses={
  running:["Running","运行中"],completed:["Completed","已完成"],incomplete:["Incomplete","未完成"],
  cancelled:["Stopped","已停止"],interrupted:["Interrupted","已中断"],failed:["Failed","失败"],
};
export function turnCard(run){
  const title=t(...(statuses[run.status]||[run.status,run.status]));
  const steps=run.steps.map(s=>'<details class="pr-step"><summary>'+icon(s.status==="failed"?"cross":"layers",14)+' '+t(...(toolNames[s.name]||[s.name,s.name]))+
    (s.result?.ref?' <code>['+esc(s.result.ref)+']</code>':'')+' <small>'+esc(s.status==="failed"?t("Failed","失败"):s.status==="running"?t("Running","运行中"):"")+'</small></summary>'+outcome(s)+'</details>').join("");
  const actions=run.steps.filter(s=>s.status==="ok"&&s.result?.atlasUrl?.startsWith("#")).reverse();
  const action=actions.find(s=>s.result.kind==="project_change")||actions.find(s=>s.name==="save_indicator")||actions.find(s=>s.name==="calculate_indicator")||actions.find(s=>s.name==="read_atlas_series");
  const open=action?'<p class="pr-result-link">'+localLink(action.result.atlasUrl,action.result.kind==="project_change"?(action.result.status==="pending"?t("Review project proposal","审核项目提案"):t("Open saved project","打开已保存项目")):action.name==="save_indicator"?t("Open saved indicator","打开已保存指标"):action.name==="calculate_indicator"?t("Open calculation in Studio","在工作台打开计算"):t("Open source series","打开来源序列"))+'</p>':"";
  return '<article class="pr-turn panel" data-turn="'+esc(run.id)+'"><div class="pr-meta">'+esc(when(run.created))+' · '+esc(run.mode==="manual"?t("Manual import","手动导入"):run.mode==="update"?t("Update workspace","更新工作区"):t("Research","研究"))+' · '+esc(title)+receiptLabel(run)+'</div><h3 translate="no">'+esc(run.question)+'</h3>'+
    (run.answer?'<div class="pr-answer" translate="no">'+narrative(run.answer)+'</div>':"")+
    (run.error?'<p class="pr-error" role="alert">'+esc(run.error)+'</p>':"")+
    open+(steps?'<div class="pr-steps">'+steps+'</div>':"")+'</article>';
}
export function getThread(){
  try{return localStorage.getItem(sessionKey)||""}catch{return ""}
}
export function keepThread(id){try{localStorage.setItem(sessionKey,id)}catch{}}
const tabs=page=>'<nav class="pr-tabs" aria-label="'+t("Research views","研究视图")+'">'+[
  ["chat",t("Conversation","对话"),"#research"],["brief",t("Saved briefs","已保存简报"),"#research/brief"],
  ["data",t("Imported indicators","已导入指标"),"#research/data"]].filter(([key])=>key!=="chat"||data.privateAI).map(([key,name,url])=>'<a href="'+url+'"'+(key===page?' aria-current="page"':'')+'>'+name+'</a>').join("")+'</nav>';
function threadOptions(threads,id){
  const result=[...threads];if(!result.some(row=>row.thread===id))result.unshift({thread:id,question:t("New conversation","新对话")});
  return result.map(row=>'<option value="'+esc(row.thread)+'"'+(row.thread===id?" selected":"")+'>'+esc(row.question.slice(0,75))+'</option>').join("");
}
async function chat(el){
  const threads=await api("threads");
  let thread=getThread()||threads[0]?.thread||crypto.randomUUID(), active="", timer, lastSubmission;
  keepThread(thread);
  const presets=[
    ["research",t("Review Boston city debt service in FY2025. Cite the source and explain what it measures.","核对波士顿 2025 财年的市政府债务还本付息金额，附来源并说明统计口径。")],
    ["research",t("Find the official Census table for households without a vehicle.","检索没有可用车辆的家庭户数对应的官方人口普查局表格。")],
    ["update",t("Add the latest two years of households without a vehicle for Seattle to my private atlas.","将西雅图最近两年没有可用车辆的家庭户数导入我的私有图集。")]
  ];
  el.insertAdjacentHTML("beforeend",'<section class="panel pr-compose"><form>'+providerControls()+'<label for="private-question">'+t("Question","问题")+'</label><textarea id="private-question" maxlength="2400" rows="3" required placeholder="'+t("Ask about a place, review a source, or request an update…","输入地区、需要核对的来源或希望更新的数据…")+'"></textarea><div class="pr-controls"><label>'+t("Access for this turn","本轮权限")+' <select id="pr-mode"><option value="research">'+t("Research only","只读研究")+'</option><option value="update">'+t("Update workspace","更新工作区")+'</option></select></label><button type="submit" class="primary pr-send">'+t("Send","发送")+' '+icon("arrow",15)+'</button></div><p class="pr-status" role="status"></p></form><div class="pr-suggestions">'+presets.map(([m,q],i)=>'<button type="button" data-preset="'+i+'">'+esc(q)+'</button>').join("")+'</div></section>'+
    '<div class="pr-thread-bar"><label>'+t("Conversation","对话")+' <select id="pr-thread">'+threadOptions(threads,thread)+'</select></label><button class="secondary" id="pr-new">'+t("New conversation","新对话")+'</button></div><div class="pr-history"></div>');
  const form=$("form",el),question=$("#private-question",el),mode=$("#pr-mode",el),history=$(".pr-history",el),status=$(".pr-status",el);
  bindProviders(form);
  const remember=()=>drafts.set(thread,{question:question.value,mode:mode.value});
  question.oninput=remember;mode.onchange=remember;
  function busy(value){form.querySelector("button").disabled=value;for(const input of form.querySelectorAll(".model-picker select"))input.disabled=value;mode.disabled=value;question.readOnly=value;}
  function display(runs){history.innerHTML=[...runs].reverse().map(turnCard).join("");}
  function statusFor(run){
    if(run.status!=="running")return "";
    const tool=run.steps.at(-1)?.name;
    return tool?t("Working","正在处理")+" · "+t(...(toolNames[tool]||[tool,tool])):t("Contacting the selected model…","正在连接所选模型…");
  }
  async function monitor(id){
    if(!el.isConnected||active!==id)return;
    try{
      const run=await api("turns/"+id);
      if(!el.isConnected||active!==id)return;
      const old=history.querySelector('[data-turn="'+id+'"]');
      if(old)old.outerHTML=turnCard(run);else history.insertAdjacentHTML("afterbegin",turnCard(run));
      status.textContent=statusFor(run);
      if(run.status==="running"){timer=setTimeout(()=>monitor(id),1500);return;}
      busy(false);active="";
      if(run.steps.some(s=>s.status==="ok"&&s.name==="save_observations"))await loadPrivateCatalog();
    }catch(e){
      if(active!==id)return;status.textContent=t("Reconnecting to the workstation…","正在重新连接工作站…");
      timer=setTimeout(()=>monitor(id),3500);
    }
  }
  async function switchTo(id){
    clearTimeout(timer);active="";thread=id;keepThread(id);busy(false);status.textContent="";
    const draft=drafts.get(id);question.value=draft?.question||"";mode.value=draft?.mode||"research";
    const runs=await api("history?thread="+id);
    if(id!==thread)return;
    display(runs);
    const live=runs.find(r=>r.status==="running");
    if(live){active=live.id;busy(true);status.textContent=statusFor(live);timer=setTimeout(()=>monitor(active),500);}
  }
  $(".pr-suggestions",el).onclick=e=>{
    const b=e.target.closest("[data-preset]");if(!b||active)return;const [m,q]=presets[Number(b.dataset.preset)];mode.value=m;question.value=q;remember();question.focus();
  };
  $("#pr-new",el).onclick=()=>{const id=crypto.randomUUID();$("#pr-thread",el).insertAdjacentHTML("afterbegin",'<option value="'+id+'">'+t("New conversation","新对话")+'</option>');$("#pr-thread",el).value=id;question.value="";switchTo(id).catch(e=>status.textContent=e.message)};
  $("#pr-thread",el).onchange=e=>switchTo(e.target.value).catch(err=>status.textContent=err.message);
  form.onsubmit=async e=>{
    e.preventDefault();const q=question.value.trim();if(!q||active)return;
    const sendingThread=thread;busy(true);
    try{await syncResearchRelease();}catch(err){busy(false);status.textContent=err.message;return}
    if(!el.isConnected||thread!==sendingThread)return;
    const signature=JSON.stringify([thread,q,mode.value,language(),data.release.release,selection()]);
    if(lastSubmission?.signature!==signature)lastSubmission={signature,id:crypto.randomUUID()};
    const id=lastSubmission.id;
    const request={...selection(),id,thread,mode:mode.value,locale:language(),release:data.release.release,question:q,context:data.researchContext||""};
    busy(true);active=id;status.textContent=t("Contacting the selected model…","正在连接所选模型…");
    try{
      const run=await api("turns",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(request)});
      if(!el.isConnected||active!==id)return;
      lastSubmission=null;drafts.delete(thread);question.value="";$("#pr-thread",el).selectedOptions[0].textContent=q.slice(0,75);
      if(!history.querySelector('[data-turn="'+id+'"]'))history.insertAdjacentHTML("afterbegin",turnCard(run));
      await monitor(id);
    }catch(err){if(active===id){busy(false);active="";status.textContent=err.message;}}
  };
  question.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==="Enter"&&!e.isComposing)form.requestSubmit()};
  await switchTo(thread);
}
async function briefs(el,id,version){
  if(id){
    const b=await api("briefs/"+encodeURIComponent(id)+(version?"?version="+encodeURIComponent(version):""));
    el.insertAdjacentHTML("beforeend",'<article class="panel pr-turn"><div class="pr-meta">'+t("Saved research brief","已保存研究简报")+' · v'+esc(b.version)+' · '+esc(when(b.updated))+'</div><h2 translate="no">'+esc(b.title)+'</h2><div class="pr-answer" translate="no">'+narrative(b.body)+'</div><h3>'+t("Supporting evidence","依据")+'</h3>'+b.evidence.map(e=>'<details class="pr-step" open><summary>['+esc(e.ref)+'] '+esc(e.name||e.definition?.line)+'</summary>'+evidence(e)+'</details>').join("")+'</article>');
    if(b.latestVersion>1){
      const nav=document.createElement("nav");nav.className="pr-versions";
      nav.setAttribute("aria-label",t("Brief revisions","简报版本"));
      const base="#research/brief/"+b.id+"/";
      nav.innerHTML=(b.version>1?localLink(base+(b.version-1),t("Previous revision","上一版本")):"")+
        (b.version<b.latestVersion?localLink(base+(b.version+1),t("Next revision","下一版本")):"");
      el.querySelector(".pr-turn h2").after(nav);
    }
    return;
  }
  const rows=await api("briefs");
  el.insertAdjacentHTML("beforeend",rows.length?'<div class="panel pr-list">'+rows.map(b=>'<a href="#research/brief/'+b.id+'"><b translate="no">'+esc(b.title)+'</b><small>v'+esc(b.version)+' · '+esc(when(b.updated))+'</small>'+icon("right",16)+'</a>').join("")+'</div>':'<p class="panel pr-empty">'+t("Ask the copilot to save a source-backed brief in Update workspace mode.","选择“更新工作区”，可请助手保存附有来源依据的简报。")+'</p>');
}
async function indicators(el){
  await loadPrivateCatalog();
  const rows=Object.values(data.privateOverlay.metrics);
  el.insertAdjacentHTML("beforeend",rows.length?'<div class="panel pr-list">'+rows.map(m=>'<div class="pr-data-row"><a href="#indicator/'+m.id+'"><b>'+esc(m.name)+'</b><small>'+esc(m.firstYear)+'–'+esc(m.lastYear)+' · '+f(m.geoCount)+' '+t("geographies","个地区")+' · '+esc(m.unit)+'</small>'+icon("right",16)+'</a><a class="pr-export" download href="/api/private/export/'+m.id+'.csv">'+icon("download",15)+' '+t("Export all observations","导出全部观测值")+'</a></div>').join("")+'</div>':'<p class="panel pr-empty">'+t("Use Update workspace to collect a Census series. Saved observations appear here and in place profiles.","使用“更新工作区”导入人口普查局数据。保存的观测值可在此处和地区概况中查看。")+'</p>');
}
export async function research(section="chat",id="",version=""){
  if(!["chat","brief","data"].includes(section))throw Error("Unknown research view");
  const el=document.createElement("section");el.className="pr-page";el.setAttribute("translate","no");
  if(!data.privateAI&&section==="chat")section="data";
  el.innerHTML='<div class="pr-heading"><div><div class="pr-meta">'+icon("spark",15)+(data.privateAI?t("Private AI workstation","私有 AI 工作站"):t("Local records","本机记录"))+'</div><h1>'+t("Private research","私有研究")+'</h1><p>'+(data.privateAI?t("Imports, briefs and activity are saved on this computer.","导入数据、研究简报和操作记录保存在本机。"):t("Browse the observations and briefs saved on this computer.","查看本机保存的观测值和研究简报。"))+'</p></div><button class="secondary pr-local-search">'+t("Search without AI","无 AI 检索")+'</button></div>'+tabs(section);
  const draw=async()=>{try{
    if(section==="chat")await chat(el);else if(section==="brief")await briefs(el,id,version);else await indicators(el);
  }catch(e){el.insertAdjacentHTML("beforeend",'<p class="panel pr-error" role="alert">'+esc(e.message)+'</p>')}};
  return {el,mount(){
    $(".pr-local-search",el).onclick=async()=>{const copilot=await import("./copilot.js");await copilot.showCopilot()};
    el.addEventListener("atlas-language",()=>window.dispatchEvent(new Event("hashchange")),{once:true});
    draw();
  }};
}
