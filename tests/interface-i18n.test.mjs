import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {geoScore,normalize} from "../dist/geography.js";
import {chineseText,loadCatalogTerms} from "../dist/localize.js";
const base=new URL("../dist/data/",import.meta.url);
const {release}=JSON.parse(readFileSync(new URL("current.json",base)));
const catalog=JSON.parse(readFileSync(new URL("releases/"+release+"/catalog.json",base)));
loadCatalogTerms(catalog);

test("Search accepts Chinese, English aliases and canonical IDs in either locale",()=>{
 const sf=catalog.geographies["place:0667000"];
 for(const q of ["旧金山","San Francisco","SF","0667000"])assert.ok(geoScore(sf,q,catalog.geographies)>0,q);
 assert.notEqual(normalize("西雅图"),normalize("芝加哥"));
 assert.ok(chineseText(catalog.metrics.household_income.name).includes("收入"));
});
test("Missing values, percentage points and dates retain meaning",()=>{
 assert.equal(chineseText("2020 · incomplete coverage"),"2020 年 · 数据不完整");
 assert.equal(chineseText("↗ +0.3 pp"),"↗ +0.3 个百分点");
 assert.equal(chineseText("—"),"—");
 assert.match(chineseText("Rank 7 of 51 reporting jurisdictions"),/51.*7/);
 assert.match(chineseText("5 with annual values · 8 geographies in selection"),/8.*5/);
});
