import {esc,t} from "./world-ui.js";
import {isChinese} from "./locale-runtime.js";
import {listRegionVariables} from "./world-catalog.js";
import {arithmetic,transforms,formulaParts,functionCall,makeFunction,findInputs} from "./formula-parts.js";

const tr=row=>t(row[1],row[2]);
const measureName=v=>(isChinese()?v?.nameZh:v?.name)||v?.name||v?.id||"";
const symbol=k=>arithmetic.find(a=>a[0]===k)?.[1]||k;
const button=(act,text,attrs="")=>'<button type="button" data-do="'+act+'" '+attrs+'>'+text+'</button>';
const attr=(key,value)=>key+'="'+esc(String(value))+'"';
const iconName=(name,tip)=>attr("aria-label",name)+' '+attr("title",tip||name);
const unitName=u=>isChinese()?({people:"人",pairs:"对","local currency":"本币","per 1,000":"每千人",ratio:"比例"})[u]||u:u;
export function formulaBuilderHTML(id,value){
  return '<section class="formula-builder" id="'+id+'-builder" aria-label="'+t("Formula editor","公式编辑器")+'"><div class="fb-heading"><strong>'+t("Formula","公式")+'</strong><div class="fb-modes" role="group" aria-label="'+t("Editing mode","编辑模式")+'">'+
    button("build",t("Build","点选"))+button("text",t("Text","文本"))+'</div></div>'+
    '<div class="fb-visual"><div class="fb-parts" role="group" aria-label="'+t("Formula steps","公式组成")+'"></div>'+
    '<div class="fb-tools" role="group" aria-label="'+t("Formula operations","公式运算")+'">'+
    arithmetic.map(([key,sign,en,zh])=>button("append",sign,attr("data-key",key)+" "+iconName(t(en,zh)))).join("")+
    button("more",t("Functions","函数")+' <span aria-hidden="true">▾</span>',attr("aria-expanded","false"))+
    '</div></div><div class="fb-raw" hidden><label for="'+id+'-expr">'+t("Expression","表达式")+'</label><textarea id="'+id+'-expr" maxlength="1000" rows="3" spellcheck="false" dir="ltr">'+esc(value)+'</textarea></div>'+
    '<div class="fb-menu" hidden></div><div class="fb-foot"><span class="fb-status" role="status"></span><div>'+button("undo","↶",iconName(t("Undo formula edit","撤销公式更改")))+button("redo","↷",iconName(t("Redo formula edit","重做公式更改")))+'</div></div></section>';
}

