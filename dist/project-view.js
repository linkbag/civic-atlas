import {data,esc,icon} from "./data.js";
import {isChinese,t} from "./locale-runtime.js";
import {loadWorldCatalog} from "./world-catalog.js";
import {formulaBuilderHTML,mountFormulaBuilder} from "./formula-builder.js";
import {searchRegions} from "./atlas-query.js";
import {downloadProject,parseProjectRecipe} from "./project-transfer.js";
import {listProjects,getProject,editProject,changeStatus,selectProject,activeProject,offeredCalculation,clearOffer,uuid} from "./project-store.js";

const fields=()=>({title:t("Title","标题"),question:t("Research question","研究问题"),notes:t("Notes","笔记")});
const stateName=s=>({applied:t("Saved","已保存"),pending:t("Awaiting review","待审核"),discarded:t("Discarded","已放弃"),undone:t("Undone","已撤销")})[s]||s;
const rev=v=>t("Revision ","版本 ")+v;
const safeUrl=s=>/^https?:\/\//i.test(s||"");
const regionName=r=>(isChinese()?r?.nameZh:r?.name)||r?.name||"";
const link=(href,txt)=>'<a href="'+esc(href)+'">'+esc(txt)+'</a>';
const valueText=r=>r.value===null?t("Missing","缺失"):r.value.toLocaleString(isChinese()?"zh-CN":"en-US",{maximumSignificantDigits:8})+" "+(r.unit||"");
const draftKey=id=>"atlas.project.draft."+id;
function sourceLink(s){return safeUrl(s?.url)?'<a href="'+esc(s.url)+'" target="_blank" rel="noreferrer">'+esc(s.name||t("Source","来源"))+' ↗</a>':""}
function changesView(doc){
  const fieldNames=fields();
  return doc.changes.map(change=>{
    const d=change.diff, pending=change.status==="pending", writable=!data.projectReadOnly;
    const action=(a,label,disabled=false)=>'<button class="secondary" data-act="'+a+'" data-id="'+esc(change.change)+'"'+(disabled?" disabled":"")+'>'+label+'</button>';
    const edits=Object.entries(d.fields).map(([k,v])=>'<div><b>'+fieldNames[k]+'</b><div class="proj-diff"><del>'+esc(v.before||"—")+'</del><ins>'+esc(v.after||"—")+'</ins></div></div>').join("");
    const cards=[...d.added.map(c=>'<div><b>'+t("Add indicator","添加指标")+'</b> '+esc(c.label)+' · <code>'+esc(c.expression)+'</code><small>'+esc(c.regions.join(" · "))+'</small>'+((c.preview||[]).map(r=>'<small>'+esc([r.place||r.region,r.period,valueText(r)].join(" · "))+" "+sourceLink({url:r.sourceUrl,name:t("Source","来源")})+'</small>').join(""))+'</div>'),
      ...d.removed.map(c=>'<div><b>'+t("Remove indicator","移除指标")+'</b> '+esc(c.label)+'</div>'),
      ...d.renamed.map(r=>'<div><b>'+t("Rename indicator","重命名指标")+'</b> <del>'+esc(r.before)+'</del> → '+esc(r.after)+'</div>')].join("");
    return '<details class="proj-change" '+(pending?"open":"")+'><summary><strong>'+stateName(change.status)+'</strong> · '+(change.origin==="copilot"?t("Copilot","助手"):t("Manual","手动"))+' · '+(pending?t("Based on ","基于 "):"")+rev(pending?change.base:change.version||change.base)+'</summary>'+edits+cards+
      (pending&&change.base!==doc.version?'<p>'+t("A newer revision is saved. Discard this proposal and ask for a fresh one.","已有新版本。请放弃此提案，再请求新的建议。")+'</p>':"")+
      '<div class="proj-actions">'+(pending&&writable?action("apply",t("Apply proposal","应用提案"),change.base!==doc.version)+action("discard",t("Discard proposal","放弃提案")):
      writable&&change.status==="applied"&&change.base>0&&change.version===doc.version?action("undo",t("Undo this change","撤销此更改")):"")+'</div></details>';
  }).join("");
}
function indicatorCard(c,readonly){
  const a=c.analysis, latest=new Map();
  for(const row of a.observations){const prev=latest.get(row.region);if(!prev||row.period>prev.period)latest.set(row.region,row)}
  const ref=[...new Map((a.sources||[]).map(s=>[s.url,s])).values()].filter(s=>safeUrl(s.url));
  return '<article class="proj-card" data-card="'+esc(c.id)+'"><h3>'+esc(c.label)+'</h3><code>'+esc(a.expression)+'</code><div class="proj-table"><table><thead><tr><th>'+t("Region","地区")+'</th><th>'+t("Year","年份")+'</th><th>'+t("Latest value","最近值")+'</th></tr></thead><tbody>'+
    [...latest.values()].map(r=>'<tr><td>'+esc(r.place||r.region)+'</td><td>'+esc(r.period)+'</td><td>'+esc(valueText(r))+(r.gap?'<small>'+esc(r.gap)+'</small>':"")+'</td></tr>').join("")+
    '</tbody></table></div><details><summary>'+t("Sources and comparability","来源与可比性")+'</summary><p>'+esc((isChinese()?a.comparisonZh:a.comparison)||"")+'</p><div class="proj-refs">'+ref.map(sourceLink).join("")+'</div><small>'+esc(Object.entries(a.releases||{}).map(([k,v])=>k+" "+v).join(" · "))+'</small></details><div class="proj-actions">'+
    (a.atlasUrl?.startsWith("#lab?")?link(a.atlasUrl,t("Open in Formula Studio","在公式工作台中打开")):"")+
    (readonly?"":'<button type="button" data-card-edit>'+t("Edit indicator","编辑指标")+'</button>')+'</div></article>';
}
function storageLabel(){return data.projectEditor?(data.projectReadOnly?t("Read-only workstation","只读工作站"):t("Saved on this workstation","保存在本工作站")):t("Saved in this browser on this site","保存在此网站的当前浏览器中")}
export async function projectPage(id){
  const el=document.createElement("section");
  el.className="project-view";el.setAttribute("translate","no");
  let doc=null;
  if(id){
    try{doc=await getProject(id)}catch(e){
      if(e.status!==404)throw e;
      el.innerHTML='<div class="panel"><h1>'+t("Project unavailable","找不到项目")+'</h1><p>'+t("Open a project saved here, or import its recipe from the browser or workstation where it was created.","请打开保存在此处的项目，或从创建该项目的浏览器或工作站导入配方。")+'</p>'+link("#projects",t("All projects","全部项目"))+'</div>';
      return {el};
    }
  }
  let items=id?[]:await listProjects(),world=null,working=false,builderDraft=null;
  const $=s=>el.querySelector(s);
  const note=(message,bad=false)=>{const n=$(".proj-status");if(n){n.textContent=message;n.classList.toggle("error",bad)}};
  let dirty=false,base=doc?.version,draft=null,versionChanged=false;
  if(doc){try{draft=JSON.parse(sessionStorage.getItem(draftKey(id)))}catch{}dirty=Boolean(draft);base=draft?.version||doc.version;versionChanged=base!==doc.version}
  async function perform(fn){
    if(working)return;
    working=true;el.setAttribute("aria-busy","true");
    try{await fn()}catch(e){
      if(id&&e.status===409){
        if(dirty||$(".proj-builder")){versionChanged=true;if($("#pj-save"))$("#pj-save").disabled=true}
        else{try{await refresh()}catch{}}
      }
      note(e.message,true)
    }finally{working=false;el.removeAttribute("aria-busy")}
  }
  const rows=()=>Object.fromEntries(Object.keys(fields()).map(k=>[k,$("#pj-"+k).value]));
  function resetDraft(){draft=null;dirty=false;versionChanged=false;data.projectDirty=null;sessionStorage.removeItem(draftKey(id))}
  async function refresh(message){
    if(!el.isConnected)return;
    if(id){doc=await getProject(id);if(!el.isConnected)return;base=doc.version;selectProject(doc)}
    else items=await listProjects();
    data.projectDirty=dirty?id:null;render();if(message)note(message);
  }
  function render(){
    builderDraft=null;
    const readOnly=data.projectReadOnly;
    const selection=activeProject();
    const status='<p role="status" class="proj-status" aria-live="polite"></p>';
    if(!doc){
      el.innerHTML='<div class="proj-intro"><div><h1>'+t("Research projects","研究项目")+'</h1><p>'+t("Keep a research question, notes and sourced indicators together.","将研究问题、笔记和带来源的指标保存在同一项目中。")+'</p></div><small>'+storageLabel()+'</small></div>'+status+
      (!readOnly?'<form class="panel proj-new"><label for="pj-new">'+t("New project","新建项目")+'</label><div><input id="pj-new" maxlength="160" required placeholder="'+t("Project title","项目标题")+'"><button class="primary">'+t("Create project","创建项目")+'</button></div></form>':"")+
      (!readOnly?'<div class="proj-actions">'+(data.globalAI?'<button class="secondary" id="pj-ai-new">'+t("Create with Copilot","用助手创建项目")+'</button>':"")+'<label class="proj-file">'+t("Import project recipe","导入项目配方")+'<input type="file" id="pj-import" accept=".json,application/json"></label></div><div id="pj-import-preview"></div>':"")+
      (offeredCalculation()?'<p>'+t("Open or create a project to attach the selected calculation.","打开或创建项目以添加所选计算。")+'</p>':"")+
      '<div class="proj-list">'+items.map(d=>'<a class="panel" href="#projects/'+esc(d.id)+'"><h2>'+esc(d.title)+'</h2><small>'+rev(d.version)+' · '+d.indicators+' '+t(d.indicators===1?"indicator":"indicators","项指标")+(selection?.id===d.id?' · '+t("Selected for Copilot","助手当前项目"):'')+'</small></a>').join("")+
      (!items.length?'<p>'+t("Your saved projects will appear here.","已保存的项目会显示在这里。")+'</p>':"")+'</div>';
      if($("#pj-ai-new"))$("#pj-ai-new").onclick=e=>{selectProject(null);document.dispatchEvent(new CustomEvent("atlas-open-assistant",{detail:{trigger:e.currentTarget,newProject:true,access:"update"}}))};
      const file=$("#pj-import");if(file)file.onchange=()=>perform(async()=>{
        const f=file.files[0],preview=$("#pj-import-preview");preview.replaceChildren();if(!f)return;
        if(f.size>150000)throw Error(t("Project recipes must be under 150 KB.","项目配方必须小于 150 KB。"));
        const recipe=parseProjectRecipe(await f.text());
        preview.innerHTML='<p><strong>'+esc(recipe.patch.title)+'</strong> · '+recipe.calculations.length+' '+t("indicators. Values will be recalculated using this atlas.","项指标。将使用当前图集重新计算数值。")+'</p><button class="secondary">'+t("Import as new project","导入为新项目")+'</button>';
        preview.querySelector("button").onclick=()=>perform(async()=>{const pid=uuid();await editProject(pid,0,recipe.patch,recipe.calculations);location.hash="projects/"+pid});
      });
      const form=$(".proj-new");if(form)form.onsubmit=e=>{e.preventDefault();const title=$("#pj-new").value.trim();if(title)perform(async()=>{const pid=uuid();await editProject(pid,0,{title});location.hash="projects/"+pid})};
      return;
    }
    const vals=draft?.fields||doc, names=fields();
    el.innerHTML='<div class="proj-intro"><div>'+link("#projects",t("All projects","全部项目"))+'<h1>'+esc(doc.title)+'</h1><small>'+storageLabel()+' · '+rev(doc.version)+'</small></div>'+
      (data.globalAI?'<div class="proj-actions"><button class="primary" id="pj-propose">'+icon("spark",16)+' '+t("Suggest an edit","建议更改")+'</button><button class="secondary" id="pj-update">'+t("Update with Copilot","使用助手更新")+'</button></div>':'<button id="pj-private-guide" class="secondary">'+t("Use private Copilot","使用私有助手")+'</button>')+'</div>'+status+
      '<div class="proj-layout"><div><form class="panel proj-fields">'+Object.keys(names).map(k=>'<label for="pj-'+k+'">'+names[k]+'</label>'+(k==="title"?'<input maxlength="160" required':'<textarea rows="'+(k==="notes"?4:2)+'" maxlength="'+(k==="notes"?9000:2500)+'"')+' id="pj-'+k+'" '+(readOnly?"readonly":"")+(k==="title"?' value="'+esc(vals[k])+'">':">"+esc(vals[k])+"</textarea>")).join("")+
      (readOnly?"":'<div class="proj-actions"><button id="pj-save" class="primary">'+t("Save changes","保存更改")+'</button><button id="pj-reload" type="button" class="secondary">'+t("Use saved version","使用已保存版本")+'</button></div>')+'</form>'+
      '<section class="panel"><div class="proj-section"><h2>'+t("Project indicators","项目指标")+'</h2>'+(!readOnly?'<button id="pj-add" class="secondary">'+t("Add indicator","添加指标")+'</button>':"")+'</div><div id="pj-builder"></div>'+
      (doc.cards.length?doc.cards.map(c=>indicatorCard(c,readOnly)).join(""):'<p>'+t("Add a measure or a formula to see its regional values and sources here.","添加指标或公式，即可在此查看各地区数值与来源。")+'</p>')+'</section></div>'+
      '<aside class="panel proj-journal"><h2>'+t("Changes","更改记录")+'</h2>'+changesView(doc)+'</aside></div>';
    const transfer=document.createElement("details");transfer.className="proj-transfer";
    transfer.innerHTML='<summary>'+t("Move this project between workspaces","在工作区之间移转此项目")+'</summary><p>'+t("Download the question, notes and indicator definitions. Import the recipe in Research projects on another browser or workstation to recalculate the values there.","下载研究问题、笔记和指标定义。在其他浏览器或工作站的研究项目中导入配方，即可重新计算数值。")+'</p><div class="proj-actions"><button type="button" class="secondary">'+t("Download project recipe","下载项目配方")+'</button>'+(!data.globalAI?link("https://github.com/linkbag/civic-atlas/blob/main/COPILOT.md",t("Set up private AI","配置私有 AI")):"")+'</div>';
    transfer.querySelector("button").onclick=()=>downloadProject(doc);el.querySelector(".proj-journal").append(transfer);
    if($("#pj-private-guide"))$("#pj-private-guide").onclick=()=>{transfer.open=true;transfer.scrollIntoView({block:"center"});transfer.querySelector("summary").focus()};
    if(readOnly)return;
    $("#pj-save").disabled=!dirty||versionChanged;
    $(".proj-fields").oninput=()=>{
      const changed=rows();dirty=Object.keys(names).some(k=>changed[k]!==doc[k]);
      if(dirty){draft={fields:changed,version:base};sessionStorage.setItem(draftKey(id),JSON.stringify(draft));data.projectDirty=id}else resetDraft();
      $("#pj-save").disabled=!dirty||versionChanged;
    };
    $(".proj-fields").onsubmit=e=>{e.preventDefault();if(!dirty||versionChanged)return;const patch=Object.fromEntries(Object.entries(rows()).filter(([k,v])=>v!==doc[k]));perform(async()=>{await editProject(id,base,patch);resetDraft();await refresh(t("Changes saved.","更改已保存。"))})};
    $("#pj-reload").onclick=()=>perform(async()=>{resetDraft();await refresh()});
    const requireClean=()=>{if(dirty||versionChanged){note(t("Save your draft or use the saved version before editing other parts of this project.","请先保存草稿或使用已保存版本，然后再编辑项目的其他部分。"),true);return false}return true};
    for(const b of el.querySelectorAll("[data-act]"))b.onclick=()=>{if(!requireClean())return;perform(async()=>{const r=await changeStatus(id,b.dataset.id,b.dataset.act);await refresh(stateName(r.status))})};
    const ask=access=>{if(!requireClean())return;selectProject(doc);document.dispatchEvent(new CustomEvent("atlas-open-assistant",{detail:{trigger:access==="review"?$("#pj-propose"):$("#pj-update"),access,project:id}}))};
    if($("#pj-propose"))$("#pj-propose").onclick=()=>ask("review");
    if($("#pj-update"))$("#pj-update").onclick=()=>ask("update");
    $("#pj-add").onclick=()=>{if(requireClean())perform(()=>builder(null))};
    for(const b of el.querySelectorAll("[data-card-edit]"))b.onclick=()=>{
      if(!requireClean())return;
      const card=doc.cards.find(c=>c.id===b.closest("[data-card]").dataset.card);
      perform(()=>builder(card));
    };
    if(versionChanged)note(t("Your draft uses an older revision. Copy any text you need, then use the saved version.","草稿基于较早版本。请复制需要保留的文字，再使用已保存版本。"),true);
  }
  async function builder(card,offer,editorState){
    world=world||await loadWorldCatalog();
    const area=$("#pj-builder");if(!area)return;
    data.projectDirty=id;
    const source=offer||card?.analysis||{},selected=new Set(source.regions||[]);let results=[];
    area.innerHTML='<form class="proj-builder"><h3>'+t("Indicator settings","指标设置")+'</h3><label>'+t("Indicator label","指标名称")+'<input id="pb-label" required maxlength="120"></label>'+formulaBuilderHTML("pb",source.expression||"")+'<label>'+t("Find regions","查找地区")+'<input id="pb-find" maxlength="100" placeholder="'+t("Search by region name","按地区名称搜索")+'"></label><div id="pb-results" class="proj-choices"></div><div id="pb-selected" class="proj-actions"></div><div class="proj-years"><label>'+t("From year","起始年份")+'<input id="pb-from" type="number" min="1800" max="2200"></label><label>'+t("Through year","截止年份")+'<input id="pb-to" type="number" min="1800" max="2200"></label></div><label class="proj-check"><input id="pb-common" type="checkbox">'+t("Use common years","使用共同年份")+'</label><div class="proj-actions"><button class="primary" id="pb-save">'+t("Save indicator","保存指标")+'</button><button type="button" class="secondary" id="pb-cancel">'+t("Cancel","取消")+'</button>'+(card?'<button class="secondary" id="pb-remove" type="button">'+t("Remove indicator","移除指标")+'</button>':"")+'</div></form>';
    $("#pb-label").value=offer?.label||card?.label||"";
    const updateSave=()=>{$("#pb-save").disabled=editor.guidedIncomplete};
    const editor=mountFormulaBuilder($("#pb-builder"),{id:"pb",world:()=>world,regions:()=>[...selected],state:editorState,
      onChange:updateSave,onModeChange:updateSave});
    updateSave();
    builderDraft=()=>({card,editorState:editor.state(),offer:{label:$("#pb-label").value,expression:$("#pb-expr").value,regions:[...selected],
      from:$("#pb-from").value,to:$("#pb-to").value,common:$("#pb-common").checked},query:$("#pb-find").value});
    $("#pb-from").value=source.from||"";$("#pb-to").value=source.to||"";$("#pb-common").checked=Boolean(source.common);
    const choices=()=>{
      editor.refreshCoverage();
      results=$("#pb-find").value.trim()?searchRegions(world,$("#pb-find").value,"",8):[];
      $("#pb-results").innerHTML=results.filter(r=>!selected.has(r.id)).map(r=>'<button type="button" data-region="'+esc(r.id)+'">'+esc(regionName(r))+' · '+esc(r.id)+'</button>').join("");
      $("#pb-selected").innerHTML=[...selected].map(r=>'<button type="button" data-region="'+esc(r)+'" aria-label="'+esc(t("Remove ","移除 ")+regionName(world.regionMap.get(r)))+'">'+esc(regionName(world.regionMap.get(r))||r)+' ×</button>').join("");
      for(const b of area.querySelectorAll("[data-region]"))b.onclick=()=>{const k=b.dataset.region;if(selected.has(k))selected.delete(k);else if(selected.size<8)selected.add(k);else note(t("Choose up to eight regions.","最多选择八个地区。"),true);choices()};
    };
    $("#pb-find").oninput=choices;choices();
    $("#pb-cancel").onclick=()=>{area.replaceChildren();builderDraft=null;if(!dirty)data.projectDirty=null;clearOffer();$("#pj-add").focus()};
    if(card)$("#pb-remove").onclick=()=>perform(async()=>{if(dirty)throw Error(t("Save your draft first.","请先保存草稿。"));await editProject(id,base,{remove:[card.id]});await refresh(t("Indicator removed. Undo is available in Changes.","指标已移除。可在更改记录中撤销。"))});
    area.querySelector("form").onsubmit=e=>{e.preventDefault();perform(async()=>{
      if(dirty)throw Error(t("Save your draft first.","请先保存草稿。"));
      if(!selected.size)throw Error(t("Choose at least one region.","请至少选择一个地区。"));
      const label=$("#pb-label").value.trim(),expression=$("#pb-expr").value.trim(),from=$("#pb-from").value,to=$("#pb-to").value,common=$("#pb-common").checked;
      if(from&&to&&Number(from)>Number(to))throw Error(t("The first year must precede the last.","起始年份不得晚于截止年份。"));
      const recipe={label,expression,regions:[...selected],from,to,common};
      const same=card&&expression===source.expression&&JSON.stringify(recipe.regions)===JSON.stringify(source.regions)&&from===(source.from||"")&&to===(source.to||"")&&common===Boolean(source.common);
      await editProject(id,base,same?{rename:[{id:card.id,label}]}:card?{remove:[card.id]}:{},same?[]:[recipe]);clearOffer();await refresh(t("Indicator saved.","指标已保存。"));
    })};
    $("#pb-label").focus();
  }
  function mount(){
    if(doc){selectProject(doc);data.projectDirty=dirty?id:null}
    render();
    if(doc&&offeredCalculation()&&!dirty&&!data.projectReadOnly)perform(()=>builder(null,offeredCalculation()));
    el.addEventListener("atlas-language",()=>{
      const editing=builderDraft?.();render();
      if(editing){perform(async()=>{await builder(editing.card,editing.offer,editing.editorState);const find=$("#pb-find");if(find){find.value=editing.query;find.oninput()}})}
      else if(doc&&offeredCalculation()&&!dirty&&!data.projectReadOnly)perform(()=>builder(null,offeredCalculation()));
    });
    const update=e=>{
      if(!el.isConnected||e.detail?.project!==id)return;
      if(dirty||el.querySelector(".proj-builder")){if(e.detail.status!=="pending"){versionChanged=true;const save=$("#pj-save");if(save)save.disabled=true}note(t("A copilot action arrived. Your draft is preserved. Use the saved version to review it.","助手操作已送达，草稿已保留。请使用已保存版本查看。"),true);return}
      perform(()=>refresh());
    };
    document.addEventListener("atlas-project-changed",update);
    document.addEventListener("atlas-route",()=>{document.removeEventListener("atlas-project-changed",update);data.projectDirty=null},{once:true});
  }
  return {el,mount};
}
