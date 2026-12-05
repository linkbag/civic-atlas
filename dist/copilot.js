import {aliases} from "./geography.js";
import {catalogPhrases,geoSearchTerms,zhGeoName} from "./locale-catalog.js";
import {createResearchNormalizer} from "./locale-research.js";
import {t,isChinese} from "./locale-runtime.js";
import {$, data, esc, fmt, geoData, icon, latest, metricData, observationNote, observationURL, titleGeo} from "./data.js";

function assetURL(name){
  const url=new URL(name,import.meta.url);
  url.search=new URL(import.meta.url).search;
  return url;
}
const style=document.createElement("link");
style.rel="stylesheet";
style.href=assetURL("./copilot.css");
document.head.append(style);

const topics=[
  [/permit|housing construction|new housing/i, ["new_housing_units_authorized","five_plus_unit_share","residential_permit_valuation"]],
  [/diabetes/i,["places_diabetes"]],[/obesity/i,["places_obesity"]],[/mental health/i,["places_mhlth"]],
  [/debt service|debt repayment/i, ["ca_city_debt_service","ma_city_debt_service","ny_city_debt_service","nyc_ibo_service","state_interest"]],
  [/municipal revenue|city revenue|general fund revenue/i, ["ca_city_revenue","ma_city_revenue","ny_city_revenue","nyc_ibo_revenue","state_general_revenue"]],
  [/debt|fiscal|repay|budget|solvency|public finance/i, ["ca_city_service_pct","ma_city_service_pct","ny_city_debt_local_pct","state_debt_own_revenue_pct","state_interest_own_revenue_pct","state_federal_revenue_pct","state_debt","nyc_ibo_service_tax_pct","nyc_ibo_debt","nyc_ibo_revenue","nyc_ibo_service","ma_city_revenue","ma_city_debt_service"]],
  [/(?:hous(?:e|ing)|home|property|real estate) sales|homes? sold|sale prices?|transactions?/i, ["nyc_house_sales","nyc_price_01","nyc_price_02","nyc_price_03"]],
  [/housing|afford|rent|home prices?|house prices?|real estate/i, ["median_rent_income_share","median_rent","house_price_growth","median_home_value","mortgaged_owner_income_share","household_income"]],
  [/unemploy|jobless|labor market|job market|employment/i, ["unemployment_rate","labor_force_participation","acs_unemployment_rate"]],
  [/birth|death|mortality|fertility/i, ["birth_rate","death_rate","nvss_infant_mortality","nvss_death_adjusted"]],
  [/healthy?|insur/i, ["uninsured_rate","nvss_death_adjusted","nvss_infant_mortality"]],
  [/export|import|merchandise|\btrade\b/i, ["goods_exports","goods_imports","goods_reexports"]],
  [/gdp|economic growth|economic output|production/i, ["real_gdp","real_gdp_growth"]],
  [/poverty|poor|hardship/i, ["poverty_rate","deep_poverty_rate","snap_rate"]],
  [/income|earnings/i, ["household_income","per_capita_income","poverty_rate"]],
  [/population|demograph|migration/i, ["population","net_migration","natural_population_change"]],
];
const stop=new Set("what how is for the that of at are rates rate share from about in as i me show with a over run tells data this indicators indicator yearly has have changed changes trend trends a an or was which and city state years year to compare".split(" "));
const clean=s=>s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const tokens=s=>clean(s).split(" ").filter(t=>t&&!stop.has(t));
const isGap=q=>/\bgaps?\b|missing|unavailable|suppressed|coverage gaps/i.test(q);
const isOverview=q=>/overview|key indicators|summary|summarize|profile|snapshot/i.test(q);
const urlFor=(m,g)=>"#indicator/"+encodeURIComponent(m.id)+"/"+encodeURIComponent(g.id);
const choice=(id)=>data.catalog.metrics[id];
const gBy=id=>data.catalog.geographies[id];
let previous=null, turns=[],scopeKey="",version=0,modelTask=null;
const pendingModel=()=>({kind:"unprobed",label:"Model use is optional. Browser models may download hundreds of MB on first use."});
let model=pendingModel(), normalizer,normalizedCatalog;
function researchQuestion(q){
  if(!/\p{Script=Han}/u.test(q))return q;
  if(normalizedCatalog!==data.catalog){
    normalizer=createResearchNormalizer(data.catalog,new Map(catalogPhrases(data.catalog)),geoSearchTerms);
    normalizedCatalog=data.catalog;
  }
  return normalizer(q);
}
const chromeOptions={expectedInputs:[{type:"text",languages:["en"]}],expectedOutputs:[{type:"text",languages:["en"]}]};