export function mountFormulaBuilder(root,{id,world,regions,title=()=>"",onChange,onRun,onModeChange,state={}}){
  const $=s=>root.querySelector(s),field=$("#"+id+"-expr"),menu=$(".fb-menu"),partsEl=$(".fb-parts"),status=$(".fb-status");
  let mode=state.mode||"build",opened=null,target=null,model=null,query=state.query||"",filter=state.filter||"catalog",active=0,limit=12,matches=[],picked=state.picked||"";
  let coverage=null,coverageError=false,regionKey=null,seq=0,workStart=field.value,typing=false;
  const undo=state.undo||[],redo=state.redo||[];
  const btn=k=>$('[data-do="'+k+'"]');
  const firstHole=()=>model?.holes[0];
  const unfinished=()=>mode==="build"&&Boolean(model&&(model.holes.length||model.depth>0));
  const trailingHole=()=>target?.kind==="hole"&&!field.value.slice(target.end).trim();
  function scan(){try{return formulaParts(field.value)}catch{return null}}
  function footer(message){
    status.textContent=message??(mode==="text"?"":!model?t("Edit the text to fix an unrecognized character.","请在文本模式中修正无法识别的字符。"):
      model.holes.length?t("Choose a measure or a number.","选择指标或数值。"):model.depth>0?t("Close the group when it is complete.","完成此组后请补上右括号。"):"");
    btn("undo").disabled=!undo.length;btn("redo").disabled=!redo.length;
  }
  function tokens(){
    model=scan();
    $(".fb-visual").hidden=mode!=="build";$(".fb-raw").hidden=mode!=="text";
    for(const k of ["build","text"])btn(k).setAttribute("aria-pressed",String(k===mode));
    const catalog=world().variableMap;
    partsEl.innerHTML=(model?.parts||[]).map(p=>{
      const range=attr("data-at",p.start)+' '+attr("data-kind",p.kind);
      if(p.kind==="hole")return button("part",t("Choose measure","选择指标")+' <span aria-hidden="true">▾</span>',range+' class="fb-hole" aria-haspopup="listbox"');
      if(p.kind==="measure"){const v=catalog.get(p.text),name=measureName(v)||p.text;
        return button("part",esc(name)+' <span aria-hidden="true">▾</span>',range+' class="fb-measure" aria-haspopup="listbox" '+iconName(t("Replace ","替换 ")+name,[name,unitName(v?.unit),p.text].filter(Boolean).join(" · ")));
      }
      if(p.kind==="number")return button("part",esc(p.text),range+' class="fb-number" '+iconName(t("Edit number ","编辑数值 ")+p.text));
      if(p.kind==="function"){const fn=transforms.find(f=>f[0]===p.text);return button("part",esc(fn?tr(fn):p.text),range+' class="fb-function" '+iconName(t("Edit function","编辑函数")+" · "+p.text))}
      if(p.kind==="operator")return button("part",symbol(p.text),range+' class="fb-op" '+iconName(t("Change operator","更改运算符")+" "+symbol(p.text)));
      return '<span class="fb-punct">'+esc(symbol(p.text))+'</span>';
    }).join("")+(model&&model.depth>0&&!model.holes.length?button("close-group",t("Close )","闭合 )"),'class="fb-hole"'):"");
    if(!model)partsEl.textContent=field.value;
    for(const b of root.querySelectorAll('[data-do="append"]'))b.disabled=!model||Boolean(firstHole());
    btn("more").disabled=!model||(model.depth>0&&!firstHole());btn("more").setAttribute("aria-expanded",String(opened==="more"));footer();
  }
  function hide(focus=false){
    const old=target,kind=opened;opened=null;target=null;menu.hidden=true;menu.replaceChildren();btn("more").setAttribute("aria-expanded","false");
    if(focus){(old&&partsEl.querySelector('[data-at="'+old.start+'"][data-kind="'+old.kind+'"]')||((kind==="more")?btn("more"):partsEl.querySelector("button")||btn("build"))).focus()}
  }
  function push(){undo.push({expression:field.value,name:title()});if(undo.length>60)undo.shift();redo.length=0}
  function commit(value,{name,remember=true,next=false,focusAt=null}={}){
    if(value.length>field.maxLength){footer(t("The formula limit is 1,000 characters.","公式长度上限为 1,000 个字符。"));return false}
    if(remember&&field.value!==value)push();
    typing=false;field.value=value;workStart=value;hide();tokens();onChange?.(value,name);
    if(mode==="build"&&next&&firstHole())open("measure",firstHole());
    else if(focusAt!==null){const n=partsEl.querySelector('[data-at="'+focusAt+'"]')||partsEl.querySelector("button:last-of-type");n?.focus()}
    return true;
  }
  function replace(text,next=true){
    const range=target||firstHole();if(!range)return;
    const value=field.value.slice(0,range.start)+text+field.value.slice(range.end);
    commit(value,{next,focusAt:range.start});
  }
  function restore(stack,other){
    const item=stack.pop();if(!item)return;
    other.push({expression:field.value,name:title()});
    commit(item.expression,{name:item.name,remember:false});
    if(mode==="text")field.focus();
  }
  function coverageText(v){
    const n=regions().length;
    if(!n)return t("No regions selected","尚未选择地区");
    if(!coverage)return t("Checking coverage…","正在核对覆盖…");
    const count=coverage.get(v.id)||0;
    if(coverageError)return count+"+ / "+n+" · "+t("partial coverage check","部分地区已核对");
    return count?count+"/"+n+" "+t("regions · any year","个地区 · 任一年份"):t("No annual values here","所选地区无年度数值");
  }
  function info(v){
    const scope=v.userDefined?t("Imported","导入"):v.canonical?t("Shared measure","统一指标"):v.country==="US"?t("U.S.","美国"):t("China","中国");
    return [scope,unitName(v.unit),coverageText(v)].filter(Boolean).join(" · ");
  }
  function activeOption(scroll=false){
    const input=$(".fb-search");
    if(!input)return;
    const options=[...menu.querySelectorAll('[role="option"]')];
    active=Math.min(Math.max(0,active),options.length-1);
    options.forEach((o,i)=>o.setAttribute("aria-selected",String(i===active)));
    if(active>=0){input.setAttribute("aria-activedescendant",options[active].id);if(scroll)options[active].scrollIntoView({block:"nearest"})}
    else input.removeAttribute("aria-activedescendant");
  }
  function list(preserve=false){
    if(opened!=="measure")return;
    const selected=preserve?matches[active]?.id:null;
    matches=findInputs(world().variables,query,coverage,filter,regions().length);
    if(selected){const index=matches.findIndex(v=>v.id===selected);if(index>=0&&index<limit)active=index}
    const box=$(".fb-options");box.innerHTML=matches.slice(0,limit).map((v,i)=>{
      const name=measureName(v),detail=v.canonical?"":v.sourceDefinition||v.description;
      return '<div role="option" id="'+id+'-option-'+i+'" '+attr("data-index",i)+' '+attr("title",[name,v.id,detail].filter(Boolean).join(" · "))+'><strong>'+esc(name)+'</strong><small>'+esc(info(v))+'</small>'+
        (detail?'<small class="fb-definition">'+esc(detail)+'</small>':"")+'</div>';
    }).join("");
    const pending=!coverage&&filter!=="catalog";
    const count=pending?t("Checking selected regions…","正在核对所选地区…"):matches.length?t("Matches","匹配项")+" "+matches.length:t("No matching measures","未找到匹配指标");
    $(".fb-count").textContent=coverageError?count+" · "+t("Some regions could not be checked","部分地区未能核对"):count;
    $(".fb-empty").hidden=pending||Boolean(matches.length);
    btn("all-data").hidden=filter==="catalog";
    btn("more-results").hidden=matches.length<=limit;activeOption();
  }
  function measureMenu(){
    menu.innerHTML='<div class="fb-menu-head"><label for="'+id+'-var-find">'+(target?.kind==="measure"?t("Replace measure","替换指标"):t("Choose measure","选择指标"))+'</label>'+button("dismiss","×",iconName(t("Close picker","关闭选择器")))+'</div>'+
      '<input class="fb-search" id="'+id+'-var-find" type="search" maxlength="180" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="'+id+'-options" autocomplete="off" placeholder="'+t("Search GDP, population…","搜索 GDP、人口、建成区…")+'">'+
      '<select class="fb-filter" id="'+id+'-availability" aria-label="'+t("Annual data coverage across all years","所有年份的年度数据覆盖")+'">'+
      [["catalog",t("Entire catalog","全部目录")],["any",t("Values in any selected region","任一所选地区有值")],["all",t("Values in every selected region","所有所选地区都有值")]].map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join("")+'</select>'+
      '<div class="fb-count" role="status"></div><div id="'+id+'-options" class="fb-options" role="listbox" aria-label="'+t("Matching measures","匹配指标")+'"></div>'+
      '<div class="fb-empty">'+t("Try another name or part of a word.","请尝试其他名称或关键词。")+' '+button("all-data",t("Search entire catalog","搜索全部目录"))+'</div>'+button("more-results",t("Show more results","显示更多结果"))+
      '<div class="fb-alternates">'+button("number-instead",t("Use a number","使用数值"))+(trailingHole()?button("open-group",t("Start group (","左括号 (")):"")+'</div>';
    const input=$(".fb-search");input.value=query;$(".fb-filter").value=filter;
    input.oninput=()=>{query=input.value;active=0;limit=12;list()};
    $(".fb-filter").onchange=e=>{filter=e.target.value;active=0;limit=12;list()};
    input.onkeydown=e=>{
      if(e.isComposing)return;
      if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){
        if(["Home","End"].includes(e.key)&&input.value)return;
        e.preventDefault();const end=Math.min(limit,matches.length)-1;
        active=e.key==="Home"?0:e.key==="End"?end:Math.max(0,Math.min(end,active+(e.key==="ArrowDown"?1:-1)));activeOption(true);
      }else if(e.key==="Enter"){e.preventDefault();if(matches[active])choose(matches[active])}
    };
    list();input.focus();
  }
  function choose(v){picked=v.id;replace(v.id)}
  function open(kind,part=null,keepQuery=false){
    opened=kind;target=part;menu.hidden=false;
    if(!keepQuery){query="";limit=12;active=0}
    btn("more").setAttribute("aria-expanded",String(kind==="more"));
    if(kind==="measure"){measureMenu();return}
    const heading=kind==="operator"?t("Replace operator","替换运算符"):kind==="number"?t("Choose a number","选择数值"):
      part?.kind==="function"?t("Change function","更改函数"):part?.kind==="hole"?t("Insert function","插入函数"):t("Apply to this formula","应用于整个公式");
    const head='<div class="fb-menu-head"><strong>'+heading+'</strong>'+button("dismiss","×",iconName(t("Close picker","关闭选择器")))+'</div>';
    if(kind==="number"){
      menu.innerHTML=head+'<div class="fb-num-row"><input class="fb-num" type="text" inputmode="decimal" maxlength="80" aria-label="'+t("Number","数值")+'">'+button("set-number",t("Use number","确定"))+'</div><div class="fb-num-presets">'+["1","3","5","100","1000"].map(n=>button("numeric",n,attr("data-key",n))).join("")+'</div>';
      const input=$(".fb-num");input.value=part?.kind==="number"?part.text:"";input.focus();input.select();
      input.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();setNumber(input.value)}};return;
    }
    if(kind==="operator"){
      menu.innerHTML=head+'<div class="fb-op-options">'+arithmetic.map(([key,sign,en,zh])=>button("operator",sign+" "+t(en,zh),attr("data-key",key))).join("")+'</div>';
    }else{
      menu.innerHTML=head+'<div class="fb-functions">'+transforms.map(f=>button("transform",tr(f),attr("data-key",f[0]))).join("")+'</div><div class="fb-alternates">'+
        (part?.kind==="function"?button("unwrap",t("Remove function","移除函数")):part?.kind==="hole"?button("number-instead",t("Use a number","使用数值"))+(trailingHole()?button("open-group",t("Start group (","左括号 (")):""):button("group",t("Group formula ( )","用括号组合公式")))+
        (field.value?button("clear",t("Clear formula","清空公式")):"")+'</div>';
    }
    menu.querySelector('[data-do="operator"],[data-do="transform"]')?.focus();
  }
  function setNumber(text){
    text=text.trim();
    if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)||!Number.isFinite(Number(text))){footer(t("Enter a finite number.","请输入有限数值。"));return}
    replace(text);
  }
  function editFunction(key){
    const expression=field.value;
    if(target?.kind==="function"){
      if(key===target.text){hide(true);return}
      const call=functionCall(expression,target);if(!call){footer(t("Finish the function in Text mode first.","请先在文本模式中补全函数。"));return}
      target=call;replace(key?makeFunction(key,call.first):"("+call.first+")");return;
    }
    if(target?.kind==="hole"){replace(makeFunction(key,""));return}
    commit(makeFunction(key,expression.trim()),{next:true,focusAt:0});
  }
  function fresh(){mode="build";filter="catalog";picked="";commit("",{name:"",next:true})}
  function switchMode(next){
    const before=unfinished();typing=false;mode=next;hide();tokens();
    if(before!==unfinished())onModeChange?.();
  }
  function focusInput(){
    switchMode("build");
    const part=firstHole()||model?.parts.find(p=>p.kind==="measure");
    if(part)open("measure",part);else{switchMode("text");field.focus()}
  }
  root.onclick=e=>{
    const choice=e.target.closest('[role="option"]');if(choice&&menu.contains(choice)){choose(matches[Number(choice.dataset.index)]);return}
    const b=e.target.closest("[data-do]");if(!b||b.disabled)return;
    const key=b.dataset.key,act=b.dataset.do;
    if(act==="part"){
      const part=model.parts.find(p=>p.start===Number(b.dataset.at)&&p.kind===b.dataset.kind);
      if(part)open(part.kind==="function"?"more":part.kind==="hole"?"measure":part.kind,part);
    }else if(act==="build"||act==="text"){switchMode(act);if(act==="text")field.focus();else if(firstHole())open("measure",firstHole())}
    else if(act==="append")commit(field.value.trimEnd()+" "+key+" ",{next:true});
    else if(act==="more"){if(opened==="more")hide(true);else open("more",firstHole())}
    else if(act==="operator")replace(key,false);
    else if(act==="number-instead")open("number",target);
    else if(act==="numeric"||act==="set-number")setNumber(key||$(".fb-num").value);
    else if(act==="transform"||act==="unwrap")editFunction(act==="unwrap"?null:key);
    else if(act==="group")commit("("+field.value.trim()+")",{focusAt:1});
    else if(act==="open-group")replace("(");
    else if(act==="close-group")commit(field.value.trimEnd()+")",{focusAt:0});
    else if(act==="undo"||act==="redo")restore(act==="undo"?undo:redo,act==="undo"?redo:undo);
    else if(act==="clear")fresh();
    else if(act==="dismiss")hide(true);
    else if(act==="all-data"){filter="catalog";$(".fb-filter").value=filter;list();$(".fb-search").focus()}
    else if(act==="more-results"){const previous=limit;limit+=24;active=previous;list();$(".fb-search").focus();activeOption(true)}
  };
  root.onkeydown=e=>{if(e.key==="Escape"&&opened){e.preventDefault();e.stopPropagation();hide(true)}};
  root.onfocusout=e=>{
    const next=e.relatedTarget;
    // WebKit briefly focuses the surrounding main element on pointer-down inside the picker.
    if(opened&&next&&!root.contains(next)&&!next.contains(root)&&next.id!=="atlasLanguage")hide();
  };
  field.onfocus=()=>{workStart=field.value;typing=false};
  field.oninput=()=>{
    if(!typing){undo.push({expression:workStart,name:title()});if(undo.length>60)undo.shift();redo.length=0;typing=true}
    tokens();onChange?.(field.value);
  };
  field.onkeydown=e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();onRun?.()}};
  async function refreshCoverage(force=false){
    const ids=[...regions()],key=JSON.stringify(ids);
    if(!force&&regionKey===key)return;
    if(force)tokens();
    const generation=++seq;regionKey=key;coverage=null;coverageError=false;
    if(opened==="measure")list(true);
    const lists=await Promise.allSettled(ids.map(g=>listRegionVariables(g)));
    if(generation!==seq||!root.parentNode)return;
    coverage=new Map();coverageError=lists.some(r=>r.status==="rejected");
    for(const r of lists)if(r.status==="fulfilled")for(const v of r.value)if(v.annualNumericCount>0)coverage.set(v.id,(coverage.get(v.id)||0)+1);
    if(opened==="measure")list(true);
  }
  if(!scan())mode="text";
  tokens();
  if(state.opened&&mode==="build"){const p=model?.parts.find(p=>p.start===state.at&&p.kind===state.kind);if(p||state.opened==="more")open(state.opened,p,true)}
  return {fresh,focusInput,refreshCoverage,get selectedId(){return picked},get guidedIncomplete(){return unfinished()},
    get incompleteMessage(){return model?.holes.length?t("Choose a measure or number to complete the formula.","请选择指标或数值以补全公式。"):t("Close the group to finish the formula.","请补上右括号以完成公式。")},
    set(value,name){commit(value,{name});if(!scan()){mode="text";tokens()}},
    state:()=>({mode,opened,at:target?.start,kind:target?.kind,query,filter,picked,undo,redo})};
}
