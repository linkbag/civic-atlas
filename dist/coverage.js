import {$,csv,data,esc,icon,options,titleGeo} from "./data.js";
import {geoScore} from "./geography.js";
import {heading} from "./views.js";

export function coverage(initialState="all",initialSource="all"){
 const {geographies,sources}=data.catalog,regions=Object.values(geographies);
 const states=regions.filter(g=>g.type==="state").sort((a,b)=>a.name.localeCompare(b.name));
 const el=document.createElement("div");
 const fields=(label,id,items,value)=>'<label>'+label+'<select id="'+id+'">'+options(items,value)+'</select></label>';
 el.innerHTML=heading("Coverage explorer","Find out which sources have published values for each geography.",'<button class="secondary" id="coverageCsv">'+icon("download",16)+' Export coverage</button>')+
 '<div class="panel detail"><div class="compare-config">'+fields("State jurisdiction","coverageState",[["all","All jurisdictions"],...states.map(g=>[g.abbr,g.name])],initialState)+fields("Annual data source","coverageSource",[["all","All annual sources"],...Object.values(sources).map(s=>[s.id,s.name])],initialSource)+fields("Availability","coverageStatus",[["all","All geographies"],["available","With values"],["missing","Without values"]],"all")+'</div><label class="input-search">'+icon("search",16)+'<input id="coverageQuery" aria-label="Find geography in coverage" placeholder="Find a city, state or FIPS code"></label></div><p class="definition">An annual indicator counts once when it has at least one published numeric value for the geography. Open a profile for individual years, reporting gaps and survey uncertainty. The monitor column counts monthly and quarterly series separately.</p><p class="result-count" id="coverageCount" aria-live="polite"></p><div class="panel table-wrap" id="coverageTable"></div>';
 let shown=[];
 function draw(){
  const state=$("#coverageState").value,source=$("#coverageSource").value,status=$("#coverageStatus").value,q=$("#coverageQuery").value;
  shown=regions.filter(g=>(state==="all"||(g.type==="state"?g.abbr:g.state)===state)&&geoScore(g,q,geographies)>0)
    .map(g=>({g,n:source==="all"?g.availableMetricCount:g.sourceCounts?.[source]||0}))
    .filter(({n})=>status==="all"||(status==="available"?n>0:n===0))
    .sort((a,b)=>titleGeo(a.g).localeCompare(titleGeo(b.g)));
  $("#coverageCount").textContent=shown.filter(r=>r.n>0).length+" with annual values · "+shown.length+" geographies in selection";
  const rows=shown.map(({g,n})=>'<tr><td><a href="#profile/'+encodeURIComponent(g.id)+'">'+esc(titleGeo(g))+'</a></td><td>'+({nation:"National",state:"State jurisdiction",city:"Census place"})[g.type]+'</td><td>'+(n||"No published values")+'</td><td>'+(g.monitorMetrics?.length||"—")+'</td></tr>');
  $("#coverageTable").innerHTML=rows.length?'<table><thead><tr><th>Geography</th><th>Geographic level</th><th>Annual indicators</th><th>Monitor series</th></tr></thead><tbody>'+rows.join("")+'</tbody></table>':'<p class="empty">No geographies match these filters.</p>';
 }
 return {el,mount(){
  draw();for(const control of ["coverageState","coverageSource","coverageStatus"])$("#"+control).onchange=draw;
  $("#coverageQuery").oninput=draw;
  $("#coverageCsv").onclick=()=>csv("civic-atlas-coverage.csv",[["geography_id","geography","level","annual_source_filter","annual_indicators_with_values","monitor_series","release"],...shown.map(({g,n})=>[g.id,titleGeo(g),g.type,$("#coverageSource").value,n,g.monitorMetrics?.length||0,data.release.release])]);
 }};
}

