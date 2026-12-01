import {language,isChinese} from "./locale-runtime.js";
import {catalogPhrases} from "./locale-catalog.js";
import {researchPhrases,researchPatterns} from "./locale-research.js";
import {uiPhrases,uiPatterns} from "./locale-ui.js";

const phrases=new Map([...Object.entries(researchPhrases),...Object.entries(uiPhrases)]);
const patterns=[...researchPatterns,...uiPatterns];
const embedded=new Map();
const originals=new WeakMap();
const attributeNames=["aria-label","title","placeholder","alt"];
const ignored="script,style,textarea,code,pre,[translate=no],.cp-user";
let termExpression;
const cached=new Map();
const escapeRE=s=>s.replace(/[.*+?^{}$()|[\]\\]/g,"\\$&");

export function loadCatalogTerms(raw){
  for(const [en,zh] of catalogPhrases(raw)){
    if(!en||!zh)continue;
    phrases.set(en,zh);
    if(en.length>=3&&en.length<=180&&/[A-Za-z]/.test(en)&&!["years","people","sales","index","units","points","buildings","percent"].includes(en))embedded.set(en,zh);
  }
  for(const key of ["U.S. national series","U.S. state jurisdiction","Census place","United States","National"]){
    if(phrases.has(key))embedded.set(key,phrases.get(key));
  }
  const terms=[...embedded.keys()].sort((a,b)=>b.length-a.length).map(escapeRE);
  termExpression=terms.length?new RegExp("(?<![a-zA-Z0-9_])(?:"+terms.join("|")+")(?![a-zA-Z0-9_])","g"):null;
  cached.clear();
}
export function chineseText(input){
  const text=String(input??"");
  if(!text||!/[a-zA-Z]/.test(text))return text;
  if(phrases.has(text))return phrases.get(text);
  if(cached.has(text))return cached.get(text);
  let translated=text;
  for(const [test,replace] of patterns){
    test.lastIndex=0;
    if(test.test(text)){test.lastIndex=0;translated=text.replace(test,replace);break}
  }
  if(translated===text && text.includes(" · ")){
    translated=text.split(" · ").map(s=>chineseText(s)).join(" · ");
  }else if(termExpression){
    translated=translated.replace(termExpression,en=>embedded.get(en));
  }
  if(cached.size>12000)cached.clear();
  cached.set(text,translated);
  return translated;
}
function renderValue(node,key,current,set){
  if(!current?.trim())return;
  let properties=originals.get(node);
  if(!properties){properties={};originals.set(node,properties)}
  let record=properties[key];
  if(!record||record.shown!==current)record={original:current,shown:current};
  const text=record.original;
  const next=isChinese()?text.replace(/^(\s*)([\s\S]*?)(\s*)$/,(_,before,s,after)=>before+chineseText(s)+after):text;
  record.shown=next;
  properties[key]=record;
  if(next!==current)set(next);
}
function applyTo(node){
  if(node.nodeType===Node.TEXT_NODE){
    if(node.parentElement&&!node.parentElement.closest(ignored))renderValue(node,"text",node.data,v=>node.data=v);
  }else if(node.nodeType===Node.ELEMENT_NODE&&!node.closest(ignored)){
    for(const key of attributeNames)if(node.hasAttribute(key))renderValue(node,key,node.getAttribute(key),v=>node.setAttribute(key,v));
  }
}
function subtree(root){
  if(!root?.isConnected)return;
  if(root.nodeType===Node.ELEMENT_NODE&&root.closest(ignored))return;
  applyTo(root);
  if(!root.firstChild)return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
  while(walker.nextNode())applyTo(walker.currentNode);
}
let lastLanguage=language();
export function localizeScreen(){
  document.documentElement.lang=language();
  if(isChinese()||lastLanguage==="zh-CN")subtree(document.body);
  lastLanguage=language();
  document.title=(document.querySelector("#main h1")?.textContent||"Civic Atlas")+" · "+(isChinese()?"美国公共数据观察站":"Civic Atlas");
}
export function watchLanguage(){
  document.documentElement.lang=language();
  const observer=new MutationObserver(records=>{
    if(!isChinese())return;
    const roots=new Set();
    for(const item of records){
      if(item.type==="childList")for(const node of item.addedNodes)roots.add(node);
      else applyTo(item.target);
    }
    for(const node of roots)if(!roots.has(node.parentNode))subtree(node);
  });
  observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:attributeNames});
  if(isChinese())subtree(document.body);
}
