"""Verified CDC PLACES model estimates for published Census places, 2025 edition."""
import argparse
import io
import csv
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

if __package__:
    from .census import Bulk, ROOT, atomic_write
else:
    from census import Bulk, ROOT, atomic_write

TABLE = "eav7-hnsx"
GIS = "vgc8-iyc4"
PAGE = "https://data.cdc.gov/d/" + TABLE
METHOD = "https://www.cdc.gov/places/methodology/"
SOURCE = "cdc_places"
# Defined in the 2025 CDC release notes. Year means BRFSS reference year.
MEASURES = {
    "DIABETES":2023,"OBESITY":2023,"BPHIGH":2023,"CASTHMA":2023,"CHD":2023,
    "DISABILITY":2023,"MOBILITY":2023,"MHLTH":2023,"PHLTH":2023,"GHLTH":2023,
    "ACCESS2":2023,"CHECKUP":2023,"CSMOKING":2023,"LPA":2023,"FOODINSECU":2023,
    "HOUSINSECU":2023,"LACKTRPT":2023,"DENTAL":2022,"SLEEP":2022,"COLON_SCREEN":2022,
}
BENCHMARKS = ["0667000","3651000","1714000","5363000","4835000","0644000","2507000","4260000"]
def api(table, query):
    return "https://data.cdc.gov/resource/"+table+".csv?"+urlencode(query)
def in_list(values):
    return "("+",".join("'"+v+"'" for v in values)+")"
def rows(bulk,table,query):
    url=api(table,query)
    return list(csv.DictReader(io.StringIO(bulk.fetch(url).decode("utf-8-sig"))))
def numeric(raw):
    return float(raw) if raw and raw.strip() else None

