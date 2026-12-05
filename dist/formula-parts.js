import {formulaTokens} from "./formula-engine.js";
import {searchMeasures} from "./atlas-query.js";
import {normalize} from "./geography.js";

export const arithmetic=[
  ["+","+","Add","加"],["-","−","Subtract","减"],["*","×","Multiply","乘"],["/","÷","Divide","除"]
];
export const transforms=[
  ["lag","Previous value","滞后值",["1"]],
  ["change","Change over time","增减量",["1"]],
  ["pct_change","Percentage change","百分比变化",["1"]],
  ["moving_avg","Moving average","移动平均",["3"]],
  ["rolling_corr","Rolling correlation","滚动相关系数",["","5"]],
  ["convolve","Weighted history","历史加权值",["0.5","0.3","0.2"]],
  ["percent","Express as percent","转换为百分比",[]],
  ["permille","Express per 1,000","转换为千分比",[]],
  ["share","Express as a fraction","转换为比例",[]],
  ["to_km","Convert to kilometres","换算为千米",[]],
  ["to_miles","Convert to miles","换算为英里",[]],
  ["to_km2","Convert to square kilometres","换算为平方千米",[]],
  ["to_mi2","Convert to square miles","换算为平方英里",[]]
];
const operators=new Set(arithmetic.map(([key])=>key));
const literal=s=>/^[\d.]/.test(s);
const hole=at=>({kind:"hole",text:"",start:at,end:at});

export function formulaParts(expression){
  const tokens=formulaTokens(expression),parts=[];
  let needsValue=true,depth=0;
  for(let i=0;i<tokens.length;i++){
    const token=tokens[i],next=tokens[i+1],text=token.text,start=token.at;
    if(needsValue&&(text===")"||text===","))parts.push(hole(start));
    if(needsValue&&(text==="+"||text==="-")&&next&&literal(next.text)){
      parts.push({kind:"number",text:text+next.text,start,end:next.at+next.text.length});
      i++;needsValue=false;continue;
    }
    const kind=operators.has(text)?needsValue?"sign":"operator":text==="("?"open":text===")"?"close":text===","?"comma":
      literal(text)?"number":next?.text==="("?"function":"measure";
    parts.push({kind,text,start,end:start+text.length});
    if(kind==="open")depth++;
    if(kind==="close")depth--;
    needsValue=["open","comma","operator","sign"].includes(kind);
  }
  if(needsValue)parts.push(hole(expression.length));
  return {parts,depth,holes:parts.filter(p=>p.kind==="hole")};
}

export function functionCall(expression,part){
  const tokens=formulaTokens(expression).filter(t=>t.at>=part.end);
  if(tokens[0]?.text!=="(")return null;
  let depth=0,firstEnd=null;
  for(const token of tokens){
    if(token.text==="(")depth++;
    else if(token.text===")"){
      depth--;
      if(depth===0)return {start:part.start,end:token.at+1,first:expression.slice(tokens[0].at+1,firstEnd??token.at).trim()};
    }else if(token.text===","&&depth===1&&firstEnd===null)firstEnd=token.at;
  }
  return null;
}

export function makeFunction(key,first){
  const spec=transforms.find(f=>f[0]===key);
  if(!spec)throw Error("Unknown formula function.");
  return key+"("+[first,...spec[3]].join(", ")+")";
}

const aliases={
  gdp:["gross domestic product","gross regional product","GDP","经济总量","生产总值"],
  population:["population","residents","inhabitants","人口","居民人数"],
  urban_area_km2:["urban area","built up area","urban footprint","built-up land","city area","城市面积","城区面积","建成区"],
  metro_km:["metro length","subway miles","metro system miles","rail transit length","地铁里程","轨交里程"],
  birth_rate:["birth rate","出生率"],death_rate:["death rate","死亡率"],
  net_migration:["net migration","净迁移"],marriage_registrations:["marriages","登记结婚","婚姻登记"]
};
export function findInputs(variables,query,coverage,filter,total){
  const q=normalize(query);
  if((query.trim()&&!q)||(!coverage&&filter!=="catalog"))return [];
  const matches=searchMeasures(variables,query,"",variables.length,{fullQuery:true});
  const byId=new Map(variables.map(v=>[v.id,v]));
  const preferred=q?Object.entries(aliases).filter(([,words])=>words.some(w=>normalize(w)===q||(q.length>=2&&normalize(w).includes(q)))).map(([id])=>byId.get(id)).filter(Boolean):[];
  const seen=new Set();
  const ranked=[...preferred,...matches].filter(v=>{
    if(seen.has(v.id))return false;
    seen.add(v.id);
    const count=coverage?.get(v.id)||0;
    return !coverage||filter==="catalog"||(filter==="all"?total>0&&count===total:count>0);
  });
  if(!q)ranked.sort((a,b)=>{
    const score=v=>((coverage?.get(v.id)||0)>0?4:0)+(v.canonical?2:v.userDefined?1:0);
    return score(b)-score(a);
  });
  return ranked;
}
