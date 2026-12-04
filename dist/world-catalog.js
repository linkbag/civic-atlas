import {data, init, geoData, titleGeo, observationNote, observationURL} from "./data.js";
import {chineseText} from "./localize.js";
import {getUserSeries, getUserVariables, userSeriesRevision} from "./user-series.js";

// A canonical variable is an explicit concept, not a translation or a text search.
// Preserve the exact source field and unit in each observation's evidence.
const populationNote = ["US ACS estimates describe residents during the survey year. Mainland Chinese series generally report year-end permanent residents; WDI reports midyear population. Reference dates and administrative boundaries differ.",
  "美国 ACS 为调查年居民估计。中国大陆常用年末常住人口；世界银行系列为年中人口。参考时点和行政边界有差异。"];
const vitalNote = ["US Census components cover the year ending July 1. Chinese annual rates use the reporting authority's resident population and reporting year. Age structure can affect crude rates.",
  "美国普查局人口变动指标使用截至 7 月 1 日的一年。中国按发布机构的常住人口及报告年度统计。粗率受年龄结构影响。"];
const gdpNote = ["Current-price output within the reporting jurisdiction. Currency, price levels and inflation matter. GDP per resident differs from output per worker or per hour.",
  "辖区现价产出。跨地区比较涉及货币、物价水平与通胀。人均 GDP 与每名就业者、每工时产出分别衡量不同概念。"];
const migrationNote = ["US Census estimates net movements over the year ending July 1. A net flow includes departures. The reviewed China data have no matched flow.",
  "美国普查局统计截至 7 月 1 日一年的净迁移。净流量同时计算迁出。已审阅的中国数据暂无匹配流量。"];

function concept(id, name, nameZh, unit, us, notes, cn = [], domain = "") {
  return {id, name, nameZh, unit, us, cn, country:"both", canonical:true, domain,
    description:notes[0], descriptionZh:notes[1], caveat:notes[0], caveatZh:notes[1]};
}
// Each candidate matches the original measure, original unit, and scope/price basis.
// Select one source definition for a whole series; never patch its missing years from another definition.
const resident = [
  ["年末常住人口","万人",/^分省年度 · 总人口/],
  ["年末常住人口","万人",/^(河南统计年鉴分地区表 · 全辖区|广东统计年鉴分市表 · 全市|江苏统计年鉴市县表 · 全市|浙江统计年鉴分市表 · 全市)/],
  ["年末常住人口","万人",/^地级市全域/],["年末常住人口","万人",/^地方年度发布 · 全辖区/],
  ["年中人口","人",/^WDI 年度口径 · Population, total$/]
];
const vital = (name, unit) => [
  [name,unit,/^分省年度 · 人口出生率、死亡率和自然增长率/],
  [name,unit,/^河南统计年鉴分地区表 · 全辖区/],
  [name,unit,/^(2025年度地方公开统计 · 全域常住人口|地方年度发布 · 全辖区 · 常住人口)/],
  [name,unit,/^WDI 年度口径 · (Birth|Death) rate, crude/]
];
const monetaryOutput = [
  ["地区生产总值","亿元",/^分省年度 · 地区生产总值 · 地区生产总值 /],
  ["地区生产总值","亿元",/^主要城市年度 · 国民经济核算 · 地区生产总值 \(当年价格\)/],
  ["地区生产总值","亿元",/^(河南统计年鉴分地区表 · 全辖区|广东统计年鉴分市表 · 全市|江苏统计年鉴市县表 · 全市|浙江统计年鉴分市表 · 全市)/],
  ["地区生产总值","亿元",/^统计年鉴 · 全市（含市辖县） · 地区生产总值（当年价格/],
  ["地区生产总值","亿元",/^(全市；年度重点城市横表；现价总量|地方年度发布 · 全辖区 · 当年价格)/],
  ["地区生产总值（现价本币）","百万新台币",/^國內生產毛額_當期價格/],
  ["地区生产总值（现价美元）","美元",/^WDI 年度口径 · GDP \(current US\$\)/]
];
export const concepts = [
  concept("population","Resident population","常住人口","people","population",populationNote,resident),
  concept("gdp","GDP at current prices","现价地区生产总值","local currency","gdp",gdpNote,monetaryOutput,"money"),
  concept("birth_rate","Crude birth rate","人口出生率","per 1,000","birth_rate",vitalNote,vital("人口出生率","‰")),
  concept("death_rate","Crude death rate","人口死亡率","per 1,000","death_rate",vitalNote,vital("人口死亡率","‰")),
  concept("births","Births","出生人口","people","births",vitalNote,vital("出生人口","万人")),
  concept("deaths","Deaths","死亡人口","people","deaths",vitalNote,vital("死亡人口","万人")),
  concept("real_gdp_growth","Real GDP growth","实际 GDP 增速","%","real_gdp_growth",["Inflation-adjusted annual growth. Statistical agencies use different volume measures and revisions.","扣除价格变动的年度增速。各机构的物量指标与修订规则存在差异。"],[
    ["地区生产总值指数","上年=100",/^分省年度 · 地区生产总值指数 · 地区生产总值指数 /,1,-100],
    ["实际生产总值增长率","%",/^WDI 年度口径 · GDP growth \(annual %\)/]
  ]),
  concept("marriage_registrations","Registered marriages","结婚登记对数","pairs",null,["Registered couples during the year. A proxy per 1,000 year-end residents has a different denominator from an official midyear crude marriage rate.","年度登记结婚对数。按年末人口折算的每千人登记量与使用年中人口的官方粗结婚率分母不同。"],[
    ["结婚登记","万对",/^分省年度 · 婚姻服务 · 结婚登记 /]
  ]),
  concept("metro_km","Urban rail operating length","城市轨道交通运营里程","km",null,["Chinese provinces report operating route kilometres aggregated across their urban rail systems. Ridership and track length are separate measures.","中国分省数据汇总辖区内城市轨道交通运营线路长度；客运量、轨道延展长度各有独立口径。"],[
    ["轨道交通运营里程","公里",/^分省年度 · 城市公共交通 · 轨道交通运营里程 /]
  ]),
  concept("urban_area_km2","Built-up urban area","建成区面积","km²",null,["No reviewed matching urban-footprint series in the bundled releases. Administrative land area and floor area have different boundaries.","随附数据暂无口径匹配的建成区面积。行政土地面积和建筑面积采用不同范围。"]),
  concept("net_migration","Net migration","净迁移人数","people","net_migration",migrationNote),
  concept("net_international_migration","Net international migration","国际净迁移人数","people","net_international_migration",migrationNote)
];

