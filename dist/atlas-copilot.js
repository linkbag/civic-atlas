import {data,esc,icon,loadPrivateCatalog} from "./data.js";
import {t,language,isChinese} from "./locale-runtime.js";
import {loadWorldCatalog} from "./world-catalog.js";
import {currentScope,answerAtlas} from "./workspace-assistant.js";
import {searchMeasures} from "./atlas-query.js";
import {formulaInputs} from "./formula-engine.js";
import {exportUserCsv} from "./user-series.js";
import {evidence,turnCard,getThread,keepThread} from "./private-research.js";

import {activeProject,selectProject,getProject,listProjects} from "./project-store.js";
import {selection,providerControls,bindProviders,providerName} from "./provider-picker.js";
let panel,world,opener,mode="",thread="",transcript=[],runs=[],draft="",busy=false,status="",pending=null,provider=null;
const narrow=typeof window!=="undefined"?window.matchMedia("(max-width:600px)"):null;
let restoring=false,restoreVersion=0,deviceRequest=null;
let creatingProject=false,projectChoices=[],projectGeneration=0,draftTarget=activeProject()?.id||"";
const projectDrafts=new Map();
let lastContext={},sendVersion=0,viewVersion=0,activeTurn="",monitorTimer,syncTimer,allowImports=false;
const $=id=>panel.querySelector("#ac-"+id);
const scope=()=>currentScope(world);
const title=g=>(isChinese()?g?.nameZh:g?.name)||g?.name||"";
const shortScope=s=>[s.label,...s.regions.map(id=>title(world.regionMap.get(id)))].filter(Boolean).join(" · ");
async function api(path,body) {
 const r=await fetch("/api/private/"+path,{cache:"no-store",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 const out=await r.json();if(!r.ok){const err=Error(out.error||("HTTP "+r.status));err.status=r.status;throw err}return out;
}
function flags(open){for(const el of document.querySelectorAll("#copilot,#sideCopilot,#lab-ask"))el.setAttribute("aria-expanded",String(open))}
function mobileMode(){
 if(!panel)return;
 const modal=!!narrow?.matches&&!panel.hidden;
 panel.setAttribute("role",modal?"dialog":"complementary");panel.toggleAttribute("aria-modal",modal);
 if(modal)panel.setAttribute("aria-modal","true");
 document.querySelector("#shell").inert=modal;
}
function close(){
 if(!panel||panel.hidden)return;panel.hidden=true;mobileMode();document.body.classList.remove("assistant-open");flags(false);
 const target=opener?.isConnected&&opener.getClientRects().length?opener:document.querySelector("#copilot");target?.focus();
}
function setStatus(msg){status=msg;if(panel)$("status").textContent=msg}
function buttons(){
 const loading=mode==="private"&&restoring;
 $("history").setAttribute("aria-busy",String(loading));
 $("send").disabled=busy||loading||data.viewLoading||!draft.trim();$("mode").disabled=busy;$("new").disabled=busy||loading;
 if($("stop"))$("stop").hidden=!activeTurn&&!deviceRequest;
 if($("access"))$("access").disabled=busy;if($("project"))$("project").disabled=busy;
 $("imports").disabled=busy;for(const node of panel.querySelectorAll(".model-picker select"))node.disabled=busy;
}
function renderHistory(){
 const targetId=activeProject()?.id||null;
 const area=$("history"),atEnd=area.scrollHeight-area.scrollTop-area.clientHeight<70,scroll=area.scrollTop;
 const opened=new Set([...area.querySelectorAll("details[open]")].map(n=>n.closest("[data-turn]")?.dataset.turn+"|"+n.querySelector("summary")?.textContent));
 area.innerHTML=mode==="private"?runs.filter(r=>!data.projectEditor||(r.project_id||null)===targetId||(targetId&&(r.steps||[]).some(s=>s.result?.project===targetId))).map(turnCard).join(""):transcript.map((row,i)=>{
    const r=row.result;
    const matches=r.kind==="directory"&&r.name==="indicators"?r.matches.slice(0,8):[];
    const list=matches.length?'<div class="ac-choices">'+matches.map((v,j)=>'<button type="button" data-choice="'+i+','+j+'">'+esc((isChinese()?v.nameZh:"")||v.name)+' <small>'+esc(v.unit||v.id)+'</small></button>').join("")+'</div>':"";
    return '<article class="ac-answer"><h3>'+esc(row.question)+'</h3><small>'+esc(row.scope)+'</small>'+(r.message?'<p>'+esc(r.message)+'</p>':"")+
      (matches.length?list:evidence(r))+'</article>';
 }).join("");
 for(const n of area.querySelectorAll("details"))if(opened.has(n.closest("[data-turn]")?.dataset.turn+"|"+n.querySelector("summary")?.textContent))n.open=true;
 if(atEnd)area.scrollTop=area.scrollHeight;else area.scrollTop=scroll;
}
function projectControls(){
 if(!$("project"))return;
 const target=activeProject(),all=new Map(projectChoices.map(p=>[p.id,p]));
 if(target)all.set(target.id,target);
 const picker=$("project");
 const counts=new Map();for(const p of all.values())counts.set(p.title,(counts.get(p.title)||0)+1);
 picker.innerHTML='<option value="">'+t("General workspace","通用工作区")+'</option><option value="new">'+t("New research project","新研究项目")+'</option>'+[...all.values()].map(p=>'<option value="'+esc(p.id)+'">'+esc(p.title+(counts.get(p.title)>1?' · '+p.id.slice(0,8):''))+'</option>').join("");
 picker.value=target?.id||(creatingProject?"new":"");
 const prior=$("access").value;
 const options=[["research",t("Read only","只读")],...(target?[["review",t("Suggest edits","建议更改")],["update",t("Update project","更新项目")]]:[["update",t("Update workspace","更新工作区")]])];
 $("access").innerHTML=options.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join("");
 $("access").value=options.some(([v])=>v===prior)?prior:"research";
 $("project-link").href=target?"#projects/"+target.id:"#projects";
 picker.title=target?t("Reading this project sends its saved fields and indicator previews to the selected AI provider.","读取项目时，保存的字段和指标预览会发送给所选 AI 服务商。"):"";
 $("project-link").textContent=target?t("Open project","打开项目")+" · v"+target.version:t("Manage projects","管理项目");
}
async function loadProjects(){
 if(!$("project"))return;
 const n=++projectGeneration;
 try{const items=await listProjects();if(n===projectGeneration){projectChoices=items;projectControls()}}catch(e){setStatus(e.message)}
}
function updateScope(){
 if(!panel||!world)return;const s=scope();$("scope").textContent=shortScope(s);$("jump").value=s.page==="projects"?"projects":s.page==="regions"?"regions":s.view;
 $("formula").textContent=s.view==="studio"?s.expression||"":s.indicator?[(isChinese()?world.variableMap.get(s.indicator)?.nameZh:"")||world.variableMap.get(s.indicator)?.name||s.indicator,s.period].filter(Boolean).join(" · "):"";$("formula").hidden=!$("formula").textContent;
 const imported=s.userInputs?.length>0&&mode==="private";$("permission").hidden=!imported;
 const us=s.view==="us"&&mode!=="private";$("advanced").hidden=!us;
 const target=mode==="private"&&data.projectEditor&&activeProject();
 const access=$("access")?.value||"research",creating=mode==="private"&&creatingProject&&!target&&access==="update";
 const editing=target&&access!=="research",review=editing&&access==="review";
 const current=(s.view==="studio"||s.page==="regions")&&s.regions.length&&s.expression;
 let examples;
 if(creating)examples=[
   [t("Build a two-city study","创建双城研究"),t("Create a project comparing San Francisco and Seattle in 2024. Add a population indicator for both cities and write the research question.","创建项目，比较旧金山与西雅图 2024 年的人口。添加双城人口指标，并写出研究问题。")],
   [t("Start a U.S.–China comparison","创建中美比较"),t("Create a project called Pacific regions. Add 2022 population for California and Guangdong with sources.","创建名为太平洋地区的项目，添加加州与广东 2022 年的人口及来源。")]];
 else if(editing)examples=[
   current?[t("Attach this calculation","添加当前计算"),t("Add the current expression, selected regions and years to my project as a sourced indicator.","将当前公式、地区与年份作为带来源的指标添加到本项目。")]:
     [t("Add a city comparison","添加城市比较"),t("Add a sourced population indicator comparing San Francisco and Seattle for 2024. Preserve the existing notes.","添加带来源的人口指标，对比旧金山与西雅图 2024 年的人口。保留已有笔记。")],
   [t("Refine the question","完善研究问题"),t("Read this project's question and indicators, then revise only the question to make it more specific.","读取项目的研究问题与指标，仅修改研究问题，使其更具体。")]];
 else if(target)examples=[
   [t("Review project","核对项目"),t("Read my project and summarize its question and saved indicators.","读取我的项目，概述研究问题及已保存的指标。")],
   [t("Check data coverage","核对数据覆盖"),t("Read the project's indicators and identify the periods, regions and gaps in their saved observations.","读取项目指标，核对已保存观测的地区、时段与缺口。")]];
 else if(s.view==="studio")examples=[[t("Run this formula","运行当前公式"),t("Calculate the current formula for the selected regions.","计算当前公式在所选地区的结果。")],[t("Find an input","查找输入"),t("Indicators: population","指标：人口")]];
 else examples=[[t("Compare populations","比较人口"),t("Compare population in California and Guangdong.","比较加利福尼亚州和广东的人口。")],s.regions.length?[t("Review this series","核对此序列"),t("Review this selection","核对当前选择")]:[t("Find a region","查找地区"),t("Regions: Shanghai","地区：上海")],[t("Find sources","检索来源"),t("Sources","来源")]];
 const caption=panel.querySelector(".ac-caption");
 if(!caption.dataset.general)caption.dataset.general=caption.textContent;
 caption.textContent=creating?t("Describe the project and the indicators you want to save.","描述要创建的项目与需保存的指标。"):
   review?t("You can inspect the exact changes before applying them to this project.","可以先核对具体差异，再将更改应用到本项目。"):
   editing?t("Requested edits save to the selected project. Review or undo them in Changes.","更改将保存到所选项目，可在更改记录中核对或撤销。"):
   target?t("Ask about the selected project's saved fields and indicators.","询问所选项目已保存的字段与指标。"):caption.dataset.general;
 $("question-label").textContent=creating?t("What should the project cover?","项目应涵盖什么？"):editing?t("What should change?","需要怎样修改？"):t("Your question","你的问题");
 $("question").placeholder=creating?t("Name the topic, regions, years and measures…","输入主题、地区、年份与指标…"):editing?t("Describe the fields or indicators to update…","描述要更新的字段或指标…"):t("Ask about this view or another region…","询问当前视图或其他地区…");
 $("send-label").textContent=creating?t("Create project","创建项目"):review?t("Prepare proposal","生成提案"):editing?t("Update project","更新项目"):t("Send","发送");
 $("prompts").replaceChildren(...examples.map(([label,q])=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=()=>{draft=q;$("question").value=q;buttons();$("question").focus()};return b}));
}
function render(){
 const modes=[...(data.globalAI?[["private",t("Private AI","私有 AI")]]:[]),["manual",t("Evidence search","证据检索")],
              ...(data.allowDeviceAI&&!data.privateEnabled?[["device",t("On-device AI","设备端 AI")]]:[])];
 if(!modes.some(([k])=>k===mode))mode=modes[0][0];
 panel.innerHTML='<div class="ac-top"><span class="ac-symbol">'+icon("spark",21)+'</span><h2 id="ac-title">'+t("Atlas Copilot","图集助手")+'</h2><button id="ac-close" type="button" aria-label="'+t("Close copilot","关闭助手")+'">'+icon("close")+'</button></div>'+
    '<div class="ac-context"><div class="ac-workspace"><span>'+t("Current workspace","当前工作区")+'</span><select id="ac-jump" aria-label="'+t("Switch workspace","切换工作区")+'">'+[["world",t("World","世界")],["us",t("United States","美国")],["china",t("China","中国")],["regions",t("Compare regions","地区比较")],["studio",t("Studio","工作台")],["projects",t("Projects","项目")]].map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select></div><b id="ac-scope"></b><code id="ac-formula" dir="ltr"></code></div>'+
    '<div class="ac-tools"><label>'+t("Assistant mode","助手模式")+'<select id="ac-mode">'+modes.map(([k,v])=>'<option value="'+k+'"'+(k===mode?" selected":"")+'>'+v+'</option>').join("")+'</select></label><button type="button" id="ac-new">'+t("New chat","新对话")+'</button></div>'+
    (mode==="private"?providerControls():"")+
    (mode==="private"&&data.projectEditor?'<div class="ac-project"><label>'+t("Target project","目标项目")+'<select id="ac-project"></select></label><a id="ac-project-link" href="#projects"></a></div>':"")+
    '<p class="ac-caption">'+(mode==="private"?t("The copilot can read both atlases and calculate indicators. Choose update access to save changes locally.","助手可核对中美数据并计算指标。选择更新权限可在本机保存结果。"):mode==="device"?t("The device model selects source indicators. First use may download model weights.","设备端模型选择来源指标。首次使用可能下载模型权重。"):t("Search both catalogs and run calculations locally using the published evidence.","在本机检索中美目录，并使用来源观测计算指标。"))+'</p>'+
    '<div id="ac-history" class="ac-history" role="region" tabindex="0" aria-label="'+t("Conversation and evidence","对话及证据")+'"></div>'+
    '<form id="ac-form"><div id="ac-prompts" class="ac-prompts"></div><label class="ac-input-label" id="ac-question-label" for="ac-question">'+t("Your question","你的问题")+'</label><textarea id="ac-question" rows="2" maxlength="2400" required placeholder="'+t("Ask about this view or another region…","询问当前视图或其他地区…")+'"></textarea>'+
    '<label id="ac-permission" class="ac-consent" hidden><input id="ac-imports" type="checkbox">'+'<span id="ac-consent-text"></span>'+'</label>'+
    '<div class="ac-sendbar">'+(mode==="private"?'<label>'+t("Access","权限")+' <select id="ac-access"><option value="research">'+t("Read only","只读")+'</option><option value="update">'+t("Update workspace","更新工作区")+'</option></select></label>':"")+
    ((mode==="private"||mode==="device")?'<button id="ac-stop" type="button" hidden>'+t("Stop","停止")+'</button>':"")+
    '<button class="primary" id="ac-send" type="submit"><span id="ac-send-label">'+t("Send","发送")+'</span> '+icon("arrow",15)+'</button></div><p id="ac-status" role="status"></p></form>'+
    '<div class="ac-footer"><button type="button" id="ac-advanced" hidden>'+t("U.S. series and rankings","美国序列与排名")+'</button>'+(data.privateEnabled?'<a href="#research/brief">'+t("Research library","研究资料库")+'</a>':'<a href="https://github.com/linkbag/civic-atlas/blob/main/COPILOT.md" target="_blank" rel="noreferrer">'+t("Set up private AI","配置私有 AI")+' ↗</a>')+'</div>';
 bindProviders(panel);updateRecipient();projectControls();loadProjects();
 if($("project"))$("project").onchange=async e=>{
   const id=e.target.value;creatingProject=id==="new";
   try{selectProject(id&&id!=="new"?await getProject(id):null);projectControls();if(creatingProject)$("access").value="update";updateScope();pending=null}catch(error){setStatus(error.message);projectControls()}
 };
 $("question").value=draft;$("imports").checked=allowImports;$("imports").onchange=e=>{allowImports=e.target.checked};
 $("jump").onchange=e=>{location.hash=({world:"world",us:"overview",china:"china",regions:"regions",studio:"lab",projects:"projects"})[e.target.value]};
 if($("access"))$("access").onchange=updateScope;
 if(mode==="private")draftTarget=activeProject()?.id||"";
 if($("stop"))$("stop").onclick=async()=>{
   if(deviceRequest){deviceRequest.abort();return}
   const id=activeTurn;if(!id)return;
   try{await api("turns/"+id+"/cancel",{});if(activeTurn===id){clearTimeout(monitorTimer);monitor(id)}}catch(e){setStatus(e.message)}
 };
 $("close").onclick=close;$("question").oninput=e=>{draft=e.target.value;buttons()};
 $("question").onkeydown=e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();$("form").requestSubmit()}};
 $("mode").onchange=e=>{mode=e.target.value;status="";render();if(mode==="private")restore().catch(e=>setStatus(e.message))};
 $("new").onclick=()=>{creatingProject=false;thread=crypto.randomUUID();if(mode==="private"){keepThread(thread);runs=[]}else{transcript=[];lastContext={}}draft="";pending=null;status="";render();$("question").focus()};
 $("advanced").onclick=async()=>{close();const m=await import("./copilot.js");m.showCopilot()};
 $("form").onsubmit=e=>{e.preventDefault();send()};
 $("history").onclick=e=>{const b=e.target.closest("[data-choice]");if(!b)return;const [i,j]=b.dataset.choice.split(",").map(Number),prior=transcript[i],v=prior.result.matches[j];
    draft=v.id;$("question").value=draft;send({expression:v.id,regions:prior.result.regions?.length?prior.result.regions:undefined})};
 renderHistory();updateScope();buttons();setStatus(status);flags(!panel.hidden);
}
function updateRecipient(){
 if(!panel?.querySelector("#ac-consent-text"))return;
 $("consent-text").textContent=t("Share selected imported rows with ","本轮将所选导入行发送给 ")+providerName();
}
function showRuns(run){
 const i=runs.findIndex(r=>r.id===run.id);if(i<0)runs.push(run);else runs[i]=run;
 if(mode==="private")renderHistory();
}
async function followChinaSync(){
 clearTimeout(syncTimer);
 try{
   const response=await fetch("/api/china/status",{cache:"no-store"});if(!response.ok)throw Error();
   const info=await response.json();if(info.running){syncTimer=setTimeout(followChinaSync,1200);return}
   if(info.error){setStatus(info.error);return}
   if(info.indexUrl&&info.indexUrl!==data.chinaIndexUrl){data.chinaIndexUrl=info.indexUrl;world=await loadWorldCatalog();updateScope();document.dispatchEvent(new CustomEvent("atlas-private-updated",{detail:{china:true}}))}
 }catch{setStatus(t("Check the China collection page for synchronization status.","请在中国采集页面核对同步状态。"))}
}
async function monitor(id){
 try{
   const run=await api("turns/"+id);
   if(activeTurn!==id)return;
   showRuns(run);
   if(run.status==="running"){setStatus(t("Working","处理中")+" · "+(run.steps.at(-1)?.name||providerName(run.provider)));monitorTimer=setTimeout(()=>monitor(id),1100);return}
   const actions=run.steps.filter(step=>step.status==="ok").map(step=>step.name);
   const changed=run.steps.find(s=>s.status==="ok"&&s.result?.kind==="project_change")?.result;
   let warning="";
   try{
     if(changed){
       const selected=activeProject(),created=actions.includes("create_project");
       if(created&&!selected&&(!location.hash.startsWith("#projects/")||location.hash==="#projects/"+changed.project)){
         const latest=await getProject(changed.project);
         if(!activeProject()){creatingProject=false;selectProject(latest);if($("access"))$("access").value="review";updateScope()}
       }else if(selected?.id===changed.project&&!data.projectDirty){
         const latest=await getProject(changed.project);if(activeProject()?.id===changed.project)selectProject(latest);
       }
       document.dispatchEvent(new CustomEvent("atlas-project-changed",{detail:changed}));loadProjects();
     }
     if(actions.includes("save_observations")){
       await loadPrivateCatalog();world=await loadWorldCatalog();updateScope();
       document.dispatchEvent(new CustomEvent("atlas-private-updated",{detail:{us:true}}));
     }
     if(actions.includes("sync_china"))followChinaSync();
   }catch(e){warning=e.message}
   if(activeTurn===id){activeTurn="";busy=false;buttons();setStatus(warning)}
 }catch(e){if(activeTurn===id){if(e.status===404||e.status===403){activeTurn="";busy=false;buttons();setStatus(e.message);return}setStatus(t("Reconnecting to the local turn… ","正在重新连接本地任务… ")+e.message);monitorTimer=setTimeout(()=>monitor(id),3800)}}
}
async function restore(){
 const id=thread||getThread()||crypto.randomUUID();thread=id;keepThread(id);
 const revision=++restoreVersion;restoring=true;buttons();
 try{
   const items=await api("history?thread="+id);
   if(revision!==restoreVersion||thread!==id||mode!=="private"||pending||activeTurn)return;
   runs=items;renderHistory();
   const active=runs.find(r=>r.status==="running");
   if(active){busy=true;activeTurn=active.id;monitor(active.id)}
 }finally{if(revision===restoreVersion){restoring=false;buttons()}}
}
async function send(options={}){
 const question=draft.trim();if(busy||(mode==="private"&&restoring)||data.viewLoading||!question)return;
 const s=scope(),access=$("access")?.value||"research",previousDraft=draft,serial=++sendVersion;
 busy=true;buttons();setStatus(t("Checking the selection…","正在核对所选内容…"));
 try{
   if(mode==="private"){
     thread=thread||getThread()||crypto.randomUUID();keepThread(thread);
     const imports=[];
     if(allowImports&&(s.view==="studio"||s.page==="regions"))for(const id of (s.userInputs||[]))imports.push(exportUserCsv(id,undefined,s.regions));
     if(imports.length>4||new TextEncoder().encode(imports.join("")).length>120000)throw Error(t("Include up to four inputs and 120 KB. Narrow the region selection.","最多可使用四项输入、120 KB 数据。请缩小地区范围。"));
     const target=data.projectEditor?activeProject():null;
     if(target&&data.projectDirty===target.id&&access!=="research")throw Error(t("Save your project draft or use the saved version before asking for an edit.","请求助手更改前，请先保存项目草稿或使用已保存版本。"));
     const fields={...(!target&&creatingProject&&access==="update"?{newProject:true}:{}),...(target?{project:{id:target.id,version:target.version}}:{}),...selection(),thread,mode:access,question,workspace:s,context:s.page,locale:language(),release:data.release.release,imports};
     const signature=JSON.stringify(fields);
     if(pending?.signature!==signature)pending={signature,request:{...fields,id:crypto.randomUUID()}};
     const run=await api("turns",pending.request);pending=null;activeTurn=run.id;buttons();showRuns(run);allowImports=false;$("imports").checked=false;
     if(draft===previousDraft){draft="";$("question").value=""}monitor(run.id);return;
   }
   let r=await answerAtlas(world,question,s,lastContext,options);
   if(mode==="device"){
     const m=await import("./copilot.js");provider=await m.detectModel();
     if(provider.kind==="none")r={...r,message:t("Device AI is unavailable. Showing the local evidence lookup.","设备端 AI 不可用，以下为本地检索结果。")};
     else{
       const inputs=r.expression?formulaInputs(r.expression).map(id=>world.variableMap.get(id)).filter(Boolean):
         r.name==="indicators"?r.matches.map(v=>world.variableMap.get(v.id)).filter(Boolean):searchMeasures(world.variables,question,"",8);
       if(inputs.length){
         const controller=new AbortController();
         deviceRequest=controller;buttons();
         const timeout=setTimeout(()=>controller.abort(new DOMException("Timed out","TimeoutError")),180000);
         try{
           const ids=await m.selectAtlasInputs(provider,question,inputs.slice(0,12),setStatus,controller.signal);
           if(r.name==="indicators")r={...r,matches:ids.map(id=>world.variableMap.get(id))};
           r.message=t("Model-selected inputs","模型选择的输入")+" · "+ids.join(", ");
         }catch{
           r.message=controller.signal.reason?.name==="AbortError"
             ?t("Model stopped. Showing the published evidence.","已停止模型，以下为公开数据检索结果。")
             :t("The model could not select an input. The local evidence lookup is available.","模型未能选出输入，以下为本地检索结果。");
         }finally{clearTimeout(timeout);deviceRequest=null;buttons()}
       }
     }
   }
   transcript.push({question,scope:shortScope(s),result:r});if(transcript.length>30)transcript.shift();
   if(r.regions?.length)lastContext={regions:r.regions,expression:r.expression};
   renderHistory();if(draft===previousDraft){draft="";$("question").value=""}setStatus("");$("history").scrollTop=$("history").scrollHeight;
 }catch(e){setStatus(e.message||t("Could not complete this request.","请求未完成。"))}
 finally{if(!activeTurn&&serial===sendVersion){busy=false;buttons()}}
}
export async function openAssistant(trigger,options={}){
 opener=trigger||document.activeElement;
 if(!panel){
   panel=document.createElement("aside");panel.id="atlas-assistant";panel.className="atlas-assistant";panel.setAttribute("role","complementary");panel.setAttribute("aria-labelledby","ac-title");panel.setAttribute("translate","no");panel.hidden=true;
   document.body.append(panel);
   narrow?.addEventListener("change",mobileMode);
   panel.addEventListener("click",e=>{if(narrow?.matches&&e.target.closest('a[href^="#"]'))close()});
   panel.addEventListener("keydown",e=>{
     if(e.key==="Escape"){e.stopPropagation();close()}
     if(e.key==="Tab"&&narrow?.matches){const focusable=[...panel.querySelectorAll("a[href],button:enabled,input:enabled,textarea:enabled,select:enabled,[tabindex='0']")].filter(el=>el.getClientRects().length);
       if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable.at(-1)?.focus()}
       if(!e.shiftKey&&document.activeElement===focusable.at(-1)){e.preventDefault();focusable[0]?.focus()}}
   });
   document.addEventListener("atlas-view-changing",()=>{if($("scope")){buttons();$("scope").textContent=t("Loading selection…","正在加载所选视图…")}});
   document.addEventListener("atlas-view",async()=>{const id=++viewVersion;try{const next=await loadWorldCatalog();if(id===viewVersion){world=next;if($("scope")){updateScope();buttons()}}}catch(e){if($("status"))setStatus(e.message)}});
   document.addEventListener("atlas-project-selection",()=>{if($("scope")){
     const next=activeProject()?.id||"";
     if(next!==draftTarget&&mode==="private"){
       if(next)creatingProject=false;
       projectDrafts.set(thread+"|"+draftTarget,draft);draft=projectDrafts.get(thread+"|"+next)||"";draftTarget=next;
       $("question").value=draft;pending=null;allowImports=false;$("imports").checked=false;
       if($("access"))$("access").value="research";buttons();
     }
     projectControls();updateScope();renderHistory();
   }});
   document.addEventListener("atlas-provider",()=>{allowImports=false;if($("imports"))$("imports").checked=false;pending=null;updateRecipient()});
   document.addEventListener("atlas-selection",()=>{if($("scope"))updateScope()});
   document.addEventListener("change",e=>{if(e.target.closest("#main")&&$("scope"))updateScope()});
   document.addEventListener("atlas-studio-state",()=>{if($("scope"))updateScope()});
   document.addEventListener("atlas-language",()=>{if($("scope")){const access=$("access")?.value;render();if(access&&$("access")){$("access").value=access;updateScope()}}});
 }
 const wasOpen=!panel.hidden;panel.hidden=false;mobileMode();document.body.classList.add("assistant-open");flags(true);
 try{
   world=await loadWorldCatalog();if(!panel.querySelector("form")){render();if(mode==="private")restore().catch(e=>setStatus(e.message))}
   if((options.newProject||(options.project&&options.project===activeProject()?.id))&&data.globalAI&&!busy){
     creatingProject=Boolean(options.newProject);
     if(mode!=="private"){mode="private";render();restore().catch(e=>setStatus(e.message))}
     projectControls();if(["review","update"].includes(options.access))$("access").value=options.access;
   }
   updateScope();loadProjects();if(!wasOpen||options.project||options.newProject)$("question").focus();
 }catch(e){panel.textContent=e.message;const b=document.createElement("button");b.textContent=t("Close","关闭");b.onclick=close;panel.append(b)}
}
