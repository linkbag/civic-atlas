import {esc} from "./data.js";
import {t,language} from "./locale-runtime.js";

export {esc,t};
export const number = v=>v==null||!Number.isFinite(v)?"—":new Intl.NumberFormat(language(),{
 notation:Math.abs(v)>=1e18||(v!==0&&Math.abs(v)<1e-5)?"scientific":"standard",maximumSignificantDigits:7
}).format(v);
export const option=(key,label,selected)=>'<option value="'+esc(key)+'"'+(key===selected?' selected':'')+'>'+esc(label)+'</option>';
export const sourceLink=(url,label)=>/^https?:\/\//i.test(url||"")?'<a class="world-source" rel="noreferrer" target="_blank" href="'+esc(url)+'">'+esc(label||t("Source","来源"))+' ↗</a>':esc(label||"");
export function download(filename,rows){
 const cell=v=>{
   let s=String(v??"");if(typeof v==="string"&&/^\s*[=+\-@\t\r]/.test(s))s="'"+s;
   return '"'+s.replaceAll('"','""')+'"';
 };
 const blob=new Blob(["\uFEFF"+rows.map(row=>row.map(cell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export const colors=["#15644f","#aa592b","#4e6f9b","#914f76","#71602e","#2b8594","#6759a3","#854852"];
export function trend(series,unit,options={}){
 const rows=series.flatMap(s=>s.rows.filter(p=>Number.isFinite(p.value)));
 if(!rows.length)return '<p class="world-empty">'+t("No observations in this selection.","此选项没有观测值。")+'</p>';
 const years=options.years||[...new Set(series.flatMap(s=>s.rows.map(p=>p.year)))].sort((a,b)=>Number(a)-Number(b)),vals=rows.map(r=>r.value);
 const [lo,hi]=options.domain||[Math.min(...vals),Math.max(...vals)],scale=Math.max(Math.abs(lo),Math.abs(hi))||1;
 const low=lo/scale,high=hi/scale,pad=low===high ? 0.04 : (high-low)*0.08;
 const y=v=>148-(v/scale-low+pad)/(high-low+2*pad)*127,x=v=>years.length===1?330.5:78+(Number(v)-Number(years[0]))/(Number(years.at(-1))-Number(years[0]))*505;
 const tickFormat=new Intl.NumberFormat(language(),scale>=1e18||scale<1e-5?{notation:"scientific",maximumFractionDigits:2}:{notation:"compact",maximumFractionDigits:2});
 const lines=[lo,...(lo===hi?[]:[((high+low)/2)*scale,hi])].map(v=>'<path d="M76 '+y(v)+'h510" stroke="#dee5df"/><text x="68" y="'+(y(v)+4)+'" text-anchor="end">'+esc(tickFormat.format(v))+'</text>').join("");
 const ink=i=>colors[(i+(options.offset||0))%colors.length];
 const strokes=["","7 3","2 3","9 3 2 3","5 3","12 3","3 2 7 2","2 2"];
 const dash=i=>options.patterns?strokes[(i+(options.offset||0))%strokes.length]:"";
 const plots=series.map((s,i)=>{let prev=null,d="",dots="";for(const p of s.rows){if(!Number.isFinite(p.value)){prev=null;continue}const xx=x(p.year),yy=y(p.value);d+=(prev!==null&&Number(p.year)===prev+1?"L":"M")+xx+" "+yy+" ";prev=Number(p.year);dots+='<circle '+(options.inspect?'data-chart-year="'+p.year+'" data-chart-region="'+(i+(options.offset||0))+'" ':'')+'cx="'+xx+'" cy="'+yy+'" r="2.8"><title>'+esc(s.name+" · "+p.year+" · "+number(p.value))+'</title></circle>'}
 return '<g fill="'+ink(i)+'"><path d="'+d+'" stroke="'+ink(i)+'" stroke-width="2.4" stroke-dasharray="'+dash(i)+'" fill="none"/>'+dots+'</g>'}).join("");
 return (options.legend===false?"":'<div class="world-legend">'+series.map((s,i)=>'<span>'+(options.patterns?'<svg width="24" height="10" aria-hidden="true"><path d="M0 5h24" stroke="'+ink(i)+'" stroke-width="3" stroke-dasharray="'+dash(i)+'"/></svg>':'<i style="background:'+ink(i)+'"></i>')+esc(s.name)+'</span>').join("")+'</div>')+'<svg class="world-chart" viewBox="0 0 620 180" role="img" aria-label="'+esc(t("Annual observations","年度观测")+" · "+unit)+'">'+lines+plots+'<text x="'+x(years[0])+'" text-anchor="'+(years.length===1?'middle':'start')+'" y="171">'+esc(years[0])+'</text>'+(years.length>1?'<text x="583" y="171" text-anchor="end">'+esc(years.at(-1))+'</text>':'')+'</svg>';
}