function routeContext(){
  let args;try{args=location.hash.slice(1).split("/").map(decodeURIComponent)}catch{args=[]}const [page,a,b,c]=args;
  if(page==="compare")return {ids:[b||"state:06",c||"state:48"],metrics:[a||"household_income"]};
  if(page==="profile")return {ids:[gBy(a)?a:"US"],metrics:[$("#profileMetric")?.value].filter(Boolean)};
  if(page==="indicator")return {ids:[gBy(b)?b:$("#geoSelect")?.value||"US"],metrics:[a].filter(choice)};
  return {ids:["US"],metrics:[]};
}
function namedRegions(q,context){
  const txt=" "+clean(q)+" ",hits=[];
  const add=(term,id,extra=0)=>{
    const i=txt.indexOf(" "+term+" ");
    if(i>=0&&gBy(id))hits.push({id,start:i,end:i+term.length+1,weight:term.length+extra});
  };
  for(const g of Object.values(data.catalog.geographies)){
    const name=clean(g.name);
    add(name,g.id);
    if(g.type==="city"){
      add(name+" "+clean(g.state||""),g.id,2);
      const state=gBy("state:"+g.id.slice(6,8));
      if(state)add(name+" "+clean(state.name),g.id,2);
      add(name+" city",g.id,2);
    }
    if(g.type==="state"){
      add(name+" state",g.id,2);
      if(g.abbr && new RegExp("\\b"+g.abbr+"\\b").test(q))add(g.abbr.toLowerCase(),g.id);
    }
  }
  for(const [term,id] of [["nyc","place:3651000"],["new york city","place:3651000"],["washington dc","state:11"],["u s","US"],["usa","US"],["national","US"],["nationwide","US"]])add(term,id,5);
  for(const [id,terms] of Object.entries(aliases))for(const term of terms){
    if(term==="la"&&!/\bLA\b/.test(q))continue;
    add(term,id,4);
  }
  const used=[];
  for(const h of hits.sort((a,b)=>b.weight-a.weight)){
    if(!used.some(i=>h.start<i.end&&i.start<h.end))used.push(h);
  }
  for(const h of used){
    const ties=hits.filter(t=>t.start===h.start&&t.end===h.end&&t.weight===h.weight);
    const alternatives=[...new Set(ties.map(t=>t.id))];
    if(alternatives.length>1)return {ambiguous:alternatives};
  }
  const ids=[...new Set(used.sort((a,b)=>a.start-b.start).map(i=>i.id))];
  if(ids.length===1&&/\b(compare|versus|vs|against)\b/i.test(q)){
    const anchor=context.ids.find(id=>id!==ids[0]);
    if(anchor)ids.unshift(anchor);
  }
  return ids.length?ids.slice(0,3):context.ids.slice(0,3);
}
function ranked(q,records,prior){
  const terms=tokens(q),text=clean(q),groups=topics.filter(([regex])=>regex.test(q)).flatMap(([,keys])=>keys);
  const scores=Object.values(data.catalog.metrics).map(m=>{
    const name=clean(m.name),id=clean(m.id),words=new Set(tokens(name+" "+id));
    const direct=(" "+text+" ").includes(" "+name+" ")||(" "+text+" ").includes(" "+id+" ");
    let score=direct?100+words.size:0;
    score+=terms.filter(t=>words.has(t)).length*3;
    const pos=groups.indexOf(m.id);
    if(pos>=0)score+=15-Math.min(pos,12);
    return {id:m.id,score};
  }).filter(m=>m.score>0).sort((a,b)=>b.score-a.score);
  if(scores.length)return scores.map(r=>r.id);
  if(isOverview(q))return ["population","unemployment_rate","household_income","median_rent_income_share"];
  if(isGap(q)||/\b(it|those|that|them|same|again|trend|compare|previous|earlier|latest|details|coverage|source|method|year|then|instead)\b|^what about|^(in )?\d{4}/i.test(q)||!terms.length)return prior.length?prior:["population"];
  return [];
}