export function comparisonMeasureUS(id){return concepts.find(v=>v.us===id)?.id||"us_"+id}
export function comparisonMeasureCN(world,g,raw,id){return concepts.find(v=>binding(world,g,v,raw)?.nativeId===id)?.id||id}

const conversions = {
  "亿元":["CNY",1e8],"万元":["CNY",1e4],"元":["CNY",1],"元/人":["CNY/person",1],
  "美元":["USD",1],"千美元":["USD",1e3],"万美元":["USD",1e4],"百万美元":["USD",1e6],"亿美元":["USD",1e8],
  "百万新台币":["TWD",1e6],"亿新台币":["TWD",1e8],"十亿新台币":["TWD",1e9],
  "百万港元":["HKD",1e6],"港元":["HKD",1],"百万澳门元":["MOP",1e6],"澳门元":["MOP",1],
  "人":["people",1],"万人":["people",1e4],"千人":["people",1e3],"万对":["pairs",1e4],"公里":["km",1],
  "平方公里":["km²",1],"平方米":["m²",1],"万平方米":["m²",1e4],"‰":["per 1,000",1],"%":["%",1]
};
const lookup = (map, key) => Object.hasOwn(map,key) ? map[key] : undefined;
const browserCache = {url:"", catalog:null, promise:null};
const shards = new Map();

