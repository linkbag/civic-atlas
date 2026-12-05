import {data} from "./data.js";
import {runAtlasCalculation} from "./atlas-query.js";
import {loadWorldCatalog} from "./world-catalog.js";
import {t} from "./locale-runtime.js";
import {exportUserCsv} from "./user-series.js";
import {formulaInputs} from "./formula-engine.js";

const key="atlas.active.project.v1";
export const uuid=()=>crypto.randomUUID();
export function activeProject(){
  try{return JSON.parse(sessionStorage.getItem(key))||null}catch{return null}
}
export function selectProject(doc){
  if(doc)sessionStorage.setItem(key,JSON.stringify({id:doc.id,version:doc.version,title:doc.title}));
  else sessionStorage.removeItem(key);
  document.dispatchEvent(new Event("atlas-project-selection"));
}
async function api(path,body){
  const res=await fetch("/api/projects"+path,{cache:"no-store",...(body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
  const out=await res.json();
  if(!res.ok){const error=Error(out.error||String(res.status));error.status=res.status;throw error}
  return out;
}
let database;
function open(){
  if(database)return database;
  database=new Promise((resolve,reject)=>{
    const req=indexedDB.open("civic-atlas-projects",1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore("projects",{keyPath:"id"});
      req.result.createObjectStore("changes",{keyPath:"id"}).createIndex("project","project");
    };
    req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();database=null};resolve(req.result)};
    req.onerror=()=>{database=null;reject(req.error)};
  });
  return database;
}
function request(req){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function transaction(mode,run){
  const db=await open(),tx=db.transaction(["projects","changes"],mode);
  const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error(t("Project action interrupted.","项目操作已中断。")));tx.onerror=()=>{}});
  try{const result=await run(tx.objectStore("projects"),tx.objectStore("changes"));await done;return result}
  catch(e){try{tx.abort()}catch{}await done.catch(()=>{});throw e}
}
const conflict=()=>Object.assign(Error(t("This project changed. Reload its current revision before editing.","项目已更改。请载入最新版本后编辑。")),{status:409});
function desc(a,b){return b.updated.localeCompare(a.updated)}
export async function listProjects(){
  if(data.projectEditor)return api("");
  return transaction("readonly",async p=>(await request(p.getAll())).sort(desc).map(d=>({id:d.id,title:d.title,version:d.version,updated:d.updated,indicators:d.cards.length})));
}
export async function getProject(id){
  if(data.projectEditor)return api("/"+id);
  return transaction("readonly",async(p,c)=>{
    const doc=await request(p.get(id));
    if(!doc)throw Object.assign(Error(t("Project not found in this browser.","此浏览器中找不到该项目。")),{status:404});
    const changes=await request(c.index("project").getAll(id));
    return {...doc,changes:changes.sort((a,b)=>b.base-a.base).slice(0,30).map(({before,...s})=>s)};
  });
}
function preview(c){
  const a=c.analysis;return {id:c.id,label:c.label,expression:a.expression,regions:a.regions,from:a.from,to:a.to,atlasUrl:a.atlasUrl};
}
export async function editProject(id,version,patch,calculations=[],action=uuid()){
  if(data.projectReadOnly)throw Error(t("This workstation is read-only.","此工作站为只读。"));
  const world=calculations.length?await loadWorldCatalog():null;
  if(data.projectEditor){
    const ctx=world?{release:data.release.release,workspace:{view:"studio",chinaRelease:world.china.release}}:{};
    if(world){
      const inputs=[...new Set(calculations.flatMap(r=>formulaInputs(r.expression)).filter(k=>world.variableMap.get(k)?.userDefined))];
      if(inputs.length)ctx.imports=inputs.map(k=>exportUserCsv(k,undefined,[...new Set(calculations.flatMap(r=>r.regions))]));
    }
    return api("/"+id+"/"+(version?"edit":"create"),{id:action,version,patch,calculations,...ctx});
  }
  const added=[];
  for(const recipe of calculations){
    const analysis=await runAtlasCalculation(world,{...recipe,name:recipe.label});
    if(!analysis.observations.some(r=>r.value!==null))throw Error(t("This calculation returned only gaps. Choose a covered region or period.","计算仅返回缺失值，请选择有数据的地区或时段。"));
    added.push({id:uuid(),label:recipe.label,analysis});
  }
  return transaction("readwrite",async(p,c)=>{
    const existing=await request(p.get(id));
    if((existing?.version||0)!==version)throw conflict();
    const before=existing||{id,version:0,title:"",question:"",notes:"",cards:[]};
    const fields={};
    for(const k of ["title","question","notes"])if(k in patch&&patch[k].trim()!==before[k])fields[k]={before:before[k],after:patch[k].trim()};
    const after={...before,...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.after]))};
    if(!after.title||after.title.length>160||after.question.length>2500||after.notes.length>9000)throw Error(t("Check the title and field lengths.","请检查标题与字段长度。"));
    const removed=before.cards.filter(v=>patch.remove?.includes(v.id));
    const renamed=[];
    const cards=before.cards.filter(v=>!patch.remove?.includes(v.id)).map(v=>{
      const update=patch.rename?.find(r=>r.id===v.id);
      if(!update||v.label===update.label)return v;
      if(!update.label.trim()||update.label.length>120)throw Error(t("Enter an indicator label.","请输入指标名称。"));
      renamed.push({id:v.id,before:v.label,after:update.label});return {...v,label:update.label.trim()};
    });
    if(!Object.keys(fields).length&&!added.length&&!removed.length&&!renamed.length)throw Error(t("There are no changes to save.","没有可保存的更改。"));
    if(cards.length+added.length>24)throw Error(t("A project holds up to 24 indicators.","每个项目最多可包含 24 个指标。"));
    const updated=new Date().toISOString();
    await request(p.put({...after,version:version+1,updated,cards:[...cards,...added]}));
    const receipt={project:id,change:action,base:version,version:version+1,status:"applied",origin:"manual",created:updated,
      atlasUrl:"#projects/"+id,diff:{fields,added:added.map(preview),removed:removed.map(preview),renamed}};
    await request(c.add({...receipt,id:action,before}));return receipt;
  });
}
export async function changeStatus(id,cid,action){
  if(data.projectEditor)return api("/"+id+"/changes/"+cid+"/"+action,{});
  return transaction("readwrite",async(p,c)=>{
    const d=await request(p.get(id)),r=await request(c.get(cid));
    if(action!=="undo"||!r||r.project!==id||!r.base||r.status!=="applied"||r.version!==d.version)throw conflict();
    await request(p.put({...r.before,updated:new Date().toISOString(),version:d.version+1}));
    await request(c.put({...r,status:"undone"}));return {status:"undone"};
  });
}
let offered=null;
export function offerCalculation(recipe){offered=structuredClone(recipe);const target=activeProject();location.hash=target?"projects/"+target.id:"projects"}
export const offeredCalculation=()=>offered;
export function clearOffer(){offered=null}
