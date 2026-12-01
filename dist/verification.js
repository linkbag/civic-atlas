import { $,esc,icon,data } from "./data.js";
export async function validationRegister(){
 const el=$("#validation");if(!el)return;
 try{
  const resp=await fetch(data.base+"acquisition.json");if(!resp.ok)return;
  const audit=await resp.json(),e=audit.economy.validation,f=audit.finance.validated,t=audit.trade.validation,c=audit.census.validation;
  const validations=[
   ["Government finance",f.fiscalTableCellsMatched.toLocaleString()+" reconstructed cells matched independent published Census tables across three fiscal years."],
   ["Labor estimates",e.laborBalanceChecks.toLocaleString()+" employment and unemployment totals reconciled to labor force. "+e.unemploymentRateChecks.toLocaleString()+" rates checked against their component counts."],
   ["Place boundaries",e.exactBlsPlaceMatches+" of "+e.cohortPlaces+" Census places matched a whole-place BLS geography. Other places retain their ACS histories."],
   ["Census survey",c.rawFiles+" input receipts retained. "+c.explicitGaps.toLocaleString()+" missing slots remain marked across Census indicators."],
   ["Housing transactions",audit.nyc.validation],
   ["Merchandise trade",t.observations.toLocaleString()+" annual trade observations across "+t.geographies+" reporting geographies. Import and export components reconcile to reported values."]
  ];
  const h=audit.healthplaces?.validation,p=audit.permits?.validation,mu=audit.municipal?.validation;
  if(h)validations.push(["City health",h.numeric.toLocaleString()+" age-adjusted estimates across "+h.matchedPlaces+" places. "+h.gisBenchmarks+" source checks against the separate CDC GIS table included "+h.gisMissingBenchmarks+" confirmed missing estimates."]);
  if(p)validations.push(["Building permits","Annual state and place files retain reported and imputation-inclusive totals. The acquisition receipt records workbook cross-checks and boundary exclusions by year."]);
  if(mu)validations.push(["Municipal accounts","Each finance series is linked to the reporting government, fiscal year and accounting definition. The receipt includes official identifiers and reconciliation checks."]);
  el.innerHTML='<div class="section-line"><h2>Validation results</h2><a href="'+data.base+'acquisition.json" target="_blank">Raw receipts '+icon("external",12)+'</a></div><div class="panel verify">'+validations.map(([k,v])=>'<div>'+icon("shield",17)+'<span><b>'+esc(k)+'</b> '+esc(v)+'</span></div>').join("")+'</div>';
 }catch{el.textContent="Acquisition receipts are unavailable for this release."}
}

