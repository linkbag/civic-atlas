import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { catalogPhrases, geoSearchTerms, zhGeoName } from "../dist/locale-catalog.js";

const root=new URL("../dist/data/",import.meta.url);
const read=file=>JSON.parse(readFileSync(file,"utf8"));
const current=read(new URL("current.json",root));
const catalog=read(new URL("releases/"+current.release+"/catalog.json",root));
const words=new Map(catalogPhrases(catalog));
const chinese=/\p{Script=Han}/u;

function check(text){
  assert.ok(words.has(text),"Missing catalog translation: "+text);
  if(text!=="%")assert.match(words.get(text),chinese);
}

test("the current annual release has Chinese indicators, definitions, caveats and units",()=>{
  for(const metric of Object.values(catalog.metrics)){
    for(const key of ["name","description","method","scope","caveat","unit","category","frequency"]){
      if(metric[key])check(metric[key]);
    }
  }
});

test("source programs, boundary notes, gaps and uncertainty wording retain a Chinese rendering",()=>{
  for(const source of Object.values(catalog.sources)){
    for(const key of ["name","description","geography","uncertainty","agency","frequency"]){
      if(source[key])check(source[key]);
    }
    for(const note of Object.values(source.footnotes||{}))check(note);
    for(const reason of Object.values(source.missingPeriods||{}))check(reason);
  }
  assert.match(words.get(catalog.metrics.places_diabetes.method),/95%/);
  assert.match(words.get(catalog.sources.acs.uncertainty),/90%/);
  assert.match(words.get(catalog.metrics.unemployment_rate.description),/2025.*10月/);
});

test("all released geographies have local names and state-qualified city labels",()=>{
  for(const g of Object.values(catalog.geographies)){
    assert.match(zhGeoName(g),chinese,g.id);
    assert.ok(geoSearchTerms(g).includes(zhGeoName(g)),g.id);
    if(g.type==="city"){
      check(g.name+", "+g.state);
      check(g.officialName);
    }
  }
  assert.notEqual(words.get("New York"),words.get("New York, NY"));
  for(const g of Object.values(catalog.geographies).filter(geo=>geo.name==="Springfield")){
    assert.ok(geoSearchTerms(g).includes("斯普林菲尔德"));
  }
  assert.ok(geoSearchTerms(catalog.geographies["place:0667000"]).includes("三藩市"));
});

test("updated source definitions stay in their original language pending translation",()=>{
  const copy=structuredClone(catalog);
  copy.metrics.population.description="A different definition published in a later release.";
  assert.equal(new Map(catalogPhrases(copy)).has(copy.metrics.population.description),false);
  assert.equal(copy.metrics.real_gdp.unit,"USD");
  assert.equal(copy.geographies["state:36"].name,"New York");
});
