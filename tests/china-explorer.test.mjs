import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {readFile} from "node:fs/promises";
import {matchChinaRegions,sortSourceRows,chinaTrendRows,chinaExportRows,localConsoleURL} from "../dist/china-explorer.js";
import {chinaAnnualYear,loadWorldCatalog,loadChinaSourceRows,loadWorldSeries} from "../dist/world-catalog.js";

const initial={document:globalThis.document,fetch:globalThis.fetch},origin="https://test.invalid/";
before(()=>{
 globalThis.document={baseURI:origin};
 globalThis.fetch=async url=>new Response(await readFile(new URL("../dist/"+new URL(url,origin).pathname.slice(1),import.meta.url)));
});
after(()=>Object.assign(globalThis,initial));

test("the explorer coalesces matching records, preserves source precision and exports both evidence trails",async()=>{
 const w=await loadWorldCatalog(),region=w.china.regions.find(r=>r.id==="东莞"),mid="cn_0c6b324047d3eab0",m=w.china.metrics[mid];
 const raw=await loadChinaSourceRows(w,region.id),s=await loadWorldSeries("CN:"+region.id,mid);
 const src=sortSourceRows(raw[mid]).filter(r=>r[0]==="2025"),csv=chinaExportRows(region,m,src,w.china.sources,w.china.release);
 assert.equal(src.length,2);assert(src.every(r=>r[1]===1080.04));assert.equal(new Set(src.map(r=>r[2])).size,2);
 assert.deepEqual(chinaTrendRows(s).filter(r=>r.year===2025),[{year:2025,value:1080.04}]);
 for(const [i,row] of csv.slice(1).entries()){
   const named=Object.fromEntries(row.map((v,j)=>[csv[0][j],v]));
   assert.equal(row.length,csv[0].length);
   assert.equal(named.observation_id,src[i][4]);assert.equal(named.value,src[i][1]);
   assert.equal(named.source_id,src[i][2]);assert.equal(named.source_title,w.china.sources[src[i][2]].title);
   assert.equal(named.release,w.china.release);assert.equal(named.sha256,src[i][5]);
 }
});
test("disagreeing sources, source blanks and flagged source totals remain visible without a plotted annual estimate",async()=>{
 const w=await loadWorldCatalog(),mid="cn_b7b7502c159371a1",s=await loadWorldSeries("CN:临沂",mid),raw=await loadChinaSourceRows(w,"临沂");
 assert.deepEqual(raw[mid].filter(r=>r[0]==="2023").map(r=>r[1]).sort(),[1094.38,1094.4]);
 assert.equal(chinaTrendRows(s).find(r=>r.year===2023).value,null);
 const gap=await loadWorldSeries("CN:广东","birth_rate"),g=gap.observations.find(r=>r.value===null);
 assert(g);assert.equal(chinaTrendRows(gap).find(r=>r.year===g.year).value,null);
 const map=await loadChinaSourceRows(w,"广东"),metric=Object.keys(map).find(id=>map[id].some(r=>r[3]==="原表合计不符"));
 const flagged=map[metric].find(r=>r[3]==="原表合计不符"),series=await loadWorldSeries("CN:广东",metric);
 assert(Number.isFinite(flagged[1]));assert.equal(chinaTrendRows(series).find(r=>r.year===Number(flagged[0])).value,null);
});
test("chronological sorting respects quarter and month end, valid year-only labels require full-year scope",()=>{
 const dates=["2024-Q1","2024-11","2024","2023-12","2024-Q4","2024-12","2024-03","unknown","2024-02"];
 const sorted=sortSourceRows(dates.map(d=>[d]));
 assert.deepEqual(sorted.map(a=>a[0]),["2024","2024-Q4","2024-12","2024-11","2024-Q1","2024-03","2024-02","2023-12","unknown"]);
 for(const basis of ["上半年累计","第2季度","前三季度","1至11月累计","前十一个月","年初累计"])assert.equal(chinaAnnualYear("2024",basis),null,basis);
 for(const basis of ["财政部12月月报，1至12月累计","全年","前四季度","年末常住人口"])assert.equal(chinaAnnualYear("2024",basis),2024,basis);
 assert.equal(chinaAnnualYear("2024-12","全年"),null);
});
test("China region discovery distinguishes similarly named provinces and cities and includes supplementary locations",async()=>{
 const {regions}= (await loadWorldCatalog()).china,ids=(q,l)=>matchChinaRegions(regions,q,l).map(r=>r.id);
 assert.deepEqual(ids("Jilin"),["吉林","吉林市"]);assert.deepEqual(ids("Jilin","province"),["吉林"]);
 assert.deepEqual(ids("Jilin","supplemental"),["吉林市"]);assert.deepEqual(ids(" BEIJING ","city"),["北京"]);
 assert.deepEqual(ids("Sanya"),["三亚"]);assert(!ids("Sanya","target").length);
 assert.deepEqual(ids("Canada"),[]);assert.deepEqual(ids("Shaanxi"),["陕西"]);assert.deepEqual(ids("Shanxi"),["山西"]);
});
test("the native local console only accepts loopback destinations",()=>{
 assert.equal(localConsoleURL("http://127.0.0.1:8896"),"http://127.0.0.1:8896/");
 assert.equal(localConsoleURL("http://[::1]:8896"),"http://[::1]:8896/");
 for(const url of ["javascript:void(0)","https://wrong.example","http://localhost.wrong.example","http://user@localhost:8896"])assert.throws(()=>localConsoleURL(url));
});
