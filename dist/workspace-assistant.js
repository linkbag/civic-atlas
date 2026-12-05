import {data} from "./data.js";
import {normalize} from "./geography.js";
import {formulaInputs} from "./formula-engine.js";
import {regionTerms,searchMeasures,searchRegions,catalogSearch,readAtlasSeries,runAtlasCalculation} from "./atlas-query.js";
import {t} from "./locale-runtime.js";

export function currentScope(world,hash=location.hash) {
  const raw=hash.replace(/^#/,"").split("?")[0].split("/");
  const [page="",first="",second="",third="",fourth=""]=raw.map(v=>{try{return decodeURIComponent(v)}catch{return ""}});
  let regions=[],indicator="",period="",view="us";
  const pick=id=>globalThis.document?.querySelector?.("#"+id)?.value||"";
  if(page==="projects")return {view:"world",page,label:t("Research projects","研究项目"),regions:[],chinaRelease:world.china.release};
  if(page==="regions")return {...(data.compareContext||{view:"world",page:"regions",label:t("Compare regions","地区比较"),regions:[]}),chinaRelease:world.china.release};
  if(page==="lab"){
    const s=data.studioContext;
    return {view:"studio",page,label:t("Formula Studio","公式工作台"),regions:[],...s,chinaRelease:world.china.release};
  }
  if(page.startsWith("china")){
    view="china";if(world.regionMap.has("CN:"+first))regions=["CN:"+first];
    indicator=pick("cn-indicator")||second;if(!world.variableMap.has(indicator))indicator="";
  }else if(!page||page==="world"){view="world"}
  else{
    const id=page==="profile"?first:page==="indicator"?second:"";
    if(world.regionMap.has("US:"+id))regions=["US:"+id];
    if(page==="indicator"&&world.variableMap.has("us_"+first))indicator="us_"+first;
    if(page==="profile"&&pick("profileMetric"))indicator="us_"+pick("profileMetric");
    if(page==="compare"){regions=[pick("compA")||second||"state:06",pick("compB")||third||"state:48"].map(id=>"US:"+id).filter(id=>world.regionMap.has(id));indicator="us_"+(pick("compMetric")||first||"household_income");period=pick("compYear")||fourth}
    if(page==="pulse"&&data.pulseScope){regions=["US:"+data.pulseScope.geo];indicator=data.pulseScope.metric;period=data.pulseScope.period}
  }
  const titles={world:t("World overview","世界概览"),us:t("United States","美国"),china:t("China","中国")};
  return {view,page,label:titles[view],regions,indicator,period,chinaRelease:world.china.release};
}

const geoIndex=new WeakMap();
function mentions(world,text){
  if(!geoIndex.has(world))geoIndex.set(world,world.regions.flatMap(g=>regionTerms(g).filter(n=>n.length>=2)
    .map(term=>({id:g.id,term}))).sort((a,b)=>b.term.length-a.term.length));
  const q=" "+normalize(text)+" ",hits=[],ambiguous=[];
  let rest=q;
  const abbreviations=new Set((text.match(/\b[A-Z]{2}\b/g)||[]).map(x=>x.toLowerCase()));
  for(const {id,term} of geoIndex.get(world)){
    if(term.length<3 && /^[a-z]+$/.test(term)&&!abbreviations.has(term))continue;
    const termWithBounds=/[\u3400-\u9fff]/.test(term)?term:" "+term+" ";
    if(!rest.includes(termWithBounds))continue;
    const matches=searchRegions(world,term,"",8).filter(g=>regionTerms(g).includes(term));
    if(matches.length>1){ambiguous.push(...matches);rest=rest.replace(termWithBounds," ");continue}
    if(!hits.includes(id))hits.push(id);
    rest=rest.replace(termWithBounds," ");
  }
  return {hits:hits.slice(0,8),ambiguous:[...new Map(ambiguous.map(g=>[g.id,g])).values()]};
}
const examples=[
  [/gdp per (?:unit|square|km)|单位(?:建成区|城市)面积产出/i,"gdp / urban_area_km2"],
  [/real gdp growth|实际.*(?:gdp|生产总值).*增长/i,"real_gdp_growth"],
  [/metro (?:system )?density|rail density|轨道交通密度|地铁密度/i,"metro_km / urban_area_km2"],
  [/natural increase|自然增长率/i,"birth_rate - death_rate"],
  [/gdp per (?:capita|resident)|人均(?:地区生产总值|gdp)/i,"gdp / population"],
  [/population growth|人口增长率/i,"pct_change(population, 1)"],
  [/birth rate|出生率/i,"birth_rate"],[/death rate|死亡率/i,"death_rate"],
  [/population|人口/i,"population"],[/\bgdp\b|地区生产总值/i,"gdp"]
];
const regionList=gs=>({kind:"directory",name:"regions",matches:gs.map(g=>({id:g.id,name:g.name,nameZh:g.nameZh,atlasUrl:g.country==="CN"?"#china/"+encodeURIComponent(g.nativeId):"#profile/"+encodeURIComponent(g.nativeId)}))});
export async function answerAtlas(world,question,scope,previous={},options={}){
  const q=question.trim(),target=mentions(world,q);
  if(target.ambiguous.length&&!options.regions)return {...regionList(target.ambiguous),message:t("Choose the intended jurisdiction.","请选择具体统计辖区。")};
  const regions=options.regions|| (target.hits.length?target.hits:scope.regions?.length?scope.regions:previous.regions||[]);
  const country=regions.length?([...new Set(regions.map(id=>id.split(":")[0]))].length===1?regions[0].split(":")[0]:""):scope.view==="us"?"US":scope.view==="china"?"CN":"";
  if(/^(?:sources?|数据来源|来源)(?:\s|[：:]|$)/i.test(q)){
    const query=q.replace(/^(sources?|数据来源|来源)[\s：:]*/i,"");return catalogSearch(world,{kind:"sources",query,country});
  }
  if(/^(?:regions?|地区)(?:\s|[：:]|$)/i.test(q)){
    return regionList(searchRegions(world,q.replace(/^(regions?|地区)[\s：:]*/i,""),"",16));
  }
  const catalog=/^(?:inputs?|indicators?|指标)(?:\s|[：:]|$)/i.test(q);
  const query=catalog?q.replace(/^(inputs?|indicators?|指标)[\s：:]*/i,""):q;
  const current=/this (?:selection|formula|region|series)|current (?:formula|selection)|当前|本公式/i.test(q);
  const literal=q.match(/\x60([^\x60]+)\x60/)?.[1]||q.split(/\s+for\s+|\s+in\s+/i)[0].trim();
  let entered="";
  if(!catalog){try{const ids=formulaInputs(literal);if(ids.length&&ids.every(id=>world.variableMap.has(id)))entered=literal}catch{}}
  let expr=options.expression||entered||(!catalog&&examples.find(([re])=>re.test(q))?.[1]);
  if(!target.hits.length && !options.regions && /\b(?:in|for)\s+[A-Z][a-z]/.test(q) && !/\b(?:this|selected|current|these|the)\b/i.test(q))
    return {kind:"directory",name:"regions",matches:[],message:t("That region name has no exact match. Search for a region or include its full jurisdiction.","地区名称未匹配。请检索地区或输入完整辖区名称。")};
  if(!expr&&current)expr=scope.expression||scope.indicator||(regions.length?"population":null);
  if(!expr&&!catalog&&world.variableMap.has(query))expr=query;
  if(!expr&&!catalog&&target.hits.length&&previous.expression)expr=previous.expression;
  if(expr&&regions.length){
    const requestedYears=q.match(/(?:19|20)\d{2}(?:-Q[1-4]|-(?:0[1-9]|1[012]))?/g)||[];
    if(scope.page==="pulse"&&data.pulseScope?.metric===expr&&current){
      const m=data.pulseScope,wanted=requestedYears.length?requestedYears:[m.period];
      const points=m.points.filter(([period])=>wanted.some(p=>period===p||period.startsWith(p+"-")));
      return {kind:"series",name:m.name,unit:m.unit,frequency:m.frequency,regions,scope:"published",release:data.release.release,
        observations:points.map(([period,value])=>({period,value,place:m.place,sourceUrl:m.sourceUrl,gap:value==null?m.gaps[period]||t("Source gap","来源缺失"):""})),
        sourceUrl:m.sourceUrl,atlasUrl:"#pulse/"+encodeURIComponent(m.geo)+"/"+encodeURIComponent(m.metric)};
    }
    const inputIds=formulaInputs(expr);
    if(!options.annual&&inputIds.length===1&&expr===inputIds[0]&&regions.length===1&&scope.view!=="studio"){
      const years=requestedYears.length?requestedYears:scope.period?[scope.period]:null;
      const result=await readAtlasSeries(world,{region_id:regions[0],indicator_id:expr,periods:years||undefined});
      return {...result,regions,expression:expr};
    }
    return runAtlasCalculation(world,{regions,expression:expr,from:requestedYears[0]||scope.from||(scope.page==="compare"?scope.period:"")||"",to:requestedYears.at(-1)||scope.to||(scope.page==="compare"?scope.period:"")||"",common:(scope.view==="studio"||scope.page==="regions")&&!!scope.common,name:current?scope.name||"":""});
  }
  if(expr)return {kind:"directory",name:"regions",matches:[],expression:expr,message:t("Include a region name or open a regional profile to calculate this measure.","请输入地区名称，或打开地区页面后计算该指标。")};
  if(!catalog&&target.hits.length&&normalize(q)===normalize(world.regionMap.get(target.hits[0]).name))return regionList(target.hits.map(id=>world.regionMap.get(id)));
  const results=await catalogSearch(world,{kind:"indicators",query,country,region_id:regions.length===1?regions[0]:""});
  const places=searchRegions(world,query,"",7);
  if(!catalog&&places.length&&!results.matches.length)return regionList(places);
  if(!results.matches.length)results.message=t("No matching measures. Try an indicator name, a region, or “sources”.","未找到匹配指标。可输入指标名、地区或“来源”。");
  return {...results,regions};
}
