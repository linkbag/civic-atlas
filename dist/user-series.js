import {esc} from "./data.js";
import {t} from "./locale-runtime.js";

const prefix = "civic-atlas.world.input.v1.";
const format = "civic-atlas-input-v1";
const fields = ["format","id","name","name_zh","unit","basis","region","year","value","definition","source","source_url","reason"];
const unsafeCell = /^\s*[=+@-]|^[\t\r\n']/;
const maxBytes = 2 * 1024 * 1024;
const maxRows = 12000;
const persistedCache = new WeakMap();
let revision = 0;
if (typeof window !== "undefined") window.addEventListener("storage", e => {
  if (!e.key || e.key.startsWith(prefix)) revision++;
});
export function userSeriesRevision() { return revision; }
function storageOf() { try { return globalThis.localStorage; } catch { return null; } }
function problem(en,zh) { throw new Error(t(en,zh)); }
function validId(value) { return /^user_[a-z][a-z0-9_]{0,47}$/.test(value); }
function identity(value) {
  const raw = String(value ?? "").trim(), id = raw.startsWith("user_") ? raw : "user_"+raw;
  if (!validId(id)) problem("Use a variable ID beginning with a lowercase letter, followed by up to 47 lowercase letters, digits or underscores.","变量标识须以小写字母开头，其后最多 47 个小写字母、数字或下划线。");
  return id;
}
function cellText(value, limit, label, optional=false) {
  const txt = String(value ?? "").trim();
  if ((!optional && !txt) || txt.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(txt))
    problem("Invalid or missing field: "+label+".","字段无效或缺失："+label+"。");
  return txt;
}
function safeUrl(value) {
  if (!value) return "";
  try {
    const u = new URL(value);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || /\s/.test(value)) throw Error();
    return u.href;
  } catch { problem("Source URLs must be HTTP or HTTPS and contain no credentials.","来源链接须为 HTTP 或 HTTPS，且不能含凭据。"); }
}

