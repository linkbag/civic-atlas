import {loadWorldCatalog,loadRegionVariables} from "./world-catalog.js";
import {compileFormula,evaluateFormula} from "./formula-engine.js";
import {isChinese} from "./locale-runtime.js";
import {t,esc,trend,number,sourceLink} from "./world-ui.js";

export async function worldHome(){
 const world=await loadWorldCatalog(),el=document.createElement("section");el.className="world world-home";el.setAttribute("translate","no");
 const ids=["US:state:06","CN:广东"],expression="birth_rate - death_rate",inputs=["birth_rate","death_rate"];
 const regions=await Promise.all(ids.map(id=>loadRegionVariables(id,inputs)));
 const series=regions.map(fields=>evaluateFormula(compileFormula(expression,fields),Object.fromEntries(inputs.map(k=>[k,fields[k].observations]))));
 const common=series[0].rows.filter(p=>p.value!=null&&series[1].rows.some(x=>x.year===p.year&&x.value!=null)).map(p=>p.year);const last=common.at(-1);
 const lab="#lab?"+new URLSearchParams([["r",ids[0]],["r",ids[1]],["e",expression],["common","1"]]);
 const cities="#regions?"+new URLSearchParams([["r","US:place:3651000"],["r","CN:广州"],["e","population"],["common","1"]]);
 function draw(){
 const names=ids.map(id=>{const g=world.regionMap.get(id);return isChinese()?g.nameZh:g.name}),cn=world.china.summary,us=world.us.summary;
 el.innerHTML='<div class="world-kicker">CIVIC ATLAS  /  经纬观测</div><h1>'+t("Regional observatory","区域数据观察站")+'</h1><p class="world-lead">'+t("Explore U.S. and Chinese regions, compare annual measures, and build indicators from source observations.","探索美国和中国地区数据，比较年度指标，并基于原始观测构建新指标。")+'</p><div class="world-actions"><a class="primary" href="#regions">'+t("Compare regions","地区比较")+' →</a></div><div class="country-cards">'+
 [[t("United States","美国"),t("States, D.C. and Census places","州、哥伦比亚特区及普查地"),"overview",us.observations,t("annual values","条年度有值观测")],[t("China","中国"),t("Province-level regions and cities","省级行政区与城市"),"china",cn.numeric,t("source values","条有值观测")]].map(([name,details,url,n,u])=>'<a href="#'+url+'" class="country-card"><span>'+details+'</span><strong>'+name+'</strong><div>'+number(n)+' '+u+' <b>↗</b></div></a>').join("")+'</div><section class="world-panel"><div class="world-kicker">'+t("CROSS-COUNTRY COMPARISON","跨国地区比较")+'</div><h2>'+t("Natural population increase","人口自然增长率")+'</h2><p>'+t("Annual births less deaths per 1,000 residents in California and Guangdong.","加利福尼亚州和广东省每千名居民的年度出生率与死亡率之差。")+'</p>'+
 (last?trend(series.map((v,i)=>({name:names[i],rows:v.rows.filter(p=>common.includes(p.year)&&p.year>=last-14)})),t("per 1,000","每千人"))+'<div class="home-readings">'+series.map((v,i)=>{
   const row=v.rows.find(p=>p.year===last), urls=[...new Set(row.evidence.map(e=>e.sourceUrl).filter(Boolean))];
   const links=urls.map(url=>{
     const tokens=row.evidence.filter(e=>e.sourceUrl===url).map(e=>e.variable);
     const name=urls.length===1?t("Birth and death source","出生和死亡数据来源"):tokens.includes("death_rate")?t("Death source","死亡数据来源"):t("Birth source","出生数据来源");
     return sourceLink(url,name);
   });
   return '<div><small>'+esc(names[i])+' · '+last+'</small><b>'+number(row.value)+'‰</b>'+links.join(" · ")+'</div>';
 }).join("")+'</div>':'')+
 '<p class="lab-help">'+t("U.S. population estimates use a July-to-July reference period. Chinese provincial statistics generally use the calendar year. The chart aligns their reporting years.","美国人口估计的参考期为相邻两年 7 月之间。中国分省统计通常按自然年。图表按报告年份对齐。")+'</p><div class="world-actions"><a class="primary" href="'+esc(lab)+'">'+t("Explore in formula studio","在公式工作台中探索")+' →</a><a class="secondary" href="'+esc(cities)+'">'+t("Compare New York City and Guangzhou populations","比较纽约市与广州市人口")+'</a></div></section>';
 }
 draw();return {el,mount(){el.addEventListener("atlas-language",draw)}};
}
