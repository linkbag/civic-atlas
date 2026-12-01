import {isChinese,language,selectLanguage} from "./locale-runtime.js";
import {chineseText,loadCatalogTerms,localizeScreen,watchLanguage} from "./localize.js";
import {geoScore,normalize} from "./geography.js";
import { $,esc,icon,data,init,titleGeo } from "./data.js";
import { overview,directory,profile,indicator,comparison,sourceView } from "./views.js";
const workstation=["127.0.0.1","localhost","[::1]"].includes(location.hostname);
let aiEnabled=!workstation;
async function syncRuntime(){
 if(workstation){
  try{const response=await fetch("/api/runtime",{cache:"no-store",signal:AbortSignal.timeout(3000)});
      aiEnabled=response.ok&&(await response.json()).aiEnabled===true}catch{aiEnabled=false}
 }
 for(const id of ["#copilot","#sideCopilot"])$(id).hidden=!aiEnabled;
}
const showCopilot=async()=>{if(!aiEnabled)return;const module=await import("./copilot.js");await module.showCopilot()};
const nav=[
 ["Workspace",[["overview","overview","Overview"],["geographies","map","Geographies"],["pulse","trend","Release monitor"],["compare","compare","Compare"]]],
 ["Research",[["coverage","list","Coverage explorer"],["briefs","book","Research briefs"],["indicators","bars","Indicator directory"],["sources","database","Sources & coverage"]]]
];
function shell(){
 $("#shell").innerHTML='<aside id="sidebar"><a class="brand" href="#overview"><img src="assets/brand.svg" width="40" height="40" alt=""><span>Civic Atlas<small>U.S. DATA OBSERVATORY</small></span></a><button class="mobile-close" aria-label="Close navigation">'+icon("close")+'</button><nav>'+nav.map(([section,items])=>'<div class="nav-group"><div class="nav-label">'+section+'</div>'+items.map(([url,ic,t])=>'<a data-nav="'+url+'" href="#'+url+'">'+icon(ic,18)+' '+t+'</a>').join("")+'</div>').join("")+'</nav><div class="sidebar-bottom"><div class="side-divider"></div><button class="side-help" id="sideCopilot">'+icon("spark",19)+' Atlas Copilot</button><a class="snapshot-status" href="#sources"><span class="status-dot"></span><span>Data snapshot<small id="sideDate">Loading release…</small></span></a></div></aside><div class="scrim" id="scrim"></div><div id="work"><header><div class="crumb"><button id="mobileMenu" aria-label="Open navigation">'+icon("menu")+'</button>'+icon("layers",16)+' <span>Workspace</span>'+icon("right",12)+' <b id="crumb">Overview</b></div><div class="header-actions"><select translate="no" id="atlasLanguage" aria-label="Language / 界面语言"><option value="en" lang="en">English</option><option value="zh-CN" lang="zh-CN">简体中文</option></select><button class="search-btn" id="search" aria-label="Search atlas">'+icon("search",16)+'<span>Search atlas</span><kbd>Ctrl K</kbd></button><button class="copilot-btn" id="copilot">'+icon("spark",16)+' <span>Atlas Copilot</span></button></div></header><main id="main" tabindex="-1"><div class="loading">Loading the data snapshot…</div></main><footer class="app-foot">Civic Atlas <span>U.S. Data Observatory</span> · <a class="source-link" href="https://github.com/linkbag/civic-atlas">GitHub</a></footer></div>';
 const chooser=$("#atlasLanguage");
 chooser.value=language();
 chooser.onchange=()=>{
   selectLanguage(chooser.value);
   localizeScreen();setReleaseDate();
   $("#main").firstElementChild?.dispatchEvent(new Event("atlas-language"));
   document.dispatchEvent(new Event("atlas-language"));
 };
 for(const id of ["#copilot","#sideCopilot"])$(id).hidden=!aiEnabled;
 $(".skip").onclick=e=>{e.preventDefault();$("#main").focus();$("#main").scrollIntoView()};
 const mobile=matchMedia("(max-width:900px)");
 const syncMenu=()=>{const open=document.body.classList.contains("menu-open");const side=$("#sidebar");side.inert=mobile.matches&&!open;if(side.inert)side.setAttribute("aria-hidden","true");else side.removeAttribute("aria-hidden");$("#mobileMenu").setAttribute("aria-expanded",String(open));};
 const toggle=on=>{document.body.classList.toggle("menu-open",on);syncMenu();if(on)$(".mobile-close").focus();else if(mobile.matches)$("#mobileMenu").focus()};
 mobile.addEventListener("change",syncMenu);document.addEventListener("atlas-route",syncMenu);syncMenu();
 $("#mobileMenu").onclick=()=>toggle(true);$(".mobile-close").onclick=()=>toggle(false);$("#scrim").onclick=()=>toggle(false);
 $("#search").onclick=openSearch;$("#copilot").onclick=()=>showCopilot();$("#sideCopilot").onclick=()=>showCopilot();
 document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();openSearch()}if(e.key==="Escape"&&document.body.classList.contains("menu-open"))toggle(false)});
 const dlg=$("#dialog");dlg.addEventListener("click",e=>{if(e.target===dlg){const b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientY<b.top||e.clientX>b.right||e.clientY>b.bottom)dlg.close()}});
}
function setReleaseDate(){
 if(data.release)$("#sideDate").textContent=new Date(data.release.builtAt).toLocaleDateString(language(),{month:"short",day:"numeric",year:"numeric"});
}
function openSearch(){
 if(!data.catalog)return;const dialog=$("#dialog");dialog.className="search-dialog";dialog.setAttribute("aria-label","Search the atlas");dialog.innerHTML='<div class="dialog-title"><h2>Search the atlas</h2><button class="icon-btn" aria-label="Close search">'+icon("close")+'</button></div><label class="input-search">'+icon("search")+'<input id="globalq" aria-label="Search geographies and indicators" placeholder="California, New York, median rent…"></label><div class="search-results" id="searchResults"></div>';if(!dialog.open)dialog.showModal();$(".icon-btn",dialog).onclick=()=>dialog.close();
 const rows=[...Object.values(data.catalog.geographies).map(g=>({title:titleGeo(g),hint:g.type==="nation"?"National":g.type==="state"?"State jurisdiction":"City / place",href:"profile/"+encodeURIComponent(g.id),ic:"pin",id:g.id,geo:g})),...Object.values(data.catalog.metrics).map(m=>({title:m.name,hint:m.category,href:"indicator/"+m.id,ic:"bars",id:m.id}))];
 function results(){const q=normalize($("#globalq").value);const score=r=>r.geo?geoScore(r.geo,q,data.catalog.geographies):normalize(r.title)===q?100:normalize(r.title).startsWith(q)?65:normalize([r.title,r.hint,r.id,chineseText(r.title),chineseText(r.hint)].join(" ")).includes(q)?30:0;
 const all=q?rows.map(r=>[r,score(r)]).filter(([,s])=>s).sort((a,b)=>b[1]-a[1]||a[0].title.localeCompare(b[0].title)).map(([r])=>r):["state:06","place:3651000","household_income","unemployment_rate","real_gdp"].map(id=>rows.find(r=>r.id===id)).filter(Boolean);const filtered=all.slice(0,50);$("#searchResults").innerHTML='<div class="nav-label">'+(q?(all.length>50?"First 50 of "+all.length+(all.length===1?" result":" results"):all.length+(all.length===1?" result":" results")):"Quick access")+'</div>'+filtered.map(r=>'<a href="#'+r.href+'">'+icon(r.ic,16)+'<b>'+esc(r.title)+'</b><small>'+esc(r.hint)+'</small></a>').join("")+(filtered.length?"":'<p class="empty">No matches.</p>');$("#searchResults").querySelectorAll("a").forEach(a=>a.onclick=()=>dialog.close())}
 $("#globalq").oninput=results;$("#globalq").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();e.stopPropagation();const first=$("#searchResults a");if(first){const target=first.hash;dialog.close();location.hash=target}}};results();$("#globalq").focus();
}
let serial=0;
async function route(){
 const n=++serial;document.body.classList.remove("menu-open");document.dispatchEvent(new Event("atlas-route"));let args;try{args=location.hash.slice(1).split("/").map(decodeURIComponent)}catch{args=["invalid-bookmark"]} const page=args.shift()||"overview",active=({profile:"geographies",indicator:"indicators"})[page]||page;const label=nav.flatMap(g=>g[1]).find(i=>i[0]===active)?.[2]||"Overview";
 $("#crumb").textContent=label;document.querySelectorAll("[data-nav]").forEach(a=>{const on=a.dataset.nav===active;a.classList.toggle("active",on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
 try{
 const loaders={overview,geographies:(...args)=>directory("geographies",...args),coverage:async(...args)=>(await import("./coverage.js")).coverage(...args),indicators:()=>directory("indicators"),sources:sourceView,pulse:async(...args)=>(await import("./pulse.js")).pulse(...args),briefs:async()=>(await import("./briefs.js")).briefs(),profile,indicator,compare:comparison};
 if(!Object.hasOwn(loaders,page))throw Error("Unknown page");
 const {el,mount}=await loaders[page](...args);if(n!==serial)return;$("#main").replaceChildren(el);mount?.();localizeScreen();window.scrollTo(0,0);
 }catch(e){if(n!==serial)return;$("#main").innerHTML='<div class="panel detail"><h2>Unable to display this view</h2><p>'+esc(e.message)+'</p><button id="routeRetry" class="secondary">Retry view</button> <a href="#overview">Return to overview</a></div>';$('#routeRetry').onclick=route}
}
watchLanguage();shell();syncRuntime();try{await init();loadCatalogTerms(data.catalog);setReleaseDate();window.addEventListener("hashchange",route);await route()}catch(e){$("#main").innerHTML='<p class="panel empty">The data snapshot could not load. '+esc(e.message)+'</p><button class="secondary" onclick="location.reload()">Retry</button>'}

