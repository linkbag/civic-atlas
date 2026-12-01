import {geoSearchTerms} from "./locale-catalog.js";
export const aliases={
 "place:3651000":["new york city","nyc"], "place:0667000":["san fran","sf"],
 "place:0644000":["la","l a","los angeles city"], "place:4260000":["philly"],
 "state:11":["dc","d c","washington dc","washington d c","district of columbia"],
 "US":["usa","u s","united states of america","national"]
};
export const normalize=value=>String(value||"").normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
export function geoScore(g,query,regions){
 const q=normalize(query);
 if(!q)return 1;
 const name=normalize(g.name), state=g.type==="city"?regions["state:"+g.id.slice(6,8)]:null;
 const terms=[name,g.id,g.id.split(":").at(-1),g.officialName,g.abbr,...geoSearchTerms(g),...(aliases[g.id]||[])];
 if(state)terms.push(name+" "+g.state,name+" "+state.name,name+" city");
 const words=terms.filter(Boolean).map(normalize);
 if(words.includes(q))return 100;
 if(words.some(w=>w.startsWith(q)))return 65;
 return words.some(w=>w.includes(q))?30:0;
}

