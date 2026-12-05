export const $ = (s,root=document) => root.querySelector(s);
export const esc = v => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const icons = {
 plus:'<path d="M12 5v14M5 12h14"/>',
 overview:'<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
 map:'<path d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15"/>',compare:'<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/>',
 bars:'<path d="M4 20h16M7 16v-5m5 5V5m5 11V8"/>',database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 4 16 4 16 0V5M4 12v6c0 4 16 4 16 0v-6"/>',
 spark:'<path d="m12 3 2.1 6.1L20 11l-5.9 2.3L12 20l-2.1-6.7L4 11l5.9-1.9zM20 2v4m-2-2h4"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.7"/><path d="m16 16 5 5"/>',pin:'<path d="M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/>',
 globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4.5" ry="9"/><path d="M3 12h18"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
 people:'<circle cx="10" cy="8" r="3"/><path d="M3 19v-2a6.7 6.7 0 0 1 13.4 0v2m-.8-14a3 3 0 0 1 .5 6m2 2c2.1.7 3 2.1 3 4.5V19"/>',work:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 12c4 2 14 2 18 0m-9 0v3"/>',
 home:'<path d="m3 11 9-8 9 8M5 10v10h14V10m-10 10v-6h6v6"/>',wallet:'<path d="M20 7H5a2 2 0 0 1 0-4h12v4M3 5v14a2 2 0 0 0 2 2h15V7m0 4h-6v5h6"/>',
 trend:'<path d="m3 16 6-6 4 4 8-9m-6 0h6v6"/>',book:'<path d="M3 4h6c2 0 3 1 3 2 0-1 1-2 3-2h6v15h-6c-2 0-3 .8-3 2 0-1.2-1-2-3-2H3zM12 6v15"/>',
 heart:'<path d="M20.5 5.8c-2.4-2.7-6.5-1.5-8.5 1.1-2-2.6-6.1-3.8-8.5-1.1C.6 9.6 5.6 15.2 12 20c6.4-4.8 11.4-10.4 8.5-14.2Z"/>',bank:'<path d="m3 8 9-5 9 5H3Zm2 12h14M7 10v7m5-7v7m5-7v7"/>',
 arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',right:'<path d="m9 5 7 7-7 7"/>',down:'<path d="m6 9 6 6 6-6"/>',external:'<path d="M14 4h6v6m0-6L10 14M9 5H5v14h14v-4"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
 list:'<path d="M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',shield:'<path d="M12 2 4 5v7c0 5 5 8.5 8 10 3-1.5 8-5 8-10V5z"/><path d="m8 12 3 3 5-6"/>',layers:'<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',filter:'<path d="M4 7h16M7 12h10m-7 5h4"/>',cross:'<path d="M12 3v18M3 12h18"/>',compass:'<circle cx="12" cy="12" r="9"/><path d="m16 7-3 7-6 3 3-7z"/>',
};
export const icon = (key,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(icons[key]||icons.bars)+'</svg>';
export const categoryIcon = c=>({"Economy":"bars","Public finance":"bank","Population":"people","Health":"heart","Housing":"home","Labor":"work","Trade":"globe"}[c]||"layers");
export const data={catalog:null,release:null,geos:new Map(),metrics:new Map()};
async function get(url,opts){const r=await fetch(url,opts);if(!r.ok)throw Error("Could not read "+url+" ("+r.status+")");return r.json()}
export async function init(pointer){
 const release=pointer||await get("data/current.json",{cache:"no-store"}),base="data/releases/"+release.release+"/";
 const catalog=await get(base+"catalog.json");
 Object.assign(data,{release,base,catalog,published:catalog,privateOverlay:null});
 data.geos.clear();data.metrics.clear();
}
export async function syncResearchRelease(){
 const current=await get("data/current.json",{cache:"no-store"});
 if(current.release===data.release.release)return;
 await init(current);await loadPrivateCatalog();window.dispatchEvent(new Event("atlas-release"));
}
export async function loadPrivateCatalog(){
 if(!data.privateEnabled)return;
 const overlay=await get("/api/private/catalog",{cache:"no-store"});
 if(data.privateOverlay&&Number.isInteger(overlay.revision)&&data.privateOverlay.revision===overlay.revision)return;
 const published=data.published;
 const geographies={...published.geographies};
 for(const [id,counts] of Object.entries(overlay.coverage)){
   const g=geographies[id];
   if(g)geographies[id]={...g,metricCount:g.metricCount+counts.series,availableMetricCount:g.availableMetricCount+counts.available,
     sourceCounts:{...g.sourceCounts,private_acs:counts.available}};
 }
 const sources={...published.sources};
 if(Object.keys(overlay.metrics).length)sources.private_acs={id:"private_acs",name:"Private ACS imports",url:"https://www.census.gov/programs-surveys/acs/data/summary-file.html",
   description:"Official ACS estimates saved in this workstation.",uncertainty:"ACS 90% margins of error are in the same units as the estimate."};
 data.privateOverlay=overlay;
 data.catalog={...published,geographies,sources,metrics:{...published.metrics,...overlay.metrics}};
 data.geos.clear();data.metrics.clear();
}
function shard(key,id,path){if(!data[key].has(id)){data[key].set(id,get(data.base+path+".json").catch(e=>{data[key].delete(id);throw e}));}return data[key].get(id)}
export function geoData(id){
 if(!data.privateOverlay?.coverage[id])return shard("geos",id,"geo/"+id.replace(":","_"));
 if(!data.geos.has(id))data.geos.set(id,Promise.all([get(data.base+"geo/"+id.replace(":","_")+".json"),get("/api/private/geo/"+encodeURIComponent(id),{cache:"no-store"})])
   .then(([regular,local])=>({...regular,...local})).catch(e=>{data.geos.delete(id);throw e}));
 return data.geos.get(id);
}
export const metricData=id=>Object.hasOwn(data.privateOverlay?.metrics||{},id)?get("/api/private/metric/"+encodeURIComponent(id),{cache:"no-store"}):shard("metrics",id,"metric/"+id);
export const latest = s=>s?.points?.filter(p=>Number.isFinite(p[1])).at(-1);
export function diff(s,m){const cur=latest(s);if(!cur||m.breaks?.includes(cur[0]))return null;const prev=s.points.find(p=>p[0]===cur[0]-1);if(!Number.isFinite(prev?.[1]))return null;const pp=m.unit==="%";if(!pp && prev[1]===0)return null;const v=pp?cur[1]-prev[1]:100*(cur[1]-prev[1])/Math.abs(prev[1]);return {v,text:(v>0?"+":"")+v.toFixed(1)+(pp?" pp":"%"),period:prev[0]+"–"+cur[0]}}
export function fmt(v,m,compact=false){if(!Number.isFinite(v))return "—";const u=m?.unit||"",usd=/USD|dollar/i.test(u),percent=u==="%"||/^percent$/i.test(u);const opts={maximumFractionDigits:compact?(percent||(!Number.isInteger(v)&&Math.abs(v)<100)?1:0):6};if(compact&&Math.abs(v)>=1e5){opts.notation="compact";opts.maximumFractionDigits=1}return (usd?"$":"")+new Intl.NumberFormat("en-US",opts).format(v)+(percent?"%":"");}
export const titleGeo=g=>g?.type==="city"&&g?.state?g.name+", "+g.state:g?.name||"Unknown";
function retainedSourceNote(source){
 const record=source.continuity;
 return record?.mode==="retained"?"Last verified source retrieval: "+record.originalRetrievedAt+". Retained from release "+record.release+".":"";
}
export function sourceLink(source){
 const link='<a class="source-link" href="'+esc(source.url)+'" target="_blank" rel="noopener">'+esc(source.name)+' '+icon("external",12)+'</a>';
 const note=retainedSourceNote(source);
 return note?link+' <span class="note">'+esc(note)+'</span>':link;
}
export function options(list,selected){return list.map(([id,name])=>'<option value="'+esc(id)+'" '+(id==selected?"selected":"")+'>'+esc(name)+'</option>').join("")}
export function spark(points=[],color="currentColor",w=96,h=34,breaks=[]){const vals=points.filter(p=>Number.isFinite(p[1]));if(vals.length<2)return "";const min=Math.min(...vals.map(p=>p[1])),max=Math.max(...vals.map(p=>p[1])),first=points[0][0],last=points.at(-1)[0];const x=y=>2+(w-4)*(y-first)/(last-first||1),y=v=>h-4-(h-8)*(v-min)/(max-min||1);let d="",before=-Infinity;for(const [yr,v] of vals){d+=(yr===before+1&&!breaks.includes(yr)?"L":"M")+x(yr).toFixed(1)+" "+y(v).toFixed(1);before=yr}return '<svg class="sparkline" aria-hidden="true" viewBox="0 0 '+w+" "+h+'"><path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
export function csv(name,rows){const content="\uFEFF"+rows.map(r=>r.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\r\n");const url=URL.createObjectURL(new Blob([content],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}
export function observationNote(m,s,year,v){
 const src=data.catalog.sources[m.source],parts=[];
 if(v==null)parts.push(s.gaps?.[year]||s.missingReasons?.[year]||src.missingPeriods?.[year]||"No value in the selected source release.");
 if(m.breaks?.includes(year))parts.push("Classification changes in this year.");
 for(const [id,years] of Object.entries(s.flags||{})){if(years.includes(year)&&src.footnotes?.[id])parts.push(src.footnotes[id])}
 if(src.continuity?.mode==="retained")parts.push(retainedSourceNote(src));
 if(s.privateReceipts?.[year])parts.push("Private ACS import · "+s.privateReceipts[year].retrievedAt);
 return parts.join(" ");
}
export function observationURL(m,year,s,g){
 const src=data.catalog.sources[m.source];
 if(s?.privateReceipts?.[year])return s.privateReceipts[year].sourceUrl;
 if(m.source==="cdc_places"&&g?.type==="city")return "https://data.cdc.gov/resource/eav7-hnsx.json?locationid="+encodeURIComponent(g.id.slice(6))+"&measureid="+encodeURIComponent(m.cdcMeasure)+"&datavaluetypeid=AgeAdjPrv";
 if(src.yearUrls?.[year])return src.yearUrls[year]+(["ma_city_spending","ma_city_debt_service"].includes(m.id)?"&islAmountType=Expenditures":"");
 if(m.source==="census_bps")return src.files?.[year]?.[s?.sourceGroup]||src.files?.[year]?.all||src.url;
 if(Array.isArray(src.files)&&m.source!=="nyc_dof_sales")return src.files.find(f=>f.year===year||(f.first<=year&&f.last>=year))?.url||src.url;
 if(m.source==="acs"&&m.table)return year===2020?src.methodologyUrl:"https://data.census.gov/table/ACSDT1Y"+year+"."+m.table;
 if(m.source==="census_trade")return src.releases?.[m.id.includes("imports")?"imports":"exports"]?.[year]||m.url||src.url;
 if(m.source==="census_state_finance")return src.files?.[year]||src.url;
 if(m.source==="nyc_dof_sales")return src.files?.find(f=>f.year===year)?.url||src.url;
 return m.url||src.url;
}
export const metricRows=(m,g,s)=>{const src=data.catalog.sources[m.source];return s.points.map(([y,v],i)=>[g.id,titleGeo(g),m.id,m.name,m.unit,y,v,s.moe?.[i]??"",v==null?"unavailable":"available",observationNote(m,s,y,v),src.name,observationURL(m,y,s,g),m.private?"":data.release.release,s.ci95?.[i]?.[0]??"",s.ci95?.[i]?.[1]??"",s.privateReceipts?.[y]?"SHA-256 "+s.privateReceipts[y].sha256+" · "+s.privateReceipts[y].url:s.note||""]);}
export const csvHeader=["geography_id","geography","indicator_id","indicator","unit","year","value","moe_90","availability","observation_note","source","source_url","release","ci_95_lower","ci_95_upper","series_note"];