function fullValue(v,m){
  const base=fmt(v,m);
  return m.unit==="USD"||m.unit==="%"||/dollar/i.test(m.unit)?base:base+" "+m.unit;
}
function marked(s,y){
  if(!s)return null;
  const i=s.points.findIndex(p=>p[0]===y&&Number.isFinite(p[1]));
  return i<0?null:{value:s.points[i][1],moe:s.moe?.[i],ci:s.ci95?.[i]};
}
function gapReason(s,m,y){
  if(!s)return "This indicator has no series for this geography.";
  if(!s.points.some(p=>p[0]===y))return "This year falls outside the loaded observations.";
  return observationNote(m,s,y,null);
}
function evidenceLine(m,g,s,year){
  const p=marked(s,year),src=data.catalog.sources[m.source];
  const sourceUrl=observationURL(m,year,s,g),note=p?observationNote(m,s,year,p.value):"";
  return '<div class="cp-record"><div><b>'+esc(m.name)+'</b><span>'+esc(titleGeo(g))+' · '+year+'</span></div><strong>'+esc(p?fullValue(p.value,m):"Unavailable")+'</strong>'+
    '<p>'+esc(p?m.description:gapReason(s,m,year))+'</p>'+(note?'<small>'+esc(note)+'</small>':'')+
    (p&&Number.isFinite(p.moe)?'<small>90% margin of error ±'+esc(m.unit==="%"?p.moe+" percentage points":fullValue(p.moe,m))+'</small>':'')+
    (p?.ci?.every(Number.isFinite)?'<small>95% model confidence interval '+p.ci.map(v=>fmt(v,m)).join(' – ')+'</small>':'')+
    '<div class="cp-links"><a href="'+urlFor(m,g)+'">Series &amp; values</a><a href="'+esc(sourceUrl)+'" target="_blank" rel="noopener">'+esc(src.name)+' ↗</a></div></div>';
}
function priorChange(s,m,year){
  const a=marked(s,year-1),b=marked(s,year);
  if(!a||!b||m.breaks?.includes(year)||s.breaks?.includes(year))return "";
  const delta=b.value-a.value;
  const step=m.unit==="%"?new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(Math.abs(delta))+" percentage points":fullValue(Math.abs(delta),m);
  return delta===0?"The published value was unchanged from "+(year-1)+".":
    "The published value was "+step+" "+(delta>0?"higher":"lower")+" than in "+(year-1)+".";
}
function commonYear(series,max=Infinity){
  if(!series.length||series.some(s=>!s))return null;
  return series[0].points.map(p=>p[0]).filter(y=>y<=max&&series.every(s=>marked(s,y))).at(-1)??null;
}
function trendText(s,m){
  if(m.crossSectionOnly)return "This CDC edition provides a single modeled estimate. A time trend cannot be inferred.";
  const actual=s.points.filter(p=>Number.isFinite(p[1]));
  if(actual.length<2)return "";
  const [a,b]=[actual[0],actual.at(-1)];
  const missing=b[0]-a[0]+1-actual.length;
  return "The series runs from "+fullValue(a[1],m)+" in "+a[0]+" to "+fullValue(b[1],m)+" in "+b[0]+"."+
    (missing?" "+missing+" intervening "+(missing===1?"year has":"years have")+" no observation.":"")+
    ((m.breaks||[]).some(y=>y>a[0]&&y<=b[0])?" The interval includes a classification change.":"");
}
async function ranking(m,q,periods){
  const type=/\bcit(?:y|ies)\b|\bplaces?\b/i.test(q)?"city":"state";
  const up=/\blowest|smallest|bottom|least\b/i.test(q),all=await metricData(m.id);
  const eligible=Object.values(data.catalog.geographies).filter(g=>g.type===type);
  const records=eligible.map(g=>[g,all[g.id]||[]]);
  const years=records.flatMap(([,s])=>s.filter(p=>Number.isFinite(p[1])).map(p=>p[0]));
  const y=periods.at(-1)||(years.length?Math.max(...years):null);
  const ranked=records.map(([g,s])=>[g,s.find(p=>p[0]===y)?.[1]]).filter(([,v])=>Number.isFinite(v));
  ranked.sort((a,b)=>(up?a[1]-b[1]:b[1]-a[1])||titleGeo(a[0]).localeCompare(titleGeo(b[0])));
  const heading=type==="city"?"Census places":"state jurisdictions";
  if(!ranked.length)return '<p>No published '+esc(m.name)+' values for '+heading+(y?' in '+y:'')+'.</p>';
  return '<div class="cp-record"><b>'+esc(m.name)+' · '+y+'</b><p>'+esc((up?"Lowest":"Highest")+" point estimates among "+ranked.length+" of "+eligible.length+" "+heading+" in this release.")+'</p>'+
    '<ol class="cp-rank">'+ranked.slice(0,5).map(([g,v])=>'<li><a href="'+urlFor(m,g)+'">'+esc(titleGeo(g))+'</a> · '+esc(fullValue(v,m))+'</li>').join("")+'</ol>'+
    '<div class="cp-links"><a href="'+esc(m.url||data.catalog.sources[m.source].url)+'" target="_blank" rel="noopener">Official source ↗</a></div></div>';
}
export async function answer(question,context){
  const q=researchQuestion(question);
  const ids=namedRegions(q,context);
  if(ids.ambiguous)return {q:question,geos:[],records:[],ms:[],candidates:[],periods:[],scope:context,html:'<p class="cp-intro">Which geography did you mean?</p><p>Include a state name or postal abbreviation in your question.</p>'+ids.ambiguous.map(id=>'<p><a href="#profile/'+encodeURIComponent(id)+'">'+esc(titleGeo(gBy(id)))+'</a></p>').join("")};
  const geos=ids.map(gBy).filter(Boolean);
  const records=await Promise.all(geos.map(g=>geoData(g.id)));
  const ordered=ranked(q,records,context.metrics);
  const present=ordered.filter(k=>records.some(s=>s[k]));
  const exact=ordered.filter(k=>choice(k)&&[choice(k).name,k].some(n=>(" "+clean(q)+" ").includes(" "+clean(n)+" ")));
  const requested=exact.length?exact:present.length?present:ordered;
  const ms=[...new Set(requested.filter(choice))].slice(0,geos.length>1?2:3);
  const periods=[...new Set((q.match(/\b(?:19|20)\d{2}\b/g)||[]).map(Number))].sort((a,b)=>a-b);
  const label=geos.map(titleGeo).join(" · ");
  let body="",intro="";
  if(!ms.length){
    intro="I couldn’t identify a matching indicator in this release. Try an indicator name such as household income, debt, unemployment or housing.";
  }else if(/\b(rank|highest|lowest|bottom|top|largest|smallest)\b/i.test(q)&&/\bstates?\b|\bcit(?:y|ies)\b|\bplaces?\b/i.test(q)){
    intro="Geographic ranking";
    body=await ranking(choice(ms[0]),q,periods);
    if(choice(ms[0]).crossSectionOnly)body+='<p class="cp-note">These modeled point estimates have confidence intervals. Their ordering can reflect estimation uncertainty.</p>';
    if(choice(ms[0]).source==="acs")body+='<p class="cp-note">ACS rankings order point estimates. Sampling uncertainty can affect their ordering.</p>';
  }else if(isGap(q)){
    intro="Availability in the current release";
    for(const m of ms.map(choice)){
      for(const [i,g] of geos.entries()){
        const s=records[i][m.id],pts=s?.points||[];
        const gaps=periods.length?periods.filter(y=>!marked(s,y)):pts.filter(p=>p[1]==null).map(p=>p[0]);
        const valid=pts.filter(p=>p[1]!=null);
        const summary=s&&valid.length?"Published observations span "+valid[0][0]+"–"+valid.at(-1)[0]+".":"No published series at this geography.";
        body+='<div class="cp-record"><b>'+esc(m.name+" · "+titleGeo(g))+'</b><p>'+esc(summary)+'</p>'+
          gaps.slice(0,12).map(y=>'<p>'+y+' · '+esc(gapReason(s,m,y))+'</p>').join("")+
          (s&&!gaps.length?'<p>No gaps within the '+(periods.length?'requested years.':'listed periods.')+'</p>':'')+
          '<div class="cp-links"><a href="'+urlFor(m,g)+'">Check the series</a><a href="'+esc(data.catalog.sources[m.source].url)+'" target="_blank" rel="noopener">Official source ↗</a></div></div>';
      }
    }
  }else{
    intro=geos.length>1?"Comparison by indicator and common observation year":"Source evidence for "+label;
    for(const m of ms.map(choice)){
      const sets=records.map(s=>s[m.id]);
      const common=commonYear(sets);
      if(geos.length>1&&!periods.length&&common===null){
        body+='<div class="cp-record"><b>'+esc(m.name)+'</b><p>No year has observations for all selected geographies.</p><a href="#indicator/'+esc(m.id)+'">Inspect coverage</a></div>';
        continue;
      }
      const years=periods.length?periods:[common||latest(sets[0])?.[0]||m.lastYear];
      for(const year of years){
        for(const [i,g] of geos.entries()){
          body+=evidenceLine(m,g,sets[i],year);
          if(geos.length===1&&!periods.length&&marked(sets[i],year)){
            const change=priorChange(sets[i],m,year);
            if(change)body+='<p class="cp-note">'+esc(change)+'</p>';
            if(/trend|change|histor|over time/i.test(q))body+='<p class="cp-note">'+esc(trendText(sets[i],m))+'</p>';
          }
        }
        if(geos.length===2&&sets.every(s=>marked(s,year))){
          const gap=marked(sets[0],year).value-marked(sets[1],year).value;
          const size=m.unit==="%"?Math.abs(gap).toFixed(2)+" percentage points":fullValue(Math.abs(gap),m);
          body+='<p class="cp-note">'+esc(gap===0?"The recorded values are equal.":titleGeo(geos[0])+" was "+size+" "+(gap>0?"higher":"lower")+" than "+titleGeo(geos[1])+" in "+year+".")+'</p>';
        }
      }
    }
    if(ms.some(id=>choice(id).source==="acs"))body+='<p class="cp-note">ACS comparisons describe point estimates. Sampling uncertainty can affect their ordering.</p>';
    if(ms.some(id=>id.includes("debt")||id.includes("interest_own")))body+='<p class="cp-note">Debt is a stock. Revenue and debt service are annual flows. Assess repayment capacity with maturity schedules, reserves and other commitments as well.</p>';
  }
  const candidates=[...new Set([...present,...context.metrics,...Object.keys(records[0]||{})])].filter(id=>records[0]?.[id]&&latest(records[0][id])&&choice(id)).slice(0,20);
  return {q:question,geos,records,ms,candidates,periods,scope:{ids,metrics:ms},html:'<p class="cp-intro">'+esc(intro)+'</p>'+body};
}