def build(cohort,bulk):
    places={}
    for g in cohort:
        if not g["id"].startswith("place:"):
            continue
        fips=g["id"][6:]
        if not re.fullmatch(r"[0-9]{7}",fips) or fips in places:
            raise ValueError("Invalid or duplicate cohort place FIPS")
        places[fips]=g
    if not places:
        raise ValueError("CDC PLACES requires a cohort with Census places")
    keys=sorted(places)
    columns="locationid,stateabbr,measureid,measure,year,data_value,low_confidence_limit,high_confidence_limit,data_value_unit"
    def batch(ids):
        where=("datavaluetypeid='AgeAdjPrv' and datasource='BRFSS' and locationid in "+in_list(ids)
               +" and measureid in "+in_list(MEASURES))
        limit=len(ids)*len(MEASURES)+1
        result=rows(bulk,TABLE,{"$select":columns,"$where":where,"$order":"locationid,measureid","$limit":limit})
        if len(result)>=limit:
            raise ValueError("Unexpected CDC pagination or duplicate records")
        if any(r["locationid"] not in ids for r in result):
            raise ValueError("CDC returned a place FIPS outside the requested batch")
        return result
    data,labels={},{}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for batch_rows in pool.map(batch,[keys[i:i+30] for i in range(0,len(keys),30)]):
            for row in batch_rows:
                geo,mid=row["locationid"],row["measureid"]
                if mid not in MEASURES or places[geo]["state"]!=row["stateabbr"] or int(row["year"])!=MEASURES[mid] or row["data_value_unit"]!="%":
                    raise ValueError("CDC geography, reference year or units changed")
                if (geo,mid) in data or labels.setdefault(mid,row["measure"])!=row["measure"]:
                    raise ValueError("Inconsistent CDC measure")
                value,lo,hi=(numeric(row[k]) for k in ("data_value","low_confidence_limit","high_confidence_limit"))
                if ((value,lo,hi)!=(None,None,None)
                        and not (value is not None and lo is not None and hi is not None and 0<=lo<=value<=hi<=100)):
                    raise ValueError(f"Invalid PLACES bounds for {geo}/{mid}")
                data[geo,mid]=(value,lo,hi)
    # A smaller cohort can lack every row for a measure. Check the release-wide
    # labels so a genuinely uncovered place can still receive an explicit gap.
    missing_measures=sorted(set(MEASURES)-set(labels))
    if missing_measures:
        fields="measureid,measure,year,data_value_unit"
        where=("datavaluetypeid='AgeAdjPrv' and datasource='BRFSS' and measureid in "+in_list(missing_measures))
        definitions=rows(bulk,TABLE,{"$select":fields,"$where":where,"$group":fields,"$order":"measureid"})
        for row in definitions:
            mid=row["measureid"]
            if (mid not in missing_measures or mid in labels or not row["measure"] or
                    int(row["year"])!=MEASURES[mid] or row["data_value_unit"]!="%"):
                raise ValueError("Inconsistent CDC release measure definition")
            labels[mid]=row["measure"]
        if set(labels)!=set(MEASURES):
            raise ValueError("CDC release measure set changed")
    # Separately published GIS layout provides point and interval verification.
    benchmark_places=[fips for fips in BENCHMARKS if fips in places]
    recordset=rows(bulk,GIS,{"$select":"placefips,obesity_adjprev,obesity_adj95ci,diabetes_adjprev,diabetes_adj95ci",
                             "$where":"placefips in "+in_list(benchmark_places),"$order":"placefips"}) if benchmark_places else []
    if len(recordset)!=len(benchmark_places) or {r["placefips"] for r in recordset}!=set(benchmark_places):
        raise ValueError("Missing or duplicate place in CDC GIS benchmark")
    checks=0
    checked_gaps=0
    for record in recordset:
        for mid in ("OBESITY","DIABETES"):
            prefix=mid.lower()
            bounds=record[prefix+"_adj95ci"].strip("()[] ").replace(",", " ").split()
            point=numeric(record[prefix+"_adjprev"])
            val=(None,None,None) if point is None and not bounds else (point,*map(float,bounds))
            if data.get((record["placefips"],mid),(None,None,None))!=val:
                raise ValueError(f"CDC GIS benchmark disagrees for {record['placefips']}/{mid}")
            checks+=1
            checked_gaps+=point is None
    matched={geo for geo,_ in data}
    series=[]
    for geo in keys:
        for mid,year in MEASURES.items():
            v,lo,hi=data.get((geo,mid),(None,None,None))
            s={"geo":"place:"+geo,"metric":"places_"+mid.lower(),"points":[[year,v]],"ci95":[[lo,hi]]}
            if v is None:
                reason=("No published age-adjusted estimate for this place and measure in this CDC edition."
                        if geo in matched else "This CDC edition contains no selected measure rows for the exact Census place FIPS.")
                s["missingReasons"]={str(year):reason}
            series.append(s)
    note="Age-adjusted, model-based prevalence. The year is the source BRFSS survey year. This 2025 CDC edition uses 2020 Census geography. Estimates describe an area and are unsuitable for evaluating local interventions or year-to-year change."
    metrics=[dict(id="places_"+mid.lower(),name=name+" (age-adjusted)",source=SOURCE,unit="%",category="Health",
                  description=note,method="Multilevel regression and poststratification. The bounds are CDC's 95% model confidence interval.",
                  frequency="Cross-sectional estimate",referenceYear=MEASURES[mid],cdcMeasure=mid,url=PAGE,crossSectionOnly=True)
             for mid,name in sorted(labels.items())]
    return dict(sources=[dict(id=SOURCE,name="CDC PLACES",url=PAGE,description=note,
                              methodologyUrl=METHOD,validationUrl="https://data.cdc.gov/d/"+GIS)],
                metrics=metrics,geographies=[places[i] for i in keys],series=series,
                receipts=[bulk.receipts[u] for u in sorted(bulk.receipts)],
                validation=dict(matchedPlaces=len(matched),cohortPlaces=len(places),unmatched=sorted(set(keys)-matched),
                                numeric=sum(s["points"][0][1] is not None for s in series),measures=len(metrics),
                                gisBenchmarks=checks,gisMissingBenchmarks=checked_gaps,edition=2025))
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cohort",type=Path,help="Path to census adapter output or release catalog")
    p.add_argument("--cache",type=Path,default=ROOT/".cache/healthplaces")
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--offline",action="store_true")
    args=p.parse_args()
    if args.cohort is None:
        pointer=json.loads((ROOT/"dist/data/current.json").read_bytes())
        args.cohort=ROOT/"dist/data/releases"/pointer["release"]/"catalog.json"
    geos=json.loads(args.cohort.read_bytes())["geographies"]
    result=build(geos.values() if isinstance(geos,dict) else geos,Bulk(args.cache,args.offline))
    atomic_write(args.output,json.dumps(result,ensure_ascii=False,allow_nan=False,separators=(",",":")).encode())
    print(result["validation"])
if __name__=="__main__": main()

