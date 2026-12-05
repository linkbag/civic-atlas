import test from "node:test";
import assert from "node:assert/strict";
import {parseProjectRecipe, projectRecipe} from "../dist/project-transfer.js";

const card={label:"Population",analysis:{expression:"population",from:"2022",to:"2024",common:false,regions:["US:state:06","CN:广东"],releases:{US:"release"},observations:[{value:987}]}};
const doc={id:"local-id",title:"Coasts",question:"多少人？",notes:"Evidence",cards:[card]};

test("a portable project carries definitions and text across origins",()=>{
  const r=projectRecipe(doc);
  assert.equal(r.format,"civic-atlas-project/1");
  assert(!JSON.stringify(r).includes("987"));
  const result=parseProjectRecipe(JSON.stringify(r));
  assert.deepEqual(result.patch,{title:doc.title,question:doc.question,notes:doc.notes});
  assert.deepEqual(result.calculations[0].regions,card.analysis.regions);
  assert.equal("sourceReleases" in result.calculations[0],false);
});
test("import only derives numbers from the requested atlas inputs",()=>{
  const r=projectRecipe(doc);r.indicators[0].observations=[{value:9999}];r.id="foreign";r.notes+=" 字";
  const plan=parseProjectRecipe(JSON.stringify(r));
  assert.equal(plan.patch.notes,r.notes);
  assert.equal("observations" in plan.calculations[0],false);
  assert.equal("id" in plan.patch,false);
});
test("invalid indicator definitions and oversized projects fail before import",()=>{
  for(const bad of [{common:1},{from:"2025"},{regions:[]},{regions:["unrecognized"]},{regions:["CN:广东","CN:广东"]},{expression:""},{label:"x".repeat(121)}]){
    const r=projectRecipe(doc);Object.assign(r.indicators[0],bad);
    assert.throws(()=>parseProjectRecipe(JSON.stringify(r)));
  }
  const many=projectRecipe(doc);many.indicators=Array(25).fill(many.indicators[0]);
  assert.throws(()=>parseProjectRecipe(JSON.stringify(many)));
  assert.throws(()=>parseProjectRecipe("{"));
});
