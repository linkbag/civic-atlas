import {esc,t,option} from "./world-ui.js";
import {presets,formulaHelp} from "./studio-core.js";
import {providerControls} from "./provider-picker.js";
import {formulaBuilderHTML} from "./formula-builder.js";
import {icon} from "./data.js";

export function studioEditor(s,ai){
 const btn=(id,en,zh)=>'<button type="button" id="'+id+'" class="secondary">'+t(en,zh)+'</button>';
 const linkBtn=(id,iconId,en,zh)=>'<button type="button" id="'+id+'" class="studio-tool">'+icon(iconId,16)+t(en,zh)+'</button>';
 return '<div class="studio-heading"><div><div class="world-kicker">'+t("REGIONAL ANALYSIS","区域分析")+'</div><h1>'+t("Formula Studio","公式工作台")+'</h1></div><div class="studio-tools">'+linkBtn("lab-new","plus","New formula","新建公式")+linkBtn("lab-library","book","Saved indicators","已保存指标")+linkBtn("lab-import","database","Import data","导入数据")+linkBtn("lab-project","book","Add to project","添加到项目")+linkBtn("lab-ask","spark","Ask Copilot","询问助手")+'</div></div>'+
 '<div class="studio-layout"><details id="lab-controls" class="world-panel studio-controls" open><summary><span>'+icon("filter",17)+t("Calculation settings","计算设置")+'</span>'+icon("down",16)+'</summary><div class="studio-fields">'+
 '<label>'+t("Start from a template","从模板开始")+'<select id="lab-preset">'+option("",t("Custom formula","自定义公式"))+presets.map(([en,zh,e])=>option(e,t(en,zh),s.expression)).join("")+'</select></label>'+
 formulaBuilderHTML("lab",s.expression)+formulaHelp()+
 '<div class="studio-section-title"><h2>'+t("Regions","地区")+'</h2><span id="lab-count"></span></div><div id="lab-chips"></div>'+
 '<label for="lab-geo-find">'+t("Add a region","添加地区")+'</label><input id="lab-geo-find" type="search" placeholder="'+t("Search by name or abbreviation","按名称或简称检索")+'"><div class="lab-inline"><select id="lab-geo" aria-label="'+t("Matching regions","匹配的地区")+'"></select>'+btn("lab-add","Add","添加")+'</div>'+
 '<details id="lab-period" class="studio-fold"><summary>'+t("Time period and alignment","年份与对齐方式")+'</summary><div><div class="lab-range"><label>'+t("From year","起始年")+'<input id="lab-from" type="number" min="1800" max="2200" placeholder="'+t("Earliest","最早")+'" value="'+esc(s.from)+'"></label><label>'+t("Through year","结束年")+'<input id="lab-to" type="number" min="1800" max="2200" placeholder="'+t("Latest","最近")+'" value="'+esc(s.to)+'"></label></div><label class="lab-check"><input type="checkbox" id="lab-common" '+(s.common?"checked":"")+'>'+t("Common years only","仅共同有值年份")+'</label></div></details>'+
 '<button id="lab-run" class="primary">'+icon("trend",16)+' '+t("Run calculation","运行计算")+'</button><p id="lab-status" role="status"></p></div></details>'+
 '<div class="studio-preview"><div id="lab-stale" class="studio-stale" role="status" hidden></div><div id="lab-result" aria-busy="true"><div class="world-panel">'+t("Loading regional observations…","正在加载地区观测…")+'</div></div>'+
 '<div class="world-panel studio-save"><label>'+t("Indicator name","指标名称")+'<input id="lab-name" maxlength="90" value="'+esc(s.name)+'" placeholder="'+t("Name this calculation","为此计算命名")+'"></label><button id="lab-save" class="secondary" disabled>'+icon("book",15)+' '+t("Save indicator","保存指标")+'</button></div></div></div>'+
 '<details class="world-panel studio-library" id="lab-shelf"><summary>'+t("Saved indicators","已保存指标")+'</summary><div id="lab-saved"></div><div id="lab-private-saved"></div></details><div id="lab-custom" class="world-panel"></div>'+
 (ai?'<details class="world-panel"><summary>'+t("Draft an expression with AI","使用 AI 起草表达式")+'</summary>'+providerControls()+'<label>'+t("Describe the calculation","描述计算方法")+'<textarea id="lab-prompt" rows="2" maxlength="1400"></textarea></label>'+btn("lab-ai","Generate formula","生成公式")+'<p id="lab-ai-status" role="status"></p></details>':"");
}
