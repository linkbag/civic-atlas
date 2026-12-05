import {isChinese,language,selectLanguage} from "./locale-runtime.js";
import {chineseText,loadCatalogTerms,localizeScreen,watchLanguage} from "./localize.js";
import {geoScore,normalize} from "./geography.js";
import { $,esc,icon,data,init,loadPrivateCatalog,titleGeo } from "./data.js";
import { overview,directory,profile,indicator,comparison,sourceView } from "./views.js";
import {configureProviders} from "./provider-picker.js";
import {loadWorldCatalog} from "./world-catalog.js";
const workstation=["127.0.0.1","localhost","[::1]"].includes(location.hostname);
let aiEnabled=!workstation;
let chinaDate=null,focusChinaDirectory=false;
async function syncRuntime(){
 if(workstation){
  try{const response=await fetch("/api/runtime",{cache:"no-store",signal:AbortSignal.timeout(3000)});
      const runtime=response.ok?await response.json():{};aiEnabled=runtime.aiEnabled===true;
      data.chinaIndexUrl=runtime.chinaIndexUrl||null;
      data.chinaWorkstation=Object.hasOwn(runtime,"chinaIndexUrl");
      data.privateEnabled=Boolean(runtime.privateWorkspace);
      data.projectEditor=runtime.projectEditor===true;data.projectReadOnly=runtime.projectReadOnly===true;
      data.privateAI=false;
      if(data.privateEnabled&&aiEnabled){
        try{
          const r=await fetch(runtime.workstationApi>=4?"/api/private/providers":"/api/copilot/status",{cache:"no-store"});
          if(r.ok){
            const info=await r.json();
            const catalog=runtime.workstationApi>=4?info:{default:"mimo",providers:[{id:"mimo",label:"Xiaomi MiMo",configured:info.available,models:[info.model]}]};
            data.privateAI=configureProviders(catalog,runtime.privateWorkspace);
          }
        }catch{}
      }
      data.formulaAI=data.privateAI&&data.chinaWorkstation;
      data.globalWorkspace=data.privateEnabled&&runtime.workstationApi>=3;
      data.globalAI=data.privateAI&&data.globalWorkspace;
      if(data.privateEnabled){
        const directory=document.querySelector('[data-nav="briefs"]');
        directory.insertAdjacentHTML("beforebegin",'<a data-nav="research" href="#research">'+icon("spark",18)+' Private research</a>');
      }
  }catch{aiEnabled=false}
 }
 data.allowDeviceAI=aiEnabled;
}
const showCopilot=async(trigger,options)=>{const module=await import("./atlas-copilot.js");await module.openAssistant(trigger,options)};
const nav=[
 ["Workspace",[["overview","overview","Overview"],["geographies","map","Geographies"],["pulse","trend","Release monitor"],["compare","compare","U.S. year comparison"]]],
 ["Research",[["coverage","list","Coverage explorer"],["briefs","book","Research briefs"],["indicators","bars","Indicator directory"],["sources","database","Sources & coverage"]]]
];
function shell(){
 $("#shell").innerHTML='<aside id="sidebar"><a class="brand" href="#world"><img src="assets/brand.svg" width="40" height="40" alt=""><span>Civic Atlas<small>REGIONAL DATA OBSERVATORY</small></span></a><button class="mobile-close" aria-label="Close navigation">'+icon("close")+'</button><nav>'+nav.map(([section,items])=>'<div class="nav-group"><div class="nav-label">'+section+'</div>'+items.map(([url,ic,t])=>'<a data-nav="'+url+'" href="#'+url+'">'+icon(ic,18)+' '+t+'</a>').join("")+'</div>').join("")+'</nav><div class="sidebar-bottom"><div class="side-divider"></div><button class="side-help" id="sideCopilot">'+icon("spark",19)+' Atlas Copilot</button><a class="snapshot-status" href="#sources"><span class="status-dot"></span><span>Data snapshot<small id="sideDate">Loading release…</small></span></a></div></aside><div class="scrim" id="scrim"></div><div id="work"><header><div class="crumb"><button id="mobileMenu" aria-label="Open navigation">'+icon("menu")+'</button>'+icon("layers",16)+' <span>Workspace</span>'+icon("right",12)+' <b id="crumb">Overview</b></div><div class="header-actions"><select id="world-mode" aria-label="Country or comparison workspace"><option value="world">World overview</option><option value="us">United States</option><option value="china">China</option><option value="regions">Compare regions</option><option value="lab">Formula studio</option><option value="projects">Research projects</option></select><select translate="no" id="atlasLanguage" aria-label="Language / 界面语言"><option value="en" lang="en">English</option><option value="zh-CN" lang="zh-CN">简体中文</option></select><button class="search-btn" id="search" aria-label="Search atlas">'+icon("search",16)+'<span>Search atlas</span><kbd>Ctrl K</kbd></button><button class="copilot-btn" id="copilot">'+icon("spark",16)+' <span class="copilot-full">Atlas Copilot</span><span class="copilot-short" translate="no">'+(isChinese()?"助手":"Copilot")+'</span></button></div></header><main id="main" tabindex="-1"><div class="loading">Loading the data snapshot…</div></main><footer class="app-foot">Civic Atlas <span>Regional Data Observatory</span> · <a class="source-link" href="https://github.com/linkbag/civic-atlas">GitHub</a></footer></div>';
 $("#world-mode").onchange=e=>location.hash=({world:"world",us:"overview",china:"china",regions:"regions",lab:"lab",projects:"projects"})[e.target.value];
 const chooser=$("#atlasLanguage");
 chooser.value=language();
 chooser.onchange=()=>{
   selectLanguage(chooser.value);
   $(".copilot-short").textContent=isChinese()?"助手":"Copilot";
   localizeScreen();setReleaseDate();
   $("#main").firstElementChild?.dispatchEvent(new Event("atlas-language"));
   document.dispatchEvent(new Event("atlas-language"));
 };
 data.allowDeviceAI=aiEnabled;
 $(".skip").onclick=e=>{e.preventDefault();$("#main").focus();$("#main").scrollIntoView()};
 const mobile=matchMedia("(max-width:900px)");
 const syncMenu=()=>{const open=document.body.classList.contains("menu-open");const side=$("#sidebar");side.inert=mobile.matches&&!open;if(side.inert)side.setAttribute("aria-hidden","true");else side.removeAttribute("aria-hidden");$("#mobileMenu").setAttribute("aria-expanded",String(open));};
 const toggle=on=>{document.body.classList.toggle("menu-open",on);syncMenu();if(on)$(".mobile-close").focus();else if(mobile.matches)$("#mobileMenu").focus()};
 mobile.addEventListener("change",syncMenu);document.addEventListener("atlas-route",syncMenu);syncMenu();
 $("#mobileMenu").onclick=()=>toggle(true);$(".mobile-close").onclick=()=>toggle(false);$("#scrim").onclick=()=>toggle(false);
 $("#sidebar").addEventListener("click",e=>{
   if(mobile.matches&&document.body.classList.contains("menu-open")&&e.target.closest('a[href^="#"]'))toggle(false);
 });
 $("#search").onclick=()=>{if($("#world-mode").value==="china"){
   if(location.hash==="#china-regions"&&!data.viewLoading&&$("#cn-find"))$("#cn-find").focus();
   else{focusChinaDirectory=true;location.hash="china-regions"}
 }else if($("#world-mode").value==="regions"){document.querySelector("#rc-find")?.focus()}else if($("#world-mode").value==="lab"){document.querySelector("#main .studio")?.openFormulaInputs?.()}else openSearch()};for(const id of ["#copilot","#sideCopilot"]){const button=$(id);button.setAttribute("aria-controls","atlas-assistant");button.setAttribute("aria-expanded","false");button.setAttribute("aria-label",isChinese()?"图集助手":"Atlas Copilot");button.onclick=()=>{if(document.body.classList.contains("menu-open"))toggle(false);showCopilot(button)}}
 document.addEventListener("atlas-open-assistant",e=>showCopilot(e.detail?.trigger,e.detail));
 document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("#search").click()}if(e.key==="Escape"&&document.body.classList.contains("menu-open"))toggle(false)});
 const dlg=$("#dialog");dlg.addEventListener("click",e=>{if(e.target===dlg){const b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientY<b.top||e.clientX>b.right||e.clientY>b.bottom)dlg.close()}});
}
function setReleaseDate(){
 const mode=$("#world-mode").value, cn=mode==="china", multi=mode==="world"||mode==="lab"||mode==="regions";
 const format=date=>new Date(date).toLocaleDateString(language(),{month:"short",day:"numeric",year:"numeric"});
 const status=$(".snapshot-status");
 status.href=cn?"#china-sources":multi?"#world":"#sources";
 const dates=[];
 if(!cn&&data.release)dates.push((multi?(isChinese()?"美 · ":"US · "):"")+format(data.release.builtAt));
 if((cn||multi)&&chinaDate)dates.push((multi?(isChinese()?"中 · ":"CN · "):"")+format(chinaDate));
 $("#sideDate").textContent=dates.join(" / ")||(isChinese()?"正在加载…":"Loading…");
}
function openSearch(){
 if(!data.catalog)return;const dialog=$("#dialog");dialog.className="search-dialog";dialog.setAttribute("aria-label","Search the atlas");dialog.innerHTML='<div class="dialog-title"><h2>Search the atlas</h2><button class="icon-btn" aria-label="Close search">'+icon("close")+'</button></div><label class="input-search">'+icon("search")+'<input id="globalq" aria-label="Search geographies and indicators" placeholder="California, New York, median rent…"></label><div class="search-results" id="searchResults"></div>';if(!dialog.open)dialog.showModal();$(".icon-btn",dialog).onclick=()=>dialog.close();
 const rows=[...Object.values(data.catalog.geographies).map(g=>({title:titleGeo(g),hint:g.type==="nation"?"National":g.type==="state"?"State jurisdiction":"City / place",href:"profile/"+encodeURIComponent(g.id),ic:"pin",id:g.id,geo:g})),...Object.values(data.catalog.metrics).map(m=>({title:m.name,hint:m.category,href:"indicator/"+m.id,ic:"bars",id:m.id}))];
 function results(){const q=normalize($("#globalq").value);const score=r=>r.geo?geoScore(r.geo,q,data.catalog.geographies):normalize(r.title)===q?100:normalize(r.title).startsWith(q)?65:normalize([r.title,r.hint,r.id,r.alias,chineseText(r.title),chineseText(r.hint)].join(" ")).includes(q)?30:0;
 const all=q?rows.map(r=>[r,score(r)]).filter(([,s])=>s).sort((a,b)=>b[1]-a[1]||a[0].title.localeCompare(b[0].title)).map(([r])=>r):["state:06","place:3651000","household_income","unemployment_rate","real_gdp"].map(id=>rows.find(r=>r.id===id)).filter(Boolean);const filtered=all.slice(0,50);$("#searchResults").innerHTML='<div class="nav-label">'+(q?(all.length>50?"First 50 of "+all.length+(all.length===1?" result":" results"):all.length+(all.length===1?" result":" results")):"Quick access")+'</div>'+filtered.map(r=>'<a href="#'+r.href+'">'+icon(r.ic,16)+'<b>'+esc(r.title)+'</b><small>'+esc(r.hint)+'</small></a>').join("")+(filtered.length?"":'<p class="empty">No matches.</p>');$("#searchResults").querySelectorAll("a").forEach(a=>a.onclick=()=>dialog.close())}
 const input=$("#globalq");
 input.oninput=results;input.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();e.stopPropagation();const first=$("#searchResults a");if(first){const target=first.hash;dialog.close();location.hash=target}}};results();input.focus();
 if($("#world-mode").value==="world")loadWorldCatalog().then(world=>{
   if(!dialog.open||$("#globalq")!==input)return;
   for(const g of world.regions.filter(r=>r.country==="CN"))rows.push({title:isChinese()?g.nameZh:g.name,alias:g.name+" "+g.nameZh,hint:isChinese()?"中国地区":"China region",href:"china/"+encodeURIComponent(g.nativeId),ic:"pin",id:g.id});
   results();
 }).catch(()=>{});
}
let serial=0;
async function route(){
 const n=++serial;document.body.classList.remove("menu-open");document.dispatchEvent(new Event("atlas-route"));let args;try{args=location.hash.slice(1).split("/").map(decodeURIComponent)}catch{args=["invalid-bookmark"]} const first=args.shift()||"world", page=first.startsWith("lab?")?"lab":first.startsWith("regions?")?"regions":first, labQuery=location.hash.startsWith("#lab?")?location.hash.slice(5):"",active=({profile:"geographies",indicator:"indicators"})[page]||page;const label=nav.flatMap(g=>g[1]).find(i=>i[0]===active)?.[2]||"Overview";
 const china=page.startsWith("china"),lab=page==="lab",regional=page==="regions";$("#world-mode").value=china?"china":lab?"lab":regional?"regions":page==="projects"?"projects":page==="world"?"world":"us";
 data.viewLoading=true;document.dispatchEvent(new Event("atlas-view-changing"));
 setReleaseDate();
 const navEl=$("#sidebar nav");
 let unified=navEl.querySelector(".unified-nav");
 if(!unified){unified=document.createElement("div");unified.className="nav-group unified-nav";navEl.prepend(unified)}
 for(const group of navEl.querySelectorAll(".nav-group:not(.unified-nav)"))group.hidden=china||lab||regional||page==="projects"||page==="world";
 unified.innerHTML=(china||lab||regional||page==="projects"||page==="world"?([["world","globe","World overview"],["china","overview","China observatory"],["china-regions","map","China regions"],["china-sources","database","China sources & collection"],["overview","globe","United States"]].map(([url,ic,title])=>'<a data-nav="'+url+'" href="#'+url+'">'+icon(ic,18)+' '+title+'</a>').join("")):"")+'<a data-nav="regions" href="#regions">'+icon("compare",18)+' Compare regions</a><a data-nav="lab" href="#lab">'+icon("trend",18)+' Formula studio</a><a data-nav="projects" href="#projects">'+icon("book",18)+' Research projects</a>';
 $("#crumb").textContent=china?"China observatory":lab?"Formula studio":regional?"Compare regions":page==="projects"?"Research projects":page==="world"?"World overview":label;document.querySelectorAll("[data-nav]").forEach(a=>{const on=a.dataset.nav===active;a.classList.toggle("active",on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
 try{
 const loaders={world:async()=>(await import("./world-home.js")).worldHome(),overview,geographies:(...args)=>directory("geographies",...args),coverage:async(...args)=>(await import("./coverage.js")).coverage(...args),indicators:()=>directory("indicators"),sources:sourceView,pulse:async(...args)=>(await import("./pulse.js")).pulse(...args),briefs:async()=>(await import("./briefs.js")).briefs(),profile,indicator,compare:comparison};
 if(china&&["china","china-regions","china-sources","china-console"].includes(page))loaders[page]=async(...params)=>(await import("./china-explorer.js")).chinaPage(page,...params);
 if(page==="projects")loaders.projects=async(id)=>(await import("./project-view.js")).projectPage(id);
 if(regional)loaders.regions=async()=>(await import("./compare-view.js")).comparePage(location.hash.split("?")[1]||"");
 if(lab)loaders.lab=async()=>(await import("./formula-studio.js")).formulaStudio(labQuery);
 if(page==="research"&&data.privateEnabled){
   $("#crumb").textContent=isChinese()?"私有研究":"Private research";
   loaders.research=async(...params)=>(await import("./private-research.js")).research(...params);
 }
 let privateCatalogUnavailable=false;
 if(data.privateEnabled&&page!=="research"){
   data.researchContext=location.hash;
   try{await loadPrivateCatalog()}catch{privateCatalogUnavailable=true}
 }
 if(!Object.hasOwn(loaders,page))throw Error("Unknown page");
 const {el,mount}=await loaders[page](...args);if(n!==serial)return;$("#main").replaceChildren(el);mount?.();localizeScreen();window.scrollTo(0,0);
 if(privateCatalogUnavailable){
   const notice=document.createElement("p");notice.className="panel detail";notice.setAttribute("role","status");
   const update=()=>{notice.textContent=isChinese()?"私有美国指标目录暂时无法刷新，当前显示已加载的数据。":"The private U.S. indicator catalog could not refresh. Showing the available data."};
   update();el.addEventListener("atlas-language",update);$("#main").append(notice);
 }
 if(focusChinaDirectory){if(page==="china-regions")$("#cn-find")?.focus();focusChinaDirectory=false}
 data.viewLoading=false;document.dispatchEvent(new Event("atlas-view"));
 if(china||lab||regional||page==="world")loadWorldCatalog().then(world=>{if(n===serial){chinaDate=world.china.generatedAt;setReleaseDate()}}).catch(()=>{});
 }catch(e){if(n!==serial)return;data.viewLoading=false;document.dispatchEvent(new Event("atlas-view"));$("#main").innerHTML='<div class="panel detail"><h2>Unable to display this view</h2><p>'+esc(e.message)+'</p><button id="routeRetry" class="secondary">Retry view</button> <a href="#overview">Return to overview</a></div>';$('#routeRetry').onclick=route}
}
document.addEventListener("atlas-private-updated",e=>{
 const view=$("#world-mode").value;if((e.detail?.us&&view==="us"&&!location.hash.startsWith("#research"))||(e.detail?.china&&(view==="china"||view==="world")))route();
});
watchLanguage();shell();try{await Promise.all([init(),syncRuntime()]);loadCatalogTerms(data.catalog);setReleaseDate();window.addEventListener("atlas-release",()=>{loadCatalogTerms(data.catalog);setReleaseDate()});window.addEventListener("hashchange",route);await route()}catch(e){$("#main").innerHTML='<p class="panel empty">The data snapshot could not load. '+esc(e.message)+'</p><button class="secondary" onclick="location.reload()">Retry</button>'}

