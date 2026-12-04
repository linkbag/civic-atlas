import {esc} from "./data.js";
import {t} from "./locale-runtime.js";

let catalog=[],choice=null,storage="";
export function configureProviders(settings,workspace){
 catalog=settings.providers.filter(p=>typeof p.id==="string"&&Array.isArray(p.models));
 storage="civic-atlas.provider."+workspace;
 let prior;try{prior=JSON.parse(localStorage.getItem(storage))}catch{}
 const valid=catalog.find(p=>p.configured&&p.id===prior?.provider&&p.models.includes(prior.model));
 const p=valid||catalog.find(p=>p.configured&&p.id===settings.default);
 choice=p?{provider:p.id,model:valid?prior.model:p.models[0]}:null;
 return Boolean(choice);
}
export function selection(){return choice?{...choice}:{}}
export function providerName(id=choice?.provider){return catalog.find(p=>p.id===id)?.label||(id==="mimo"?"Xiaomi MiMo":id)||""}
export function providerControls(){
 if(!choice)return "";
 return '<div class="model-picker"><label>'+t("AI provider","AI 服务商")+'<select data-model-vendor aria-label="'+t("AI provider","AI 服务商")+'"></select></label><label>'+t("Model","模型")+'<select data-model-id aria-label="'+t("Model","模型")+'"></select></label><small data-model-destination></small></div>';
}
function sync(box){
 const vendor=box.querySelector("[data-model-vendor]"),model=box.querySelector("[data-model-id]");
 const cur=catalog.find(p=>p.id===choice.provider);
 vendor.replaceChildren(...catalog.map(p=>{const o=new Option(p.label+(p.configured?"":t(" · needs key"," · 需配置密钥")),p.id);o.disabled=!p.configured;return o}));
 vendor.value=cur.id;model.replaceChildren(...cur.models.map(m=>new Option(m,m)));model.value=choice.model;
 box.querySelector("[data-model-destination]").textContent=t("Questions and selected evidence go to ","问题和所选证据将发送至 ")+cur.label+t(".","。");
}
export function bindProviders(root){
 const box=root.querySelector(".model-picker");if(!box||!choice)return;
 sync(box);box.onchange=e=>{
   const p=catalog.find(p=>p.configured&&p.id===box.querySelector("[data-model-vendor]").value);
   if(!p)return;
   const model=e.target.hasAttribute("data-model-vendor")?p.models[0]:box.querySelector("[data-model-id]").value;
   if(!p.models.includes(model))return;
   choice={provider:p.id,model};try{localStorage.setItem(storage,JSON.stringify(choice))}catch{}
   for(const node of document.querySelectorAll(".model-picker"))sync(node);
   document.dispatchEvent(new Event("atlas-provider"));
 };
}
export function receiptLabel(run){
 return run.provider?" · "+esc(providerName(run.provider))+(run.model?" / "+esc(run.model):""):"";
}
