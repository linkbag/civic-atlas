"""NYC Finance annual citywide home sales. Published class rows, never microdata."""
import argparse
import hashlib
import io
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin
from openpyxl import load_workbook
if __package__:
    from .census import Bulk, atomic_write
else:
    from census import Bulk, atomic_write

ROOT = Path(__file__).resolve().parents[1]
URL = "https://www.nyc.gov/site/finance/property/property-annualized-sales-update.page"
GEO = "place:3651000"
SOURCE = "nyc_dof_sales"

def extract(raw, year):
    sheet = load_workbook(io.BytesIO(raw), read_only=True, data_only=True).active
    rows = list(sheet.values)
    header = " ".join(str(r[0]) for r in rows[:5]).lower()
    if str(year) not in header or "$200,000" not in header or 'sale price equal or more' not in header:
        raise ValueError(f"Review NYC coverage or price threshold for {year}")
    results = {}
    borough_counts = {}
    for row in rows:
        name, category = str(row[0]).strip().upper(), str(row[1]).strip()[:2]
        if category not in {"01", "02", "03"}:
            continue
        count, minimum, median = int(row[2]), row[3], row[5]
        if minimum < 200000 or median < minimum or count <= 0:
            raise ValueError(f"NYC class range failure for {year}")
        if name == "CITYWIDE":
            if category in results:
                raise ValueError("Duplicate citywide row")
            results[category] = (count, median)
        else:
            borough_counts.setdefault(category, {})[name] = count
    if len(results) != 3:
        raise ValueError(f"Incomplete NYC classes for {year}")
    for key, (count, _) in results.items():
        peers = borough_counts.get(key, {})
        if len(peers) != 5 or count != sum(peers.values()):
            raise ValueError(f"Borough reconciliation failed for {year} {key}")
    return results

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",type=Path,default=ROOT/"dist/data/nyc.json")
    p.add_argument("--cache",type=Path,default=ROOT/".cache/nyc")
    p.add_argument("--offline",action="store_true")
    args = p.parse_args()
    bulk = Bulk(args.cache,args.offline)
    html = bulk.fetch(URL,index=True).decode()
    files = {}
    for href in re.findall(r'href=["\']([^"\']+)["\']',html):
        year = re.search(r"(20\d{2})_citywide_",href.lower())
        if year and href.lower().endswith(".xlsx") and int(year[1]) >= 2017:
            files[int(year[1])] = urljoin(URL, href)
    if max(files, default=0) < 2025:
        raise ValueError("Current NYC sales workbooks missing")
    years = list(range(2017,max(files)+1))
    if sorted(files) != years:
        raise ValueError("NYC workbook coverage changed; review source release")
    definitions = [("nyc_house_sales","House sales, one- to three-family","sales")]
    for code, kind in zip(["01","02","03"],["One","Two","Three"]):
        definitions.append((f"nyc_price_{code}",f"{kind}-family median sale price","USD"))
    values = {k:[] for k,_,_ in definitions}
    audit = []
    for year in years:
        raw = bulk.fetch(files[year].replace(" ","%20"))
        result = extract(raw, year)
        values["nyc_house_sales"].append([year,sum(x[0] for x in result.values())])
        for code, (_, median) in result.items():
            values["nyc_price_"+code].append([year,median])
        audit.append(dict(year=year,url=files[year],sha256=hashlib.sha256(raw).hexdigest()))
    desc = ("NYC Department of Finance annual citywide workbook, tax class 1. Includes only sales of one-, two- and three-family homes priced at $200,000 or above. Excludes apartments outside these classes. Medians are nominal and change with the mix of properties sold. The files do not separate new and existing homes.")
    data = dict(sources=[dict(id=SOURCE,name="NYC Department of Finance",url=URL,description=desc,files=audit)],
                metrics=[dict(id=k,name=n,category="Housing",unit=u,source=SOURCE,description=desc+(" Counts sum the three citywide building classes and reconcile to all five boroughs." if u=="sales" else " Published citywide median for this building class.")) for k,n,u in definitions],
                geographies=[dict(id=GEO,name="New York",type="city",state="NY")],
                series=[dict(geo=GEO,metric=k,points=v) for k,v in values.items()],
                receipts=list(bulk.receipts.values()), retrieved=max(r["retrievedAt"] for r in bulk.receipts.values()), validation="Every class count reconciles to the five borough counts in the source workbook.")
    atomic_write(args.output,json.dumps(data,ensure_ascii=False,separators=(",",":")).encode())
    print(f"NYC Finance: reconciled {len(years)} annual workbooks, {years[0]}–{years[-1]}")

if __name__ == "__main__":
    main()