export async function detectModel(){
  if(["127.0.0.1","localhost","[::1]"].includes(location.hostname)){
    try{
      const r=await fetch("/api/copilot/status",{cache:"no-store",signal:AbortSignal.timeout(2500)});
      if(!r.ok||!r.headers.get("Content-Type")?.includes("json"))throw Error("status unavailable");
      const s=await r.json();
      if(s.disabled===true)return {kind:"none",label:"AI disabled on this workstation"};
      if(s.provider&&s.provider!=="ollama")return {kind:"none",label:"Use the private AI workspace for model-assisted research."};
      if(typeof s.available!=="boolean")throw Error("invalid status");
      if(s.available)return {kind:"ollama",label:"Local Ollama · "+s.model};
    }catch{return {kind:"none",label:"The local model is unavailable."}}
  }
  if(globalThis.LanguageModel?.availability){
    try{
      const status=await LanguageModel.availability(chromeOptions);
      if(status!=="unavailable")return {kind:"chrome",label:status==="available"?"Chrome on-device model":"Chrome model · download on first use"};
    }catch{}
  }
  if(globalThis.isSecureContext&&navigator.gpu){
    try{
      if(await navigator.gpu.requestAdapter())return {kind:"webgpu",label:"WebGPU · first use downloads model weights (hundreds of MB)"};
    }catch{}
  }
  return {kind:"none",label:"On-device AI is unavailable in this browser. Evidence search is ready."};
}
function verifyPicks(raw,ids){
  if(!Array.isArray(raw)||raw.length<1||raw.length>3||raw.some(i=>typeof i!=="string"||!ids.includes(i)))throw Error("The model returned no verified selection.");
  return [...new Set(raw)];
}
function modelPrompt(a){
  return "Choose up to three complementary indicators for this research question. Return exactly one JSON object with an indicators array of IDs from the list. Question: "+JSON.stringify(researchQuestion(a.q))+"\nCandidates: "+
    JSON.stringify(a.candidates.map(id=>({id,name:(a.fields?.get(id)||choice(id)).name,definition:(a.fields?.get(id)||choice(id)).description?.slice(0,145)})));
}
async function runModel(a,status,signal,provider=model){
  signal.throwIfAborted();
  const ids=a.candidates;
  let raw;
  if(provider.kind==="ollama"){
    const r=await fetch("/api/copilot/select",{method:"POST",headers:{"Content-Type":"application/json"},signal,body:JSON.stringify({question:researchQuestion(a.q),ids,release:data.release.release,...(a.fields?{fields:ids.map(id=>({id,name:a.fields.get(id).name,description:a.fields.get(id).description?.slice(0,145)||""}))}:{})})});
    const b=await r.json();
    if(!r.ok)throw Error(b.error||"The local model is unavailable.");
    raw=b.indicators;
  }else if(provider.kind==="chrome"){
    const session=await LanguageModel.create({...chromeOptions,signal,monitor(m){m.addEventListener("downloadprogress",e=>status("Downloading model · "+Math.round(e.loaded*100)+"%"));}});
    try{
      const schema={type:"object",properties:{indicators:{type:"array",items:{type:"string",enum:ids},minItems:1,maxItems:3}},required:["indicators"]};
      const out=await session.prompt(modelPrompt(a),{responseConstraint:schema,signal});
      raw=JSON.parse(out).indicators;
    }finally{session.destroy();}
  }else if(provider.kind==="webgpu"){
    raw=await new Promise((resolve,reject)=>{
      const w=new Worker(assetURL("./model-worker.js"),{type:"module"});
      const abort=()=>{w.terminate();reject(new Error("Model request canceled."));};
      signal.addEventListener("abort",abort,{once:true});
      const finish=(fn,v)=>{signal.removeEventListener("abort",abort);w.terminate();fn(v);};
      w.onmessage=({data:m})=>{if(m.status)status(m.status);else if(m.error)finish(reject,new Error(m.error));else finish(resolve,m.indicators);};
      w.onerror=()=>finish(reject,new Error("WebGPU model could not initialize on this device."));
      w.postMessage({prompt:modelPrompt(a),ids});
    });
  }else throw Error("On-device AI is unavailable.");
  return verifyPicks(raw,ids);
}

