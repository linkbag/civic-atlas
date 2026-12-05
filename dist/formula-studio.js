import {data} from "./data.js";
import {offerCalculation} from "./project-store.js";
import {isChinese,language} from "./locale-runtime.js";
import {loadWorldCatalog,loadRegionVariables,listRegionVariables} from "./world-catalog.js";
import {formulaInputs} from "./formula-engine.js";
import {esc,t,number,option,trend,sourceLink,download} from "./world-ui.js";
import {mountCustomSeries,userSeriesRevision} from "./user-series.js";

import {presets,defaultRegions,label,localized,errorMessage,gapReason,readRecipes,setupState,storageKey,
 studioLink,formulaHelp,calculateStudioSeries,studioExport,origin,originLabel} from "./studio-core.js";
export {calculateStudioSeries,studioExport} from "./studio-core.js";
import {comparisonLink} from "./region-comparison.js";
import {studioEditor} from "./studio-editor.js";
import {searchRegions,searchMeasures} from "./atlas-query.js";
import {selection,bindProviders} from "./provider-picker.js";
let remembered=null;
const configureURL=s=>history.replaceState(history.state,"",studioLink(s));
export async function formulaStudio(query=""){
 let world=await loadWorldCatalog();const s=query||!remembered?setupState(query,world):{...remembered,regions:remembered.regions.filter(id=>world.regionMap.has(id))};
 const el=document.createElement("section");el.setAttribute("translate","no");el.className="world studio";
 let vars=[],runNumber=0,last=null,draftNumber=0,editNumber=0,promptDraft="",calculating=false,timer,coverageSeq=0,coverage=new Map(),selectedYear=null,previewMode="chart";
 function share(draft){
   remembered={...s,regions:[...s.regions]};
   let inputs=[];try{inputs=formulaInputs(s.expression).filter(id=>world.variableMap.get(id)?.userDefined)}catch{}
   data.studioContext={...remembered,draft,userInputs:inputs};
   document.dispatchEvent(new Event("atlas-studio-state"));
 }
 function stale(reason){const box=el.querySelector("#lab-stale");box.textContent=reason;box.hidden=!reason;
   for(const b of el.querySelectorAll("#lab-csv,#lab-share"))b.disabled=!!reason;
 }
 function notice(msg){el.querySelector("#lab-status").textContent=msg}
 function variables(){vars=world.variables}
 function dirty(){editNumber++;runNumber++;calculating=false;clearTimeout(timer);
   share(true);el.querySelector("#lab-save").disabled=true;
   stale(last?t("Previous result · your settings have changed.","上一次的结果 · 设置已更改。"):"");
   notice(t("Updating calculation…","正在更新计算…"));
   timer=setTimeout(()=>{if(el.isConnected)run()},380);
 }
 function paint(){
 variables();
 el.innerHTML=studioEditor(s,data.formulaAI);bindProviders(el);
 const $=id=>el.querySelector("#"+id),expr=$("lab-expr");
 if(matchMedia("(max-width:700px)").matches)$("lab-controls").open=false;
 $("lab-period").open=!!(s.from||s.to||s.common);
 $("lab-project").hidden=Boolean(data.projectReadOnly);
 $("lab-project").onclick=()=>offerCalculation({label:s.name||s.expression,expression:s.expression,regions:[...s.regions],from:s.from,to:s.to,common:s.common});
 $("lab-ask").setAttribute("aria-controls","atlas-assistant");
 $("lab-ask").onclick=e=>document.dispatchEvent(new CustomEvent("atlas-open-assistant",{detail:{trigger:e.currentTarget}}));
 function reveal(node){node.open=true;node.scrollIntoView({block:"start"});node.querySelector("summary")?.focus()}
 $("lab-library").onclick=()=>reveal($("lab-shelf"));
 $("lab-import").onclick=()=>{const d=$("lab-custom").querySelector("details");if(d)reveal(d)};
 function insert(txt){expr.setRangeText(txt,expr.selectionStart,expr.selectionEnd,"end");expr.focus();expr.oninput()}
 el.querySelector(".studio-operators").onclick=e=>{const k=e.target.closest("button")?.dataset.snippet;if(!k)return;const sel=expr.value.slice(expr.selectionStart,expr.selectionEnd);insert(k==="lag"||k==="moving_avg"?k+"("+(sel||$("lab-var").value||"population")+", "+(k==="lag"?1:3)+")":" "+k+" ")};
 function varOptions(){variables();const q=$("lab-var-find").value,filter=$("lab-availability").value,prev=$("lab-var").value;
   const eligible=vars.filter(v=>filter==="catalog"||(coverage.get(v.id)||0)>=(filter==="all"?Math.max(1,s.regions.length):1));
   const items=searchMeasures(eligible,q,"",32);
   $("lab-var").innerHTML=items.map(v=>option(v.id,label(v)+" · "+v.id,prev)).join("");variableInfo()
 }
 function variableInfo(){const v=world.variableMap.get($("lab-var").value);$("lab-insert").disabled=!v;$("var-def").textContent=v?[v.id,v.unit,(coverage.get(v.id)||0)+"/"+s.regions.length+" "+t("regions with annual values","个地区有年度数值"),localized(v,"description")||localized(v,"caveat")].filter(Boolean).join(" · "):t("No matching annual input. Search the entire catalog or change regions.","没有匹配的年度指标。可检索全部目录或更改地区。")}
 async function refreshCoverage(){
   const seq=++coverageSeq;const lists=await Promise.allSettled(s.regions.map(id=>listRegionVariables(id)));if(seq!==coverageSeq)return;
   coverage=new Map();for(const list of lists)if(list.status==="fulfilled")for(const f of list.value)if(f.annualNumericCount>0)coverage.set(f.id,(coverage.get(f.id)||0)+1);
   varOptions();if(lists.some(r=>r.status==="rejected"))$("var-def").textContent=t("Some regional coverage could not load. Try again or search the entire catalog.","部分地区覆盖未能加载。可重试或检索全部目录。");
 }
 function regionOptions(){const q=$("lab-geo-find").value;const matches=searchRegions(world,q,"",24).filter(g=>!s.regions.includes(g.id)).slice(0,12);$("lab-geo").innerHTML=matches.map(g=>option(g.id,g.country+" · "+label(g))).join("");$("lab-add").disabled=!matches.length||s.regions.length>=8}
 function chips(){$("lab-count").textContent=s.regions.length+" / 8";$("lab-chips").innerHTML=s.regions.map(id=>'<button class="lab-chip" type="button" data-remove="'+esc(id)+'" aria-label="'+esc(t("Remove ","移除 ")+label(world.regionMap.get(id)))+'">'+esc(label(world.regionMap.get(id)))+' ×</button>').join("");regionOptions();refreshCoverage()}
 $("lab-availability").onchange=varOptions;$("lab-geo-find").onkeydown=e=>{if(e.key==="Enter"&&!$("lab-add").disabled){e.preventDefault();$("lab-add").click()}};
 $("lab-chips").onclick=e=>{const id=e.target.closest("[data-remove]")?.dataset.remove;if(id){s.regions=s.regions.filter(k=>k!==id);chips();dirty()}};
 $("lab-add").onclick=()=>{const id=$("lab-geo").value;if(!id||s.regions.includes(id)||s.regions.length>=8)return;s.regions.push(id);$("lab-geo-find").value="";chips();dirty()};
 $("lab-geo-find").oninput=regionOptions;$("lab-var-find").oninput=varOptions;$("lab-var").onchange=variableInfo;
 $("lab-insert").onclick=()=>{if(!$("lab-var").value)return;expr.setRangeText($("lab-var").value,expr.selectionStart,expr.selectionEnd,"end");expr.focus();expr.oninput()};
 expr.oninput=()=>{s.expression=expr.value;$("lab-preset").value=s.expression;dirty()};
 $("lab-name").oninput=e=>{
   s.name=e.target.value;editNumber++;
   share(!last||$("lab-save").disabled);const title=$("lab-result").querySelector("h2");if(title&&last&&!$("lab-save").disabled)title.textContent=s.name||s.expression;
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
 if($("lab-ai"))$("lab-ai").onclick=async()=>{const q=$("lab-prompt").value.trim();if(!q)return;const button=$("lab-ai"),output=$("lab-ai-status"),id=++draftNumber,revision=editNumber,chosen=selection();button.disabled=true;output.textContent=t("Requesting a formula…","正在请求公式…");
 try{variables();let used=[];try{used=formulaInputs(s.expression)}catch{}const selected=$("lab-var").value,tokens=q.toLowerCase().split(/\s+/).filter(k=>k.length>2);const ranked=vars.map(v=>[v,(used.includes(v.id)||selected===v.id?100:0)+(v.canonical?20:0)+tokens.filter(k=>[v.id,v.name,v.nameZh].join(" ").toLowerCase().includes(k)).length*4]).sort((a,b)=>b[1]-a[1]);const res=await fetch("/api/private/formula",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...chosen,question:q,locale:language(),variables:ranked.slice(0,60).map(([v])=>({id:v.id,name:label(v),unit:v.unit}))})});const r=await res.json();if(!res.ok)throw Error(r.error);if(id!==draftNumber||revision!==editNumber||JSON.stringify(chosen)!==JSON.stringify(selection())||!button.isConnected){if(button.isConnected)output.textContent=t("Draft discarded because the form changed.","输入已更改，本次草稿已忽略。");return}output.textContent=r.note;if(!r.expression)return;const proposed=formulaInputs(r.expression);if(!proposed.length||proposed.some(k=>!world.variableMap.has(k)))throw Error(t("The draft references an unavailable input. Your expression was kept.","草稿引用了不可用输入，原表达式已保留。"));s.expression=expr.value=r.expression;$("lab-preset").value=r.expression;s.name=$("lab-name").value=r.name;dirty();await run()}catch(e){output.textContent=errorMessage(e)}finally{button.disabled=false}};
 function privateSaved(){
   if(!data.globalWorkspace)return;
   fetch("/api/private/formulas",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(items=>{
     $("lab-private-saved").innerHTML=items.length?'<h3>'+t("Private workstation","私有工作站")+'</h3>'+items.map(r=>'<a class="studio-private-recipe" href="'+esc(studioLink(r))+'">'+esc(r.name)+' · v'+esc(r.version)+'<code>'+esc(r.expression)+'</code>'+(r.userInputs?.length?'<small>'+t('Requires imported inputs','需要导入输入')+' · '+esc(r.userInputs.join(', '))+'</small>':'')+'</a>').join(""):"";
   }).catch(()=>{if($("lab-private-saved"))$("lab-private-saved").textContent=t("Private library unavailable.","私有资料库暂时不可用。")})
 }
 el.onPrivateUpdate=async()=>{
   privateSaved();try{const next=await loadWorldCatalog();if(el.isConnected&&world!==next){world=next;variables();refreshCoverage();dirty()}}
   catch(e){if(el.isConnected)notice(errorMessage(e))}
 };privateSaved();
 chips();varOptions();saved();mountCustomSeries($("lab-custom"),world,()=>{variables();refreshCoverage();dirty()});
 }
 async function run(){
 clearTimeout(timer);const id=++runNumber;calculating=true;const result=el.querySelector("#lab-result");result.setAttribute("aria-busy","true");el.querySelector("#lab-save").disabled=true;
 function invalid(message){notice(message);stale(last?t("Previous result · ","上一次的结果 · ")+message:message);
   if(!last)result.replaceChildren();el.querySelector("#lab-expr").setAttribute("aria-invalid","true");share(true)}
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
 stale("");el.querySelector("#lab-expr").removeAttribute("aria-invalid");share(false);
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
 const summaryYear=shown.includes(selectedYear)?selectedYear:common[0]||shown[0];
 result.innerHTML='<section class="world-panel lab-output"><div class="studio-output-head"><div><div class="world-kicker">'+t("RESULT PREVIEW","结果预览")+'</div><h2>'+esc(s.name||presets.find(p=>p[2]===expression)?.[isChinese()?1:0]||expression)+'</h2></div><div class="studio-period">'+(shown.length?'<label>'+t("Inspect year","查看年份")+' <select id="lab-year">'+shown.map(y=>option(String(y),y,String(summaryYear))).join("")+'</select></label>':"")+'</div></div><code class="studio-used">'+esc(expression)+'</code><div id="lab-highlights" class="studio-highlights"></div>'+
 '<p class="lab-notice">'+esc(note)+(series.length>1?' · '+number(common.length)+' '+t(common.length===1?"common year":"common years","个共同年份"):'')+'</p>'+
 gapHelp+'<div class="studio-viewbar"><div role="group" aria-label="'+t("Results view","结果视图")+'"><button type="button" data-preview="chart">'+t("Trend","趋势图")+'</button><button type="button" data-preview="table">'+t("Table","数据表")+'</button></div><button class="studio-tool" type="button" id="lab-share">'+t("Copy view link","复制视图链接")+'</button></div><div id="lab-trend">'+(aligned?trend(displayed,series[0].unit,{inspect:true}):displayed.map((x,i)=>'<div class="lab-facet"><b>'+esc(x.name+" · "+x.unit)+'</b>'+trend([x],x.unit,{inspect:true,offset:i})+'</div>').join(""))+'</div>'+
 '<div class="world-actions"><a class="secondary" href="'+esc(comparisonLink(s))+'">'+t("Compare this result","比较此结果")+' →</a><button class="secondary" id="lab-csv">'+t("Export results and sources","导出结果及来源")+'</button></div><div class="world-scroll" id="lab-table"><table><thead><tr><th>'+t("Year","年份")+'</th>'+series.map(x=>'<th>'+esc(x.name)+'<small>'+esc(x.unit)+'</small></th>').join("")+'</tr></thead><tbody>'+shown.map(y=>'<tr><th>'+y+'</th>'+maps.map((m,k)=>'<td><button class="lab-cell" data-year="'+y+'" data-region="'+k+'">'+number(m.get(y)?.value)+'</button></td>').join("")+'</tr>').join("")+'</tbody></table></div><p class="lab-help">'+t("Select a value or chart point to see its source observations and uncertainty.","选择数值或图上的数据点以查看来源观测及不确定性。")+'</p><section id="lab-evidence" aria-live="polite" tabindex="-1"></section><details><summary>'+t("Input definitions and releases","输入口径与来源版本")+'</summary>'+series.map(x=>'<h3>'+esc(x.name)+'</h3><p>'+esc(localized(x.region,"boundary"))+'</p><ul>'+ids.map(k=>details(x,k)).join("")+'</ul>').join("")+'</details></section>';
 function setPreview(mode){previewMode=mode;result.querySelector("#lab-trend").hidden=mode!=="chart";result.querySelector("#lab-table").hidden=mode!=="table";
   for(const b of result.querySelectorAll("[data-preview]"))b.setAttribute("aria-pressed",String(b.dataset.preview===mode))}
 for(const b of result.querySelectorAll("[data-preview]"))b.onclick=()=>setPreview(b.dataset.preview);
 setPreview(previewMode);
 result.querySelector("#lab-share").onclick=async()=>{
   const url=new URL(studioLink(s),location.href).href;
   try{await navigator.clipboard.writeText(url);notice(t("View link copied.","视图链接已复制。"))}catch{
     let field=result.querySelector("#lab-link");if(!field){field=document.createElement("input");field.id="lab-link";field.readOnly=true;field.setAttribute("aria-label",t("Calculation link","计算链接"));result.querySelector(".studio-viewbar").after(field)}
     field.value=url;field.focus();field.select();notice(t("Copy the selected view link.","请复制所选的视图链接。"))}
 };
 const highlights=y=>{for(const dot of result.querySelectorAll("[data-chart-year]"))dot.classList.toggle("chosen-year",Number(dot.dataset.chartYear)===Number(y));result.querySelector("#lab-highlights").innerHTML=series.map((x,i)=>{const r=maps[i].get(Number(y));return '<button class="studio-value" data-region="'+i+'" data-year="'+esc(y||"")+'"><small>'+esc(x.name)+'</small><strong>'+number(r?.value)+'</strong><span>'+esc(x.unit||"")+' · '+esc(y||"—")+'</span></button>'}).join("")};
 highlights(summaryYear);const picker=result.querySelector("#lab-year");if(picker)picker.onchange=()=>{selectedYear=Number(picker.value);highlights(selectedYear)};
 result.onclick=e=>{const btn=e.target.closest("[data-year],[data-chart-year]");if(!btn)return;const i=Number(btn.dataset.region??btn.dataset.chartRegion),y=Number(btn.dataset.year??btn.dataset.chartYear),p=maps[i].get(y);
 if(picker&&shown.includes(y)){selectedYear=y;picker.value=String(y);highlights(y)}
 result.querySelector("#lab-evidence").innerHTML='<h3>'+esc(series[i].name+" · "+y)+'</h3><p>'+esc(gapReason(p,series[i].fields))+'</p>'+((p?.evidence||[]).map(v=>'<p><code>'+esc(v.variable)+'</code> · '+v.year+' · '+number(v.inputValue)+' '+esc(v.inputUnit)+' '+sourceLink(v.sourceUrl,v.sourceName)+' '+esc(v.missingReason||"")+(v.sourceDefinition?'<small> · '+esc(v.sourceDefinition)+'</small>':"")+(v.moe!=null?' · 90% MOE ±'+number(v.moe):'')+(v.ci95?' · 95% CI '+esc(v.ci95.join(" – ")):'')+'</p>').join("")||esc(t("No source observation in this period.","本期无来源观测。")));const detail=result.querySelector("#lab-evidence");detail.focus({preventScroll:true});detail.scrollIntoView({block:"nearest"})};
 result.querySelector("#lab-csv").onclick=()=>download("civic-atlas-derived.csv",studioExport(series,shown,expression,s.name,judgement));
 const anyDisplayed=displayed.some(x=>x.rows.some(p=>Number.isFinite(p.value)));
 notice(anyDisplayed?t("Calculation complete.","计算完成。"):t("No numeric results in this selection. Check the year range, input coverage and missing-value reasons.","此选项没有数值结果。请检查年份范围、输入覆盖及缺失原因。"));
 }catch(e){if(id===runNumber)invalid(errorMessage(e))}
 finally{if(id===runNumber){calculating=false;result.setAttribute("aria-busy","false")}}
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
 paint();return {el,mount(){share(true);run();el.addEventListener("atlas-language",changeLanguage);
   const updated=()=>el.onPrivateUpdate?.();document.addEventListener("atlas-private-updated",updated);
   document.addEventListener("atlas-route",()=>{clearTimeout(timer);runNumber++;draftNumber++;document.removeEventListener("atlas-private-updated",updated)},{once:true})}};
}
