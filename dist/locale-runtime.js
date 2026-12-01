const key="civic-atlas.language";
const canonical=value=>/^zh(?:-|$)/i.test(value||"")?"zh-CN":/^en(?:-|$)/i.test(value||"")?"en":null;
function initialLocale(){
  const explicit=canonical(new URLSearchParams(globalThis.location?.search).get("lang"));
  if(explicit)return explicit;
  try{const saved=canonical(globalThis.localStorage?.getItem(key));if(saved)return saved}catch{}
  return canonical(globalThis.navigator?.language)||"en";
}
let active=initialLocale();
export const language=()=>active;
export const isChinese=()=>active==="zh-CN";
export const t=(english,chinese)=>isChinese()?chinese:english;
export function selectLanguage(value){
  active=canonical(value)||"en";
  try{localStorage.setItem(key,active)}catch{}
  const url=new URL(location.href);
  url.searchParams.set("lang",active);
  history.replaceState(history.state,"",url);
}