function drawTurn(a,index){
  return '<section class="cp-turn"><p class="cp-user">'+esc(a.q)+'</p><div class="cp-result"><span class="cp-tag">Evidence search</span>'+a.html+
    (a.candidates.length&&!data.privateEnabled?'<div class="cp-ai" data-index="'+index+'"><button class="cp-model" type="button">Create AI evidence brief</button><small class="cp-model-state"></small><div class="cp-ai-output" role="status">'+(a.ai||"")+'</div></div>':'')+'</div></section>';
}
function updateModelLabels(dialog){
  for(const button of dialog.querySelectorAll(".cp-model")){
    button.disabled=model.kind==="none"||Boolean(modelTask);
    button.nextElementSibling.textContent=model.label;
  }
}
async function addBrief(block,a,dialog){
  if(modelTask||!a)return;
  const out=$(".cp-ai-output",block);
  const ctrl=new AbortController();modelTask=ctrl;updateModelLabels(dialog);
  const status=msg=>{if(!ctrl.signal.aborted)out.textContent=msg;};
  status("Selecting evidence on this device…");
  try{
    if(model.kind==="unprobed"||["127.0.0.1","localhost"].includes(location.hostname))model=await detectModel();
    if(ctrl.signal.aborted)return;
    if(model.kind==="none"){out.textContent=model.label;return;}
    const ids=await runModel(a,status,ctrl.signal);
    if(ctrl.signal.aborted)return;
    let html='<div class="cp-ai-title">'+icon("spark",15)+' AI-selected evidence · '+esc(model.label.split(" · ")[0])+'</div>';
    for(const id of ids){
      const m=choice(id),sets=a.records.map(s=>s[id]);
      const y=a.periods.at(-1)||commonYear(sets);
      if(y==null){html+='<p>'+esc(m.name)+': no common observation year.</p>';continue;}
      for(const [i,g] of a.geos.entries())html+=evidenceLine(m,g,sets[i],y);
    }
    a.ai=html;out.innerHTML=html;
  }catch(e){if(!ctrl.signal.aborted)out.textContent=e.message+" The source records above remain available.";}
  finally{if(modelTask===ctrl)modelTask=null;if(dialog.open)updateModelLabels(dialog);}
}

