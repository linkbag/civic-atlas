import { $,esc,icon,data,fmt,options,metricData,geoData,latest,spark } from "./data.js";
let polygons, loadShape;
const palette=["#dcebdd","#bedcc3","#97c9ab","#68ae91","#3a937a","#1d755f","#104f43"];
const st={geo:"state:06",metric:"household_income",year:null,mode:"map"};
const DC="state:11";
function shapes(){
 if(loadShape)return loadShape;
 loadShape=fetch("assets/states.json").then(r=>r.json()).then(t=>{
   const {scale,translate}=t.transform;
   const arcs=t.arcs.map(a=>{let x=0,y=0;return a.map(p=>{x+=p[0];y+=p[1];return [(x*scale[0]+translate[0]),(y*scale[1]+translate[1])]})});
   polygons={};
   for(const g of t.objects.states.geometries){
     const rings=g.type==="Polygon"?g.arcs.flatMap(a=>[a]):g.arcs.flatMap(a=>a);
     let d="",minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
     for(const ring of rings){let start=true;for(const aid of ring){let arr=aid>=0?arcs[aid]:arcs[~aid].slice().reverse();for(const [x,y] of arr){d+=(start?"M":"L")+x.toFixed(1)+","+y.toFixed(1); start=false;minX=Math.min(x,minX);minY=Math.min(y,minY);maxX=Math.max(x,maxX);maxY=Math.max(y,maxY)}}d+="Z"}
     polygons["state:"+String(g.id).padStart(2,"0")]={d,box:[minX,minY,maxX-minX,maxY-minY]};
   }
   return polygons
 }).catch(err=>{loadShape=null;throw err});return loadShape;
}
export async function initMap(){await shapes()}
export const stateShape=gid=>polygons[gid];
const sourceFor=m=>data.catalog.sources[m.source];
const categories=["household_income","population","unemployment_rate","gdp","real_gdp_growth","house_price_index","median_home_value","poverty_rate","uninsured_rate","birth_rate","state_debt_own_revenue_pct"];
let generation=0;
export async function drawExplorer(){
 const id=++generation,root=$("#explorer");if(!root)return;
 const {metrics,geographies:geos}=data.catalog;const m=metrics[st.metric],source=sourceFor(m);
 const [values,profile]=await Promise.all([metricData(st.metric),geoData(st.geo),shapes()]);
 if(!root.isConnected||id!==generation)return;
 const states=Object.values(geos).filter(g=>g.type==="state");
 const years=[...new Set(states.flatMap(g=>(values[g.id]||[]).filter(p=>Number.isFinite(p[1])).map(p=>p[0])))].sort((a,b)=>b-a);
 if(!years.includes(st.year))st.year=years[0];
 const getVal=gid=>(values[gid]||[]).find(p=>p[0]===st.year)?.[1]??null;
 const rows=states.map(g=>({g,v:getVal(g.id)})).filter(r=>Number.isFinite(r.v)).sort((a,b)=>b.v-a.v);
 const sorted=rows.map(r=>r.v).reverse(),cuts=palette.slice(1).map((_,i)=>sorted[Math.floor(sorted.length*(i+1)/palette.length)]);
 const color=v=>v===null?"#dde1de":palette[cuts.filter(c=>v>=c).length];
 const choices=[...new Set([...categories,...Object.keys(metrics).filter(k=>(metrics[k].scopeCounts?(metrics[k].scopeCounts.state||0):metrics[k].geoCount>=50)>0)])].filter(k=>metrics[k]&&(metrics[k].scopeCounts?(metrics[k].scopeCounts.state||0):metrics[k].geoCount>=50)>0);
 const selected=geos[st.geo],shape=polygons[st.geo],rank=getVal(st.geo)===null?0:1+rows.filter(r=>r.v>getVal(st.geo)).length;
 const sortedStates=states.toSorted((a,b)=>a.name.localeCompare(b.name));
 const ranks=rows.map((r,i)=>'<button class="rankrow '+(r.g.id===st.geo?"chosen":"")+'" data-state="'+r.g.id+'"><span>'+String(1+rows.filter(other=>other.v>r.v).length).padStart(2,"0")+'</span><b>'+esc(r.g.name)+'</b><strong>'+fmt(r.v,m)+'</strong></button>').join("");
 let paths=states.map(g=>{const p=polygons[g.id];if(!p)return "";return '<path data-state="'+g.id+'" class="state '+(g.id===st.geo?"selected":"")+'" fill="'+color(getVal(g.id))+'" d="'+p.d+'"><title>'+esc(g.name)+" · "+fmt(getVal(g.id),m)+'</title></path>'}).join("");
 if(polygons[DC]){const [x,y,w,h]=polygons[DC].box;paths+='<circle data-state="'+DC+'" cx="'+(x+w/2)+'" cy="'+(y+h/2)+'" r="4" fill="'+color(getVal(DC))+'" stroke="white"><title>District of Columbia</title></circle>'}
 const history=(profile[m.id]?.points||[]).filter(p=>p[0]<=st.year).slice(-10),historyValues=history.filter(p=>Number.isFinite(p[1]));
 const miniHistory=historyValues.length>1?'<div class="spot-history"><div><span>Historical trend</span><small>'+historyValues[0][0]+'–'+historyValues.at(-1)[0]+'</small></div>'+spark(history,'currentColor',260,34,m.breaks)+'</div>':'';
 const svg='<svg class="us-map" viewBox="-12 -5 1002 630" role="img" aria-label="Map of '+esc(m.name)+' for '+st.year+'">'+paths+'</svg>';
 const spotValue=(mid,label)=>{const point=profile[mid]?.points?.find(p=>p[0]===st.year);return '<div><span>'+label+'</span><b>'+fmt(point?.[1],metrics[mid],true)+'</b></div>'};
 root.innerHTML='<article class="panel map-panel"><div class="panel-heading"><div><div class="eyebrow"><i class="green-mark"></i> GEOGRAPHIC EXPLORER</div><h2>Across the states</h2></div><div class="segmented"><button id="mapMode" aria-label="Map view" title="Map view" aria-pressed="'+(st.mode==="map")+'">'+icon("map",16)+'</button><button id="rankMode" aria-label="Ranked list" title="Ranked list" aria-pressed="'+(st.mode==="list")+'">'+icon("list",16)+'</button></div></div><div class="map-controls"><label class="select-wrap">'+icon("layers",15)+'<select id="mapMetric" aria-label="Map indicator">'+options(choices.map(k=>[k,metrics[k].name]),st.metric)+'</select></label><label class="select-wrap year-select"><select id="mapYear" aria-label="Map year">'+options(years.map(y=>[y,y]),st.year)+'</select></label></div>'+
 (st.mode==="map"?'<div class="map-surface"><div class="map-north" aria-hidden="true"><span>Ｎ</span>▲</div>'+svg+'<span class="map-tag">U.S. states &amp; DC</span><div id="maptip"></div></div><div class="map-legend"><span>'+fmt(sorted[0],m,true)+'</span><div class="colors" title="Seven equal-frequency groups for this year">'+palette.map((p,i)=>'<i style="background:'+p+'" title="'+esc(i===0?"Lower group":"From "+fmt(cuts[i-1],m))+'"></i>').join("")+'</div><span>'+fmt(sorted.at(-1),m,true)+'</span><span class="quantile">Quantiles · ' + esc(m.unit) + '</span></div>':'<div class="ranklist">'+ranks+'</div>')+
 '<footer class="map-footer"><span>'+icon("database",13)+' '+esc(source.name)+'</span><span>'+rows.length+' reporting</span></footer></article>'+
 '<article class="panel spotlight"><div class="spot-hero"><div class="spot-pattern"></div><span class="eyebrow">'+icon("pin",14)+' STATE SPOTLIGHT</span><div class="spot-title"><h2>'+esc(selected.name)+'</h2><span>United States · '+esc(selected.abbr||st.geo.slice(-2))+'</span></div>'+(shape?'<svg class="state-shape" viewBox="'+shape.box.join(" ")+'" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><path d="'+shape.d+'"/></svg>':'')+'</div><div class="spot-body"><div class="spot-select"><select aria-label="Spotlight state" id="spotSelect">'+options(sortedStates.map(g=>[g.id,g.name]),st.geo)+'</select><span>'+st.year+'</span></div><div class="spot-primary"><span>'+esc(m.name)+'</span><strong>'+fmt(getVal(st.geo),m,true)+'</strong><small>'+ (rank?'Rank '+rank+' of '+rows.length+' reporting jurisdictions':"No observation this year")+'</small></div>'+miniHistory+'<div class="spot-facts">'+spotValue("population","Population")+spotValue(st.metric==="household_income"?"unemployment_rate":"household_income",st.metric==="household_income"?"Unemployment":"Household income")+'</div><a class="profile-link" href="#profile/'+encodeURIComponent(st.geo)+'">Open state profile '+icon("arrow",16)+'</a></div></article>';
 $("#mapMetric").onchange=e=>{st.metric=e.target.value;st.year=null;drawExplorer()};$("#mapYear").onchange=e=>{st.year=+e.target.value;drawExplorer()};$("#spotSelect").onchange=e=>{st.geo=e.target.value;drawExplorer()};$("#mapMode").onclick=()=>{st.mode="map";drawExplorer()};$("#rankMode").onclick=()=>{st.mode="list";drawExplorer()};
 root.querySelectorAll("[data-state]").forEach(el=>{const gid=el.dataset.state;el.onclick=()=>{st.geo=gid;drawExplorer()};if(st.mode==="map"){el.onpointermove=e=>{const t=$("#maptip");const b=el.closest(".map-surface").getBoundingClientRect();t.textContent=geos[gid].name+" · "+fmt(getVal(gid),m);t.style.left=Math.min(b.width-135,Math.max(5,e.clientX-b.left+8))+"px";t.style.top=Math.max(3,e.clientY-b.top-30)+"px";t.hidden=false};el.onpointerleave=()=>{$("#maptip").hidden=true}}});
}

