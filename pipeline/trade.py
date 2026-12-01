"""Build annual U.S. state goods trade series from Census December release exhibits."""
from __future__ import annotations

import argparse
import csv
import io
import json
import re
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path
from urllib.parse import urljoin

if __package__:
    from .census import Bulk, ROOT, atomic_write, stamp
else:
    from census import Bulk, ROOT, atomic_write, stamp


BASE = "https://www.census.gov/foreign-trade/statistics/state/"
STATE_CODES = "https://www2.census.gov/geo/docs/reference/state.txt"
FLOWS = {
    "exports": ("origin_movement", "exh2s", {
        "K": ("goods_exports", "Merchandise exports", "Total goods exports including re-exports, assigned to the state where the goods began their export journey. The origin of movement can differ from the production location."),
        "C": ("manufactured_goods_exports", "Manufactured goods exports", "Domestic manufactured commodities assigned to the state of origin of movement. Foreign-origin re-exports are reported separately."),
        "F": ("nonmanufactured_goods_exports", "Nonmanufactured goods exports", "Domestic nonmanufactured commodities, including farm, forestry and mineral products, scrap and used merchandise. The assigned state often contains the export port."),
        "I": ("goods_reexports", "Foreign-origin re-exports", "Previously imported goods leaving the U.S. in substantially the same condition, assigned to the state of origin of movement.")
    }),
    "imports": ("destination_state", "exh2as", {
        "I": ("goods_imports", "Merchandise imports", "General imports of goods assigned to the U.S. state of destination at entry. This can differ from the place of final use or consumption."),
        "C": ("manufactured_goods_imports", "Manufactured goods imports", "General imports classified as manufactured commodities and assigned to the state of destination."),
        "F": ("nonmanufactured_goods_imports", "Nonmanufactured goods imports", "General imports classified as nonmanufactured commodities and assigned to the state of destination."),
    }),
}


def releases(bulk, flow):
    folder, filename, _ = FLOWS[flow]
    index = f"{BASE}{folder}/index.html"
    html = bulk.fetch(index, index=True).decode("utf8")
    links = re.findall(r'href=["\']([^"\']+\.xlsx)["\']', html, flags=re.I)
    result = {}
    for href in links:
        url = urljoin(index, href)
        match = re.fullmatch(re.escape(f"{BASE}{folder}/{filename}_") + r"(\d\d)12\.xlsx", url)
        if match:
            result[2000 + int(match[1])] = url
    if not result:
        raise ValueError(f"December release exhibits are missing from {index}")
    return result


def state_names(bulk):
    src = csv.DictReader(io.StringIO(bulk.fetch(STATE_CODES).decode("utf8")), delimiter="|")
    result = {"U.S. Total": {"id": "US", "name": "United States", "abbr": "US", "type": "nation"}}
    for r in src:
        if int(r["STATE"]) <= 56:
            name = r["STATE_NAME"]
            label = "Dist of Columbia" if name == "District of Columbia" else name
            result[label] = {"id": "state:" + r["STATE"], "name": name, "abbr": r["STUSAB"], "type": "state"}
    if len(result) != 52:
        raise ValueError("Incomplete state code file")
    return result


def worksheet(data):
    with zipfile.ZipFile(io.BytesIO(data)) as workbook:
        strings = ["".join(n.itertext()) for n in ET.fromstring(workbook.read("xl/sharedStrings.xml"))]
        sheet = ET.fromstring(workbook.read("xl/worksheets/sheet1.xml"))
    for row in sheet.findall(".//{*}row"):
        cells = {}
        for cell in row.findall("{*}c"):
            value = cell.findtext("{*}v")
            if value is not None:
                col = re.match(r"[A-Z]+", cell.attrib["r"]).group()
                cells[col] = strings[int(value)].strip() if cell.get("t") == "s" else value
        if cells:
            yield cells


