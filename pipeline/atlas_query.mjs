/** Private copilot adapter. Execute the published browser calculator against a pinned local release. */
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import {data,init,loadPrivateCatalog} from "../dist/data.js";
import {loadCatalogTerms} from "../dist/localize.js";
import {loadWorldCatalog} from "../dist/world-catalog.js";
import {catalogSearch,readAtlasSeries,runAtlasCalculation} from "../dist/atlas-query.js";
import {importUserCsv} from "../dist/user-series.js";

async function main(request) {
  const {dataDir,chinaIndex,release,overlay,privateGeos,method,args}=request;
  const base=path.join(dataDir,"releases",release);
  const manifest=JSON.parse(await readFile(path.join(base,"manifest.json"),"utf8"));
  const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
  const cnBytes=await readFile(chinaIndex);
  const cn=JSON.parse(cnBytes);
  if(request.chinaRelease && cn.release!==request.chinaRelease)throw Error("The China release changed. Reload the workspace.");
  const shards=new Map(cn.regions.map(g=>[g.shard,g.sha256]));
  globalThis.document={baseURI:"https://atlas.invalid/"};
  const items=new Map();
  globalThis.localStorage={get length(){return items.size},key:i=>[...items.keys()][i],getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v)};
  globalThis.fetch=async input=>{
    const url=new URL(input,document.baseURI),p=decodeURIComponent(url.pathname);
    if(url.origin!=="https://atlas.invalid")throw Error("Unknown atlas resource.");
    if(p==="/world-data/china/index.json")return new Response(cnBytes);
    if(p==="/api/private/catalog")return Response.json(overlay);
    if(p.startsWith("/api/private/geo/")&&Object.hasOwn(privateGeos,p.slice(17)))return Response.json(privateGeos[p.slice(17)]);
    const prefix="/data/releases/"+release+"/";
    let key,file,hash;
    if(p.startsWith(prefix)){
      key=p.slice(prefix.length);
      if(!/^(catalog\.json|geo\/(?:US|state_\d{2}|place_\d{7})\.json)$/.test(key)||!Object.hasOwn(manifest.sha256,key))throw Error("Unknown release file.");
      file=path.join(base,key);hash=manifest.sha256[key];
    }else{
      key=p.slice("/world-data/china/".length);
      if(!p.startsWith("/world-data/china/")||!/^geo\/[a-f0-9]{64}\.json$/.test(key)||!shards.has(key))throw Error("Unknown regional release file.");
      file=path.join(path.dirname(chinaIndex),key);hash=shards.get(key);
    }
    const bytes=await readFile(file);
    if(digest(bytes)!==hash)throw Error("Regional file failed release verification.");
    return new Response(bytes);
  };
  await init({release});
  if(overlay){data.privateEnabled=true;await loadPrivateCatalog()}
  loadCatalogTerms(data.catalog);
  const world=await loadWorldCatalog();
  for(const csv of request.imports||[])await importUserCsv(csv,world);
  const actions={catalog_search:catalogSearch,read_atlas_series:readAtlasSeries,calculate_indicator:runAtlasCalculation};
  if(!Object.hasOwn(actions,method))throw Error("Unknown analysis tool.");
  return actions[method](world,args);
}
try {
  process.stdin.setEncoding("utf8");let raw="";for await(const chunk of process.stdin)raw+=chunk.toString("utf8");
  const result=await main(JSON.parse(raw));process.stdout.write(JSON.stringify({result}));
}catch(error){process.stdout.write(JSON.stringify({error:error.message}));process.exitCode=1}