function unitOfCn(m) {
  if (/客运量/.test(m.name) && ["万人","万人次","人次","亿人次"].includes(m.unit))
    return ["passenger journeys",m.unit==="人次"?1:m.unit==="亿人次"?1e8:1e4];
  return lookup(conversions,m.unit) || [m.unit,1];
}
function priceBasis(m, country, unit) {
  if (/^(USD|CNY|TWD|HKD|MOP)(\/|$)/.test(unit)) {
    if (country==="US") return m.id==="real_gdp" ? "chained 2017 USD" :
      m.id==="real_income_pc" ? "real personal income, BEA" : "current";
    if (/連鎖|连锁|不变价|不變價|固定价格|可比价格/.test(m.name+" "+m.basis)) return m.basis;
    return "current";
  }
  if (/index|指数点|上年=100|2021年=100/i.test(unit)) return m.id;
  return "";
}
function usMetric(m) {
  return {id:"us_"+m.id, nativeId:m.id, country:"US", canonical:false, name:m.name,nameZh:chineseText(m.name),
    description:m.description,descriptionZh:chineseText(m.description),unit:m.unit,originalUnit:m.unit,basis:priceBasis(m,"US",m.unit),
    category:m.category,frequency:"annual",caveat:m.scope||"",caveatZh:chineseText(m.scope||"")};
}
function cnMetric(m) {
  const [unit,scale] = unitOfCn(m);
  return {id:m.id,nativeId:m.id,country:"CN",canonical:false,name:m.nameEn||m.name,nameZh:m.name,category:m.category,
    description:m.basis,descriptionZh:m.basis,unit,originalUnit:m.unit,scale,basis:priceBasis(m,"CN",unit),
    caveat:m.basis,caveatZh:m.basis};
}
async function fetchJSON(url, expectedHash) {
  const res=await fetch(url);
  if(!res.ok)throw Error("Unable to read "+url+" (HTTP "+res.status+")");
  if(expectedHash && globalThis.crypto?.subtle){
    const bytes=await res.arrayBuffer();
    const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
    const actual=Array.from(digest,n=>n.toString(16).padStart(2,"0")).join("");
    if(actual!==expectedHash)throw Error("Regional data checksum differs from its release index. Refresh or restore this snapshot.");
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  return res.json();
}
function cnRegion(g) {
  const state=g.level==="province", municipality=!!g.municipality;
  return {...g,id:"CN:"+g.id,nativeId:g.id,name:g.nameEn||g.name,nameZh:g.name,country:"CN",municipality,
    level:state?"state":"city",originalLevel:g.level,
    boundary:state?(municipality?"Province-level municipality":"Provincial-level jurisdiction"):
      g.level==="supplemental"?"Supplemental or historical reporting area; verify jurisdiction and boundaries in each source":"Local reporting jurisdiction; may include counties and rural areas",
    boundaryZh:state?(municipality?"省级直辖市":"省级统计辖区"):
      g.level==="supplemental"?"补充或历史统计地区，各来源的行政层级和边界须单独核实":"地方统计辖区，可能包含所辖县与农村地区"};
}
function usRegion(g) {
  return {...g,nativeId:g.id,id:"US:"+g.id,country:"US",level:g.type,name:titleGeo(g),nameZh:chineseText(titleGeo(g)),
    boundary:g.type==="city"?(g.officialName||"Census place"):g.type==="state"?"State-level jurisdiction":"United States",
    boundaryZh:g.type==="city"?"美国普查地边界":g.type==="state"?"州级辖区":"美国全国"};
}
export async function loadWorldCatalog(options={}) {
  if(!data.catalog)await init();
  const url=new URL(options.chinaIndexUrl || data.chinaIndexUrl || "world-data/china/index.json",document.baseURI).href;
  if(browserCache.url===url && browserCache.catalog===data.catalog && browserCache.promise)return browserCache.promise;
  const catalog=data.catalog;
  const promise=fetchJSON(url).then(china=>{
    const regions=[...Object.values(catalog.geographies).map(usRegion),...china.regions.map(cnRegion)];
    const published=[...concepts,...Object.values(catalog.metrics).map(usMetric),...Object.values(china.metrics).map(cnMetric)];
    let revision=-1,variables,byId;
    function syncUserVariables(){
      if(userSeriesRevision()===revision)return;
      variables=[...published,...getUserVariables()];
      byId=new Map(variables.map(m=>[m.id,m]));
      revision=userSeriesRevision();
    }
    return {regions,regionMap:new Map(regions.map(g=>[g.id,g])),
      get variables(){syncUserVariables();return variables},get variableMap(){syncUserVariables();return byId},
      china,indexUrl:url,us:catalog,releases:{US:data.release.release,CN:china.release}};
  });
  Object.assign(browserCache,{url,catalog,promise});
  try{return await promise}catch(error){if(browserCache.promise===promise)browserCache.promise=null;throw error}
}
async function regionData(world, g) {
  if(g.country==="US")return geoData(g.nativeId);
  const url=new URL(g.shard,world.indexUrl).href;
  const key=world.china.release+" "+url;
  if(!shards.has(key)){
    const promise=fetchJSON(url,g.sha256).then(s=>{
      if(s.region!==g.nativeId || !s.series)throw Error("China region shard does not match "+g.name);
      return s.series;
    }).catch(e=>{shards.delete(key);throw e});
    if(shards.size>=16)shards.delete(shards.keys().next().value);
    shards.set(key,promise);
  }
  return shards.get(key);
}

// The explorer shows every source row, including evidence excluded from annual formulas.
export async function loadChinaSourceRows(world,regionId) {
  const g=world.regionMap.get("CN:"+regionId);
  if(!g)throw Error("Unknown China geography: "+regionId);
  return regionData(world,g);
}

export function chinaAnnualYear(period,basis) {
  if(!/^\d{4}$/.test(period))return null;
  // Some sources label partial-year totals by the year alone.
  const partial=/上半年|下半年|前[一二三1-3]季度|第[一二三四1-4]季度|[一二三四1-4]季度(?:累计|末)|前(?:十[一]?|[一二三四五六七八九]|[1-9]|10|11)个?月|1\s*[至到—–-]\s*(?:[1-9]|10|11)\s*月/;
  if(partial.test(basis))return null;
  if(/年初累计|年内累计/.test(basis)&&!/全年|年末|12月|十二月/.test(basis))return null;
  return Number(period);
}

function matchChina(candidate, series, china) {
  for(const [name,unit,pattern,scale,offset] of candidate.cn) {
    const matches=Object.keys(series).filter(id=>{
      const m=china.metrics[id];
      return m.name===name && m.unit===unit && pattern.test(m.basis);
    }).sort();
    if(matches.length>1)continue; // Ambiguous definition, leave native sources individually accessible.
    if(matches.length===1 && series[matches[0]].some(r=>chinaAnnualYear(r[0],china.metrics[matches[0]].basis)!==null && Number.isFinite(r[1]))) {
      const m=china.metrics[matches[0]];
      return {nativeId:m.id,scale:scale??unitOfCn(m)[1],offset:offset??0,unit:candidate.domain==="money"?unitOfCn(m)[0]:candidate.unit};
    }
  }
  return null;
}
function binding(world, g, v, series) {
  if(v.canonical){
    if(g.country==="CN")return matchChina(v,series,world.china);
    return v.us && lookup(series,v.us)?{nativeId:v.us,scale:1,offset:0,unit:world.us.metrics[v.us].unit}:null;
  }
  if(v.country!==g.country || !lookup(series,v.nativeId))return null;
  return {nativeId:v.nativeId,scale:v.scale??1,offset:0,unit:v.unit};
}
function validate(world,regionId,variableId) {
  const g=world.regionMap.get(regionId);
  if(!g)throw Error("Unknown atlas region: "+regionId);
  if(variableId!==undefined&&!world.variableMap.has(variableId))throw Error("Unknown atlas variable: "+variableId);
  return g;
}
function unavailable(v,g) {
  const text="No matched annual series for "+g.name+" in this release.";
  return {available:false,hasValues:false,unit:v.domain==="money"?(g.country==="US"?"USD":"local currency"):v.unit,
    reason:text,reasonZh:"本版中未找到该地区口径匹配的年度序列。",unavailableReason:text};
}
function metadata(world,g,v,b) {
  const native=(g.country==="US"?world.us.metrics:world.china.metrics)[b.nativeId];
  const sourceDefinition=g.country==="US"?native.description:native.basis;
  const nativeBasis=priceBasis(native,g.country,b.unit);
  return {...v,unit:b.unit,basis:nativeBasis,originalUnit:native.unit,nativeId:b.nativeId,sourceDefinition,
    scale:b.scale,offset:b.offset,regionId:g.id,region:g,level:g.level,country:g.country,
    release:world.releases[g.country],available:true};
}
// All native-to-canonical scale factors are powers of ten. Move the exponent in
// decimal form so, e.g., 145846.8 hundred-million CNY yields an integral amount.
function convert(raw,scale,offset) {
  if(!Number.isFinite(raw))return null;
  if(scale===1&&!offset)return raw;
  const [mantissa,exp="0"]=String(raw).toLowerCase().split("e");
  const exponent=Number(exp)+Math.log10(scale);
  const scaled=Number(mantissa+"e"+exponent);
  const decimals=(mantissa.split(".")[1]||"").length-exponent;
  return offset && decimals>=0 && decimals<=15 ? Number((scaled+offset).toFixed(decimals)) : scaled+offset;
}
function cnRecord(world,m,row) {
  const [period,raw,src,status,id,hash,retrievedAt,olderSnapshot]=row;
  const source=world.china.sources[src]||{};
  const warning=status && status!=="已采集"?status:"";
  const value=convert(raw,m.scale,m.offset);
  const evidence={sourceId:src,sourceName:source.title||source.publisher,sourceUrl:source.url,
    publisher:source.publisher,credit:source.credit,terms:source.terms,catalogue:source.catalogue,
    nativeId:m.nativeId,originalValue:raw,originalUnit:m.originalUnit,sourceDefinition:m.sourceDefinition,
    period:String(period),normalizedUnit:m.unit,scale:m.scale,offset:m.offset,
    sha256:hash,retrievedAt,observationId:id,scope:m.region.boundary,release:m.release,status,olderSnapshot:!!olderSnapshot,regionId:m.regionId};
  return {...evidence,year:chinaAnnualYear(period,m.sourceDefinition),value,
    reason:value===null?(warning||"Missing in source"):"",note:warning,evidence};
}
function usRecord(world,g,m,s,i) {
  const [year,raw]=s.points[i],native=world.us.metrics[m.nativeId],source=world.us.sources[native.source];
  const note=observationNote(native,s,year,raw),receipt=s.privateReceipts?.[year];
  const evidence={sourceId:native.source,sourceName:source.name,sourceUrl:observationURL(native,year,s,world.us.geographies[g.nativeId]),
    nativeId:m.nativeId,originalUnit:native.unit,originalValue:raw,year,scope:g.boundary,sourceDefinition:native.description,
    release:native.private?null:m.release,regionId:g.id,moe:s.moe?.[i],ci95:s.ci95?.[i],sha256:receipt?.sha256,retrievedAt:receipt?.retrievedAt};
  return {...evidence,period:String(year),year,value:raw,reason:raw===null?note:"",note,evidence};
}
function collapse(rows) {
  const periods=new Map();
  for(const r of rows){
    if(!periods.has(r.period))periods.set(r.period,[]);
    periods.get(r.period).push(r);
  }
  return [...periods.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,group])=>{
    const first=group[0];
    if(group.length===1)return first;
    const additionalEvidence=group.slice(1).map(x=>x.evidence);
    const evidence={...first.evidence,additionalEvidence};
    if(group.some(r=>r.value!==first.value))return {...first,value:null,reason:"Conflicting source observations for this period",evidence,additionalEvidence};
    return {...first,evidence,additionalEvidence};
  });
}
function getSeries(world,g,v,raw) {
  if(v.userDefined){
    const series=getUserSeries(g.id,v.id,world);
    if(series)return series;
    throw Error("The imported indicator was removed. Choose a current input.");
  }
  const b=binding(world,g,v,raw);
  if(!b)return {...v,...unavailable(v,g),country:g.country,region:g,regionId:g.id,release:world.releases[g.country],records:[],observations:[],points:[]};
  const m=metadata(world,g,v,b), s=raw[b.nativeId];
  const records=g.country==="CN"?collapse(s.map(r=>cnRecord(world,m,r))):s.points.map((_,i)=>usRecord(world,g,m,s,i));
  const observations=records.filter(r=>r.year!==null).map(r=>
    r.status==="原表合计不符" || r.additionalEvidence?.some(e=>e.status==="原表合计不符")
      ? {...r,value:null,reason:"The source totals do not reconcile (原表合计不符)."} : r);
  return {...m,hasValues:records.some(r=>Number.isFinite(r.value)),annualCount:observations.length,records,observations,
    firstPeriod:records[0]?.period,lastPeriod:records.at(-1)?.period,periodCount:records.length,points:observations.map(r=>[r.year,r.value])};
}
export async function loadWorldSeries(regionId,variableId,options={}) {
  const world=await loadWorldCatalog(options),g=validate(world,regionId,variableId);
  const v=world.variableMap.get(variableId);
  return getSeries(world,g,v,v.userDefined?{}:await regionData(world,g));
}
export async function loadRegionVariables(regionId,variableIds,options={}) {
  const world=await loadWorldCatalog(options),g=validate(world,regionId);
  const raw=variableIds.every(id=>world.variableMap.get(id)?.userDefined)?{}:await regionData(world,g);
  const entries=variableIds.map(id=>{validate(world,regionId,id);return [id,getSeries(world,g,world.variableMap.get(id),raw)]});
  return Object.fromEntries(entries);
}
export async function listRegionVariables(regionId,options={}) {
  const world=await loadWorldCatalog(options),g=validate(world,regionId),raw=await regionData(world,g);
  const nativeIds=Object.keys(raw).map(id=>g.country==="US"?"us_"+id:id);
  const out=[];
  for(const v of [...concepts,...nativeIds.map(id=>world.variableMap.get(id)).filter(Boolean)]){
    const b=binding(world,g,v,raw);
    if(!b)continue;
    const s=raw[b.nativeId],rows=g.country==="CN"?s:s.points;
    const periods=[...new Set(rows.map(r=>String(r[0])))].sort();
    const m=metadata(world,g,v,b);
    const years=periods.map(p=>g.country==="CN"?chinaAnnualYear(p,m.sourceDefinition):Number(p)).filter(Number.isInteger);
    out.push({...m,hasValues:rows.some(r=>Number.isFinite(r[1])),firstPeriod:periods[0],
      lastPeriod:periods.at(-1),periodCount:periods.length,years,annualCount:years.length,
      annualNumericCount:g.country==="CN"?getSeries(world,g,v,raw).observations.filter(row=>Number.isFinite(row.value)).length:rows.filter(row=>Number.isFinite(row[1])).length});
  }
  for(const v of world.variables.filter(x=>x.userDefined)){
    const u=getUserSeries(g.id,v.id,world);
    if(u?.available)out.push({...v,region:g,regionId:g.id,country:g.country,available:true,hasValues:u.hasValues,
      firstPeriod:u.firstPeriod,lastPeriod:u.lastPeriod,periodCount:u.periodCount,annualCount:u.annualCount,annualNumericCount:u.observations.filter(r=>Number.isFinite(r.value)).length,years:u.observations.map(r=>r.year)});
  }
  return out;
}