def extract(bulk, names, flow, year, url):
    _, _, fields = FLOWS[flow]
    rows = list(worksheet(bulk.fetch(url)))
    headings = [r for r in rows if r.get("B") == "December"]
    header_text = " ".join(r.get("A", "") for r in rows[:10]).lower()
    title_fragment = "origin of movement" if flow == "exports" else "state of destination"
    if (title_fragment not in header_text or str(year) not in header_text
            or "millions of dollars" not in header_text or len(headings) != 1
            or any(headings[0].get(col) != "Annual" for col in fields)):
        raise ValueError(f"Changed units, year or sheet structure in {url}")

    result = {}
    for row in rows:
        label = row.get("A")
        if label not in names:
            continue
        geo = names[label]["id"]
        if geo in result:
            raise ValueError(f"Duplicate {label} in {url}")
        values = {}
        for col, (ident, _, _) in fields.items():
            raw = row.get(col)
            if raw is None or raw in {"(-)", "(X)", "(D)", "(S)", "-"}:
                values[ident] = None
            else:
                values[ident] = int((Decimal(raw) * 1000000).to_integral_value())
                if values[ident] < 0:
                    raise ValueError(f"Negative merchandise flow for {label} in {url}")
        # The national total includes unallocated adjustments. Every state total
        # reconciles separately to the exhibit's commodity components.
        if geo != "US" and all(v is not None for v in values.values()):
            total, *parts = values.values()
            if abs(total - sum(parts)) > 2:
                raise ValueError(f"Components do not reconcile for {label} in {url}")
        result[geo] = values
    if len(result) != len(names):
        raise ValueError(f"Missing published state row in {url}")
    return result


def build(bulk, start, end):
    names = state_names(bulk)
    archives = {flow: releases(bulk, flow) for flow in FLOWS}
    first = start or min(min(a) for a in archives.values())
    last = end or max(max(a) for a in archives.values())
    if first > last:
        raise ValueError("Invalid trade year range")
    years = list(range(first, last + 1))
    metrics, series = [], []
    with ThreadPoolExecutor(max_workers=3) as pool:
        for flow, (folder, _, fields) in FLOWS.items():
            index = f"{BASE}{folder}/index.html"
            if any(y not in archives[flow] for y in years):
                raise ValueError(f"An annual {flow} workbook is missing in the requested range {first}–{last}.")
            futures = {y: pool.submit(extract, bulk, names, flow, y, archives[flow][y]) for y in years}
            observations = {y: future.result() for y, future in futures.items()}
            for col, (ident, title, desc) in fields.items():
                metrics.append({"id": ident, "name": title, "category": "Economy", "unit": "USD",
                    "source": "census_trade", "description": desc + " Current U.S. dollars, calendar year. Services are excluded.",
                    "method": f"Reported annual value in December exhibit, spreadsheet column {col}. Values in millions are converted to whole dollars.",
                    "url": index, "frequency": "Annual"})
                for region in names.values():
                    geo = region["id"]
                    points = [[y, observations[y][geo][ident]] for y in years]
                    item = {"geo": geo, "metric": ident, "points": points}
                    gaps = {str(y): "Census reports a missing, inapplicable or sub-reporting-unit cell." for y, value in points if value is None}
                    if gaps:
                        item["gaps"] = gaps
                    series.append(item)

    verified = max(receipt["retrievedAt"] for receipt in bulk.receipts.values())
    return {"sources": [{"id": "census_trade", "name": "State Merchandise Trade", "agency": "U.S. Census Bureau", "url": BASE + "index.html",
        "description": "Calendar-year exports by origin of movement and general imports by state of destination, from the archived December FT900 supplement exhibits 2 and 2a. Each year uses its December-release vintage. Later annual revisions can differ.",
        "period": f"{first}–{last}", "frequency": "Annual", "retrievedAt": verified,
        "geography": "United States and 50 states plus DC. National totals include territories and unallocated shipments, and are read directly from the national row.",
        "methodologyUrl": "https://www.census.gov/foreign-trade/guide/sec2.html",
        "releases": archives}],
        "geographies": list(names.values()), "metrics": metrics, "series": series, "retrievedAt": verified,
        "generatedAt": stamp(),
        "receipts": [bulk.receipts[url] for url in sorted(bulk.receipts)],
        "validation": {"years": years, "geographies": len(names), "metrics": len(metrics),
                       "observations": sum(v is not None for s in series for _, v in s["points"])}}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path, default=ROOT / "dist/data/trade.json")
    p.add_argument("--cache", type=Path, default=Path.home() / ".cache/civic-atlas/trade")
    p.add_argument("--start", type=int, help="First December XLSX release to ingest (earliest available by default).")
    p.add_argument("--end", type=int, help="Last December release to ingest (latest available by default).")
    p.add_argument("--offline", action="store_true", help="Replay previously downloaded files using their checksums.")
    args = p.parse_args()
    data = build(Bulk(args.cache, args.offline), args.start, args.end)
    atomic_write(args.output, json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode())
    print(f"{args.output}: {data['validation']}")


if __name__ == "__main__":
    main()