// Handles quoted records spanning physical lines, doubled quotes and CRLF.
function csvRows(text) {
  if (typeof text !== "string" || text.length > maxBytes || new TextEncoder().encode(text).length > maxBytes)
    problem("CSV exceeds 2 MiB.","CSV 文件超过 2 MiB。");
  text = text.replace(/^\uFEFF/,"");
  const rows = [];
  let row = [], field = "", quoted = false, closed = false;
  const finishField = () => { row.push(field); field=""; closed=false; };
  const finishRow = () => {
    finishField();
    if (row.length>1 || row[0]!=="") rows.push(row);
    if (rows.length>maxRows+1) problem("A file supports up to 12,000 observations.","每个文件最多支持 12,000 个观测值。");
    row=[];
  };
  for(let i=0;i<text.length;i++) {
    const c=text[i];
    if(quoted) {
      if(c!=='"') field+=c;
      else if(text[i+1]==='"') { field+='"'; i++; }
      else { quoted=false; closed=true; }
    } else if(c===",") {
      finishField();
      if(row.length>fields.length) problem("Too many CSV columns.","CSV 列数过多。");
    } else if(c==="\r" || c==="\n") {
      if(c==="\r" && text[i+1]==="\n") i++;
      finishRow();
    } else if(c==='"' && field==="" && !closed) quoted=true;
    else if(c==='"' || closed) problem("Invalid quoting in CSV.","CSV 引号格式有误。");
    else field+=c;
  }
  if(quoted) problem("An opening CSV quote is missing its closing quote.","CSV 引号未闭合。");
  if(row.length || field || closed) finishRow();
  return rows;
}
function decodeCsv(text) {
  const [header,...rows] = csvRows(text);
  if(!header || !rows.length) problem("Include a header and at least one observation.","请提供表头和至少一个观测值。");
  const aliases={region_id:"region",variable_id:"id",missing_reason:"reason"};
  const keys=header.map(s=>{const k=s.trim().toLowerCase();return Object.hasOwn(aliases,k)?aliases[k]:k;});
  if(new Set(keys).size!==keys.length || keys.some(k=>!fields.includes(k)) || !["region","year","value"].every(k=>keys.includes(k)))
    problem("Include region, year and value. Check for unknown or duplicate headers.","必须包含 region、year 和 value，请检查多余或重复的列名。");
  return rows.map((row,i)=>{
    if(row.length!==keys.length) problem("Wrong number of columns in record "+(i+1)+".","第 "+(i+1)+" 条记录的列数不匹配。");
    const obj=Object.fromEntries(keys.map((k,j)=>[k,row[j]]));
    if(obj.format!==undefined) {
      if(obj.format!==format) problem("Unsupported CSV format version.","不支持此 CSV 格式版本。");
      for(const k of keys) if(obj[k][0]==="'" && unsafeCell.test(obj[k].slice(1))) obj[k]=obj[k].slice(1);
    }
    return obj;
  });
}
function singleValue(rows,defaults,key,limit,optional=false) {
  const known=[...new Set([defaults[key],...rows.map(r=>r[key])].filter(x=>x!=null && String(x).trim()).map(x=>String(x).trim()))];
  if(known.length>1) problem("One indicator per import. Conflicting "+key+" values.","每次导入一个指标。"+key+" 字段存在冲突。");
  return cellText(known[0],limit,key,optional);
}
function persisted(id, storage) {
  if(!validId(id) || !storage) return null;
  const raw=storage.getItem(prefix+id);
  if(!raw) return null;
  if(!persistedCache.has(storage)) persistedCache.set(storage,new Map());
  const cache=persistedCache.get(storage),previous=cache.get(id);
  if(previous?.raw===raw) return previous.item;
  const item=JSON.parse(raw);
  if(item?.version!==1 || item.id!==id || !Array.isArray(item.rows) || item.rows.length>maxRows ||
     !["name","unit","basis","importedAt"].every(k=>typeof item[k]==="string"))
    problem("Invalid saved series: "+id+".","已保存序列无效："+id+"。");
  cellText(item.name,140,"name");
  cellText(item.name_zh,140,"name_zh",true);
  cellText(item.unit,75,"unit");cellText(item.basis,160,"basis");
  const seen=new Set();
  for(const row of item.rows){
    if(!row || typeof row.region!=="string" || !Number.isInteger(row.year) || row.year<1000 || row.year>9999 ||
        (row.value!==null && !Number.isFinite(row.value)) || seen.has(row.region+"/"+row.year))
      problem("Invalid saved observation in "+id+".","已保存的观测无效："+id+"。");
    seen.add(row.region+"/"+row.year);
    for(const k of ["source","definition","source_url","reason"])
      if(typeof row[k]!=="string")problem("Invalid saved source record.","已保存来源记录有误。");
    safeUrl(row.source_url);
  }
  cache.set(id,{raw,item});
  return item;
}
function storedItems(storage=storageOf()) {
  const items=[], invalid=[];
  if(!storage) return {items,invalid};
  for(let i=0;i<storage.length;i++) {
    const key=storage.key(i);
    if(!key?.startsWith(prefix)) continue;
    const id=key.slice(prefix.length);
    try { const item=persisted(id,storage); if(item) items.push(item);else invalid.push(id); }
    catch { invalid.push(id); }
  }
  return {items:items.sort((a,b)=>a.id.localeCompare(b.id)),invalid};
}
function variable(item) {
  const definitions = new Set(item.rows.map(row=>row.definition));
  const description = definitions.size===1 ? definitions.values().next().value : "Definitions are supplied per observation.";
  return {id:item.id,nativeId:item.id,name:item.name,nameZh:item.name_zh||item.name,unit:item.unit,originalUnit:item.unit,
    basis:/^(none|n\/a|not applicable|不适用)$/i.test(item.basis)?"":item.basis,originalBasis:item.basis,
    country:"both",category:"User data",canonical:false,userDefined:true,frequency:"annual",description,
    descriptionZh:definitions.size===1?description:"各条观测分别附有定义。",domain:"user",
    caveat:"User-supplied data. Check each region’s boundaries, definition, price basis and source before comparing.",
    caveatZh:"数据由用户提供。比较前请核对各地区的边界、定义、价格基期和来源。"};
}
export function getUserVariables(storage=storageOf()) { return storedItems(storage).items.map(variable); }
export function getUserSeries(regionId,variableId,world,storage=storageOf()) {
  const item=persisted(variableId,storage);
  if(!item) return null;
  const v=variable(item), region=world?.regionMap?.get(regionId) || world?.regions?.find(g=>g.id===regionId) ||
    {id:regionId,name:regionId,country:String(regionId).split(":")[0],level:"unknown"};
  const observations=item.rows.filter(row=>row.region===regionId).sort((a,b)=>a.year-b.year).map(row=>{
    const evidence={sourceId:item.id,sourceName:row.source,sourceUrl:row.source_url,nativeId:item.id,originalValue:row.value,
      originalUnit:item.unit,sourceDefinition:row.definition,basis:item.basis,regionId,scope:region.boundary||region.name,
      observationId:item.id+"/"+regionId+"/"+row.year,importedAt:row.importedAt||item.importedAt,
      userProvided:true,year:row.year};
    return {...evidence,year:row.year,period:String(row.year),value:row.value,reason:row.reason,note:row.reason,evidence};
  });
  const unavailableReason=observations.length?"":"No imported observations for this geography.";
  return {...v,regionId,region,level:region.level,country:region.country,sourceDefinition:v.description,release:null,
    scale:1,offset:0,available:observations.length>0,hasValues:observations.some(r=>r.value!==null),
    reason:unavailableReason,unavailableReason,reasonZh:observations.length?"":"该地区没有导入观测。",
    records:observations,observations,annualCount:observations.length,periodCount:observations.length,
    firstPeriod:observations[0]?.period,lastPeriod:observations.at(-1)?.period,points:observations.map(r=>[r.year,r.value])};
}
function regionIds(world) { return world.regionMap || new Map(world.regions.map(g=>[g.id,g])); }
function prepareImport(csv,world,defaults,storage,replace) {
  const input=decodeCsv(csv), regions=regionIds(world);
  // Canonicalize the form identifier and the CSV identifier before checking consistency.
  defaults={...defaults};
  if(defaults.id) defaults.id=identity(defaults.id);
  for(const row of input) if(row.id)row.id=identity(row.id);
  const id=identity(singleValue(input,defaults,"id",53));
  const name=singleValue(input,defaults,"name",140), name_zh=singleValue(input,defaults,"name_zh",140,true);
  const unit=singleValue(input,defaults,"unit",75),basis=singleValue(input,defaults,"basis",160);
  const importedAt=new Date().toISOString(), seen=new Set();
  const rows=input.map((r,i)=>{
    const region=String(r.region||"").trim(), year=String(r.year||"").trim(), str=String(r.value??"").trim();
    if(!regions.has(region)) problem("Unknown region in record "+(i+1)+": "+region,"第 "+(i+1)+" 条记录的地区无效："+region);
    if(!/^[1-9]\d{3}$/.test(year)) problem("Use a four-digit annual year in record "+(i+1)+".","第 "+(i+1)+" 条记录须使用四位数年份。");
    const value=str===""?null:Number(str);
    if(str && (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(str) || !Number.isFinite(value)))
      problem("Invalid numeric value in record "+(i+1)+". Use a decimal number or a blank.","第 "+(i+1)+" 条记录的数值无效，请使用十进制数或留空。");
    const key=region+"/"+year;
    if(seen.has(key)) problem("Duplicate observation: "+key,"观测重复："+key);
    seen.add(key);
    const definition=cellText(r.definition||defaults.definition,1200,"definition");
    const source=cellText(r.source||r.source_url||defaults.source||defaults.source_url,600,"source");
    const source_url=safeUrl(cellText(r.source_url || (/^https?:\/\//i.test(source)?source:defaults.source_url),1200,"source_url",true));
    const reason=cellText(r.reason,440,"reason",true) || (value===null?"Value missing in supplied data.":"");
    return {region,year:Number(year),value,definition,source,source_url,reason,importedAt};
  });
  const prior=persisted(id,storage);
  if(prior && !replace) {
    if(prior.name!==name || prior.name_zh!==name_zh || prior.unit!==unit || prior.basis!==basis)
      problem("Existing series metadata differs. Use a new ID or explicitly replace the entire series.","已有序列的元数据不同。请使用新的标识或明确选择替换整个序列。");
    for(const row of prior.rows) if(seen.has(row.region+"/"+row.year)) problem("This region and year already exist: "+row.region+" / "+row.year,"已有该地区和年份的数据："+row.region+" / "+row.year);
    rows.push(...prior.rows);
  }
  if(rows.length>maxRows) problem("A saved indicator supports up to 12,000 rows.","每个指标最多可保存 12,000 条观测值。");
  rows.sort((a,b)=>a.region.localeCompare(b.region)||a.year-b.year);
  return {version:1,id,name,name_zh,unit,basis,importedAt,rows};
}
export async function importUserCsv(csv,world,defaults={},options={}) {
  const storage=options.storage || storageOf();
  if(!storage) problem("Browser storage is unavailable.","此浏览器无法使用本地存储。");
  const save=()=>{
    const item=prepareImport(csv,world,defaults,storage,options.replace===true);
    try { storage.setItem(prefix+item.id,JSON.stringify(item)); }
    catch { problem("Could not save to browser storage. Check available space and storage permissions.","无法保存至浏览器，请检查剩余空间和存储权限。"); }
    revision++;
    return {id:item.id,total:item.rows.length};
  };
  if(globalThis.navigator?.locks?.request) return navigator.locks.request(prefix+"write",async()=>save());
  return save();
}
function quoteCell(v) {
  const value=v==null?"":typeof v==="string" && unsafeCell.test(v)?"'"+v:String(v);
  return '"'+value.replaceAll('"','""')+'"';
}
export function exportUserCsv(id,storage=storageOf(),regions=null) {
  const item=persisted(id,storage);
  if(!item) problem("Unknown manual indicator.","未找到此手动指标。");
  const rows=item.rows.filter(r=>regions===null||regions.includes(r.region)).map(r=>[format,item.id,item.name,item.name_zh,item.unit,item.basis,r.region,r.year,r.value,r.definition,r.source,r.source_url,r.reason]);
  return "\uFEFF"+[fields,...rows].map(row=>row.map(quoteCell).join(",")).join("\r\n")+"\r\n";
}
export async function removeUserSeries(id,storage=storageOf()) {
  if(!storage || !validId(id)) problem("Unknown manual indicator.","未找到此手动指标。");
  const remove=()=>{
    storage.removeItem(prefix+id);
    persistedCache.get(storage)?.delete(id);
    revision++;
  };
  if(globalThis.navigator?.locks?.request) return navigator.locks.request(prefix+"write",async()=>remove());
  remove();
}
function downloadText(name,text) {
  const u=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");
  a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);
}

export function mountCustomSeries(container,catalog,onChange=()=>{}) {
  const details=document.createElement("details");
  details.className="panel world-custom-inputs";
  const field=(name,label,placeholder)=>'<label>'+esc(label)+'<input name="'+name+'" autocomplete="off" placeholder="'+esc(placeholder)+'"></label>';
  details.innerHTML='<summary>'+t("Import your own data","导入自有数据")+'</summary><form>'+
    '<p>'+t("Import one annual indicator across regions. Leave missing values blank. Data is saved in this browser.","可一次导入一个指标在多个地区的年度观测值，缺失值请留空。数据保存在此浏览器中。")+'</p>'+
    '<div class="world-controls">'+field("id",t("Variable ID","变量标识"),"user_urban_area")+field("name",t("Indicator name","指标名称"),t("Urbanized land area","城市建成区面积"))+
    field("unit",t("Native unit","原始单位"),"km²")+field("basis",t("Price or index basis","价格或指数基准"),t("none, current, or a base year","none、current 或具体基年"))+'</div>'+
    field("definition",t("Measurement definition","指标定义"),t("Boundary, scope and reference period","统计边界、范围和观测期"))+
    field("source",t("Source citation or URL","来源说明或链接"),t("Publisher and table, or a source URL","机构及表名，或原始链接"))+
    '<p>'+t("The CSV may supply these fields and row-specific definitions or sources. Use canonical region IDs from the list below.","CSV 可直接提供上述字段，并可为每条记录指定定义或来源。请使用下方地区标识。")+'</p>'+
    '<label>'+t("Look up a region ID","查询地区标识")+'<select name="region_lookup">'+catalog.regions.map(g=>'<option value="'+esc(g.id)+'">'+esc(t(g.name,g.nameZh||g.name))+' · '+esc(g.id)+'</option>').join("")+'</select></label>'+
    '<label>'+t("CSV text","CSV 文本")+'<textarea rows="4" name="csv" spellcheck="false" placeholder="region,year,value"></textarea></label>'+
    '<label>'+t("Or choose a CSV file","或选择 CSV 文件")+'<input type="file" name="file" accept=".csv,text/csv"></label>'+
    '<label><input type="checkbox" name="replace"> '+t("Replace all rows of an existing indicator with this ID","用本次导入替换此标识下的全部观测")+'</label>'+
    '<div><button type="button" data-template>'+t("Download CSV template","下载 CSV 模板")+'</button> <button type="submit" class="primary">'+t("Import observations","导入观测值")+'</button></div>'+
    '<p role="status" aria-live="polite"></p></form><div data-exports></div>';
  container.replaceChildren(details);
  const form=details.querySelector("form"), elements=form.elements, status=form.querySelector('[role="status"]');
  const exports=details.querySelector("[data-exports]");
  const refresh=()=>{
    const {items,invalid}=storedItems();
    exports.innerHTML=items.map(i=>'<p><b>'+esc(i.name)+'</b> <code>'+esc(i.id)+'</code> · '+i.rows.length+' '+t("rows","条观测")+' <button type="button" data-export="'+esc(i.id)+'">'+t("Export CSV","导出 CSV")+'</button> <button type="button" data-remove="'+esc(i.id)+'">'+t("Remove","移除")+'</button></p>').join("")+
      (invalid.length?'<p>'+t("Unreadable saved indicators","无法读取的已保存指标")+' '+esc(invalid.join(", "))+'</p>':"");
  };
  refresh();
  exports.onclick=async e=>{
    const button=e.target.closest("button");
    if(!button)return;
    try {
      if(button.dataset.export)downloadText(button.dataset.export+".csv",exportUserCsv(button.dataset.export));
      else if(button.dataset.remove) {
        const id=button.dataset.remove;
        if(!window.confirm(t("Remove all locally saved observations for ","移除此指标的全部本地观测数据：")+id+"?"))return;
        await removeUserSeries(id);refresh();status.textContent=t("Removed ","已移除 ")+id;await onChange({id,removed:true});
      }
    } catch(err){status.textContent=err.message;}
  };
  form.querySelector("[data-template]").onclick=()=>{
    const region=elements.namedItem("region_lookup").value;
    const template=[["region","year","value","definition","source"],[region,2024,"","",""]];
    downloadText("manual-input-template.csv","\uFEFF"+template.map(row=>row.map(quoteCell).join(",")).join("\r\n")+"\r\n");
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector('[type="submit"]');submit.disabled=true;status.textContent="";
    try {
      const file=elements.namedItem("file").files[0], pasted=elements.namedItem("csv").value.trim();
      if(file && pasted)problem("Choose a file or paste CSV text, using one input at a time.","请选择文件或粘贴 CSV 文本，每次使用一种输入。");
      if(file?.size>maxBytes)problem("CSV exceeds 2 MiB.","CSV 文件超过 2 MiB。");
      const defaults=Object.fromEntries(["id","name","unit","basis","definition","source"].map(k=>[k,elements.namedItem(k).value]));
      const out=await importUserCsv(file?await file.text():pasted,catalog,defaults,{replace:elements.namedItem("replace").checked});
      status.textContent=t("Saved","已保存")+" "+out.id+" · "+out.total+" "+t("observations","条观测");
      form.reset();refresh();await onChange(out);
    } catch(err) { status.textContent=err.message; }
    finally { submit.disabled=false; }
  };
  return details;
}