export async function showCopilot(){
  const dialog=$("#dialog");
  if(!data.catalog)return;
  const key=location.hash+"|"+data.release.release+"|"+(isChinese()?"zh":"en");
  model=pendingModel();
  if(key!==scopeKey){turns=[];previous=null;scopeKey=key;}
  const context=routeContext(),geoname=titleGeo(gBy(context.ids[0]));
  const defaultPlace=context.ids[0]==="US"?"California":geoname;
  const placeInChinese=context.ids[0]==="US"?"加州":zhGeoName(gBy(context.ids[0]));
  const prompts=[t("How has housing affordability changed in "+defaultPlace+"?",placeInChinese+"的住房可负担性有何变化？"),t("Compare California and Texas household income","比较加州和得州的家庭收入"),t("Which fiscal indicators are available for New York City?","纽约市有哪些可用的财政指标？")];
  const thisVersion=++version;
  dialog.className="copilot-dialog";
  dialog.setAttribute("aria-label","Atlas Copilot");
  dialog.innerHTML='<div class="cp-head"><div class="cp-emblem">'+icon("spark",21)+'</div><div><h2>Atlas Copilot</h2><small>'+esc(context.ids.map(id=>titleGeo(gBy(id))).join(" · "))+'</small></div><button type="button" class="cp-close" aria-label="Close Copilot">'+icon("close",18)+'</button></div>'+
    '<div class="cp-body"><div class="cp-welcome"><h3>Explore the evidence</h3><p>Ask about a place, compare published values, or check a gap in the data.</p><div class="cp-prompts">'+prompts.map(p=>'<button type="button" data-ask="'+esc(p)+'">'+esc(p)+' '+icon("arrow",14)+'</button>').join("")+'</div></div><div class="cp-history">'+turns.map(drawTurn).join("")+'</div></div>'+
    '<form class="cp-form"><label for="cp-input">Ask about the data</label><div><textarea rows="2" id="cp-input" maxlength="600" placeholder="Ask a question or follow up…"></textarea><button type="submit">Ask '+icon("arrow",15)+'</button></div><span class="cp-status" role="status"></span></form>';
  if(!dialog.open)dialog.showModal();
  if(turns.length)$(".cp-welcome",dialog).hidden=true;
  const input=$("#cp-input",dialog),form=$(".cp-form",dialog),log=$(".cp-history",dialog);
  const status=$(".cp-status",dialog);
  let inFlight=false;
  const scroll=()=>requestAnimationFrame(()=>{const b=$(".cp-body",dialog);if(b)b.scrollTop=b.scrollHeight;});
  async function submit(q){
    q=q.trim().slice(0,600);if(!q||inFlight)return;
    if(modelTask){modelTask.abort();modelTask=null;}
    inFlight=true;form.querySelector("button").disabled=true;status.textContent="Reading this release…";
    try{
      const a=await answer(q,previous||context);
      if(thisVersion!==version||!dialog.open)return;
      previous=a.scope;turns.push(a);
      if(turns.length>12)turns.shift();
      log.innerHTML=turns.map(drawTurn).join("");input.value="";$(".cp-welcome",dialog).hidden=true;
      updateModelLabels(dialog);status.textContent="Evidence ready. Ask a follow-up.";scroll();
    }catch(e){status.textContent="Could not read this release. "+e.message;}
    finally{inFlight=false;form.querySelector("button").disabled=false;}
  }
  form.onsubmit=e=>{e.preventDefault();submit(input.value);};
  input.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit(input.value);}};
  dialog.onclick=e=>{
    const target=e.target.closest("button,a");
    if(!target)return;
    if(target.classList.contains("cp-close")||target.getAttribute("href")?.startsWith("#"))dialog.close();
    if(target.dataset.ask)submit(target.dataset.ask);
    if(target.classList.contains("cp-model")){const block=target.closest(".cp-ai");addBrief(block,turns[Number(block.dataset.index)],dialog);}
  };
  dialog.addEventListener("close",()=>{
    if(thisVersion!==version)return;
    version++;modelTask?.abort();modelTask=null;dialog.onclick=null;dialog.removeAttribute("aria-label");
  },{once:true});
  input.focus();if(turns.length)scroll();updateModelLabels(dialog);

}

export async function selectAtlasInputs(provider,question,fields,status,signal){
 const byId=new Map(fields.map(v=>[v.id,v]));
 return runModel({q:question,candidates:[...byId.keys()],fields:byId},status,signal,provider);
}