function judgment(level, reason, reasonZh) {return {level,allowed:level!=="incompatible",reason,reasonZh};}
function assess(groups,keys,allowMixedLevels=false) {
  const flat=groups.flat();
  if(!flat.length)return judgment("incompatible","Select regions and an indicator.","请选择地区和指标。");
  if(flat.some(s=>!s?.available||!s.annualCount||!s.observations.some(r=>Number.isFinite(r.value))))
    return judgment("incompatible","One or more inputs have no matched annual observations at the selected geography.","部分输入在所选地区缺少口径匹配的年度观测。");
  const incompatibleUnits=keys ? !Array.isArray(keys) || keys.length!==groups[0].length || keys.some(k=>typeof k!=="string"||!k) || new Set(keys).size>1 :
    groups.some(series=>new Set(series.map(s=>s.unit+"|"+(s.basis||""))).size>1);
  if(incompatibleUnits)return judgment("incompatible","Output units, currency or price bases differ. Read each series in its own unit; a shared level or numeric difference would be misleading.",
    "结果的单位、币种或价格基期不同。可分别查看本地单位的序列；不可直接比较水平或差值。");
  const regions=[...new Map(flat.map(s=>[s.regionId,s.region])).values()];
  if(!allowMixedLevels && new Set(regions.map(g=>g.level)).size>1 && !(regions.every(g=>g.level==="city"||g.municipality))){
    return judgment("incompatible","The selected jurisdictions have different administrative levels.","所选地区的行政层级不同。");
  }
  const customGroups=groups.filter(series=>series.some(s=>s.userDefined));
  if(customGroups.length){
    const definitionMismatch=customGroups.some(series=>new Set(series.flatMap(s=>s.observations
      .filter(r=>Number.isFinite(r.value)).map(r=>r.sourceDefinition.trim()))).size>1);
    if(definitionMismatch && regions.length>1)return judgment("incompatible","User-provided input definitions differ between observations. Verify and align the definitions before comparing on a shared scale.",
      "各观测所附自有输入定义不同，请核实并统一口径后再按同一标尺对比。");
    return judgment("qualified","User-provided inputs require verification of definitions, boundaries, reference dates and denominators. For currency conversions check the quotation direction, year and price basis.",
      "自有输入须核实定义、空间边界、参考期及分母。货币换算还须核对汇率方向、年份和价格基准。");
  }
  if(new Set(regions.map(g=>g.country)).size>1){
    const notes=[...new Map(flat.filter(s=>s.canonical).map(s=>[s.caveat,[s.caveat,s.caveatZh]])).values()];
    return judgment("qualified","Administrative boundaries and statistical methods differ. "+notes.map(n=>n[0]).join(" "),
      "行政边界与统计方法有差异。"+notes.map(n=>n[1]).join(""));
  }
  if(regions.length>1&&regions.some(g=>g.originalLevel==="supplemental"||(!allowMixedLevels&&g.level!==regions[0].level)))
    return judgment("qualified","Supplemental, historical and municipality reporting areas may have different boundaries. Check the source jurisdiction at each date.",
      "补充、历史及直辖市统计地区的边界可能不同，请逐年核对来源所用辖区。");
  if(groups.some(series=>new Set(series.map(s=>s.nativeId)).size>1)){
    return judgment("qualified","The common concept is drawn from different source definitions. Inspect the underlying series and observation dates.","同一概念对应不同来源定义，请核对原始序列和观测日期。");
  }
  if(allowMixedLevels&&new Set(regions.map(g=>g.level)).size>1)
    return judgment("qualified","The source measure and units match across these reporting areas.","各辖区所用来源指标及单位一致。");
  return judgment("aligned","Same indicator definition and geographic level. Compare common years with reported data.","指标定义与地理层级匹配，请按共同有值年份比较。");
}
export function compareWorldSeries(series) {
  if(new Set(series.map(s=>s.id)).size>1)return judgment("incompatible","Choose the same indicator or formula across regions.","请选择相同指标或对各地区应用同一公式。");
  const result=assess([series]);
  if(!result.allowed)return result;
  const years=series.map(s=>new Set(s.observations.filter(r=>Number.isFinite(r.value)).map(r=>r.year)));
  const commonYears=[...years[0]].filter(year=>years.every(set=>set.has(year)));
  if(!commonYears.length)return judgment("incompatible","The selected series have no common year with a reported value.","所选序列没有共同有值年份。");
  return {...result,commonYears};
}
export async function compareWorldInputs(regionIds,variableIds,unitKeys,options={}) {
  const all=await Promise.all(regionIds.map(id=>loadRegionVariables(id,variableIds,options)));
  return compareWorldResults(all,variableIds,unitKeys,options.rows);
}

// Reuse the same source records that were actually evaluated. Apply the date filter
// to output rows before calling, so lags and sparse series count their real overlap.
export function compareWorldResults(fieldsByRegion,variableIds,unitKeys,rowsByRegion,{allowMixedLevels=false}={}) {
  const result=assess(variableIds.map(id=>fieldsByRegion.map(fields=>fields[id])),unitKeys,allowMixedLevels);
  if(!result.allowed||!rowsByRegion)return result;
  if(!rowsByRegion.length)return judgment("incompatible","No evaluated observations.","暂无计算结果。");
  const periods=rowsByRegion.map(rows=>new Set(rows.filter(r=>Number.isFinite(r.value)).map(r=>r.year)));
  const commonYears=[...periods[0]].filter(y=>periods.every(p=>p.has(y))).sort((a,b)=>a-b);
  return commonYears.length?{...result,commonYears}:judgment("incompatible","There is no common year with a numeric formula result in the selected period.",
    "所选时段内没有各地区计算结果均有数值的共同年份。");
}
