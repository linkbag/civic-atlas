import test from "node:test";
import assert from "node:assert/strict";
import {number,trend} from "../dist/world-ui.js";

test("finite extreme values produce a finite chart and legible units",()=>{
 for(const values of [[-Number.MAX_VALUE,Number.MAX_VALUE],[Number.MIN_VALUE,0],[0,0],[1e300,1.4e300]]){
   const chart=trend([{name:"Test region",rows:values.map((value,i)=>({year:2020+i,value}))}],"people");
   assert.doesNotMatch(chart,/NaN|Infinity/);
   assert.equal(chart.match(/<circle/g).length, values.length);
 }
 const point=trend([{name:"Only year",rows:[{year:2024,value:2.847}]}],"per 1,000",{inspect:true});
 assert.match(point,/data-chart-year="2024" data-chart-region="0" cx="330.5"/);
 assert.match(point,/<text x="330.5" text-anchor="middle" y="171">2024/);
 assert.ok(number(Number.MAX_VALUE).length<20);
});
