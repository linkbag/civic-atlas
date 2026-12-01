"""Acquire and verify annual state and whole-place economic indicators.

Only federal sources and Python's standard library are required. Each successful
download is content-addressed. HTTP conditional requests avoid re-downloading
large unchanged BLS tables. --offline replays the local source files.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import os
import re
import tempfile
import time
import zipfile
import census
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
BLS = "https://downloadt.bls.gov/pub/time.series/la/"
BEA = "https://apps.bea.gov/regional/zip/SASUMMARY.zip"
FHFA = "https://www.fhfa.gov/hpi/download/quarterly_datasets/"
CENSUS = "https://www2.census.gov/programs-surveys/acs/summary_file/"
BEA_ID, BLS_ID, FHFA_ID = "bea-regional", "bls-labor", "fhfa-hpi"
START = 2010


def utcnow():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def atomic_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as f:
        temp_path = Path(f.name)
    try:
        with temp_path.open("w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            f.write("\n")
        os.replace(temp_path, path)
    finally:
        temp_path.unlink(missing_ok=True)


class Cache:
    def __init__(self, folder, offline):
        self.root = folder
        self.objects = folder / "objects"
        self.objects.mkdir(parents=True, exist_ok=True)
        self.offline = offline

    def download(self, url, body=None):
        data = json.dumps(body, sort_keys=True).encode() if body is not None else None
        key = hashlib.sha256(url.encode() + (data or b"")).hexdigest()
        pointer = self.root / (key + ".json")
        previous = json.loads(pointer.read_text(encoding="utf-8")) if pointer.exists() else {}
        cached = self.objects / previous.get("sha256", "_")
        if self.offline:
            if not cached.is_file() or not self.valid(cached, previous):
                raise RuntimeError(f"Verified offline input unavailable for {url}")
            return cached, previous
        if data and cached.is_file() and self.valid(cached, previous):
            age = time.time() - pointer.stat().st_mtime
            if age < 86400:
                return cached, previous
        headers = {"User-Agent": "CivicAtlas/1.0 (public statistical data acquisition)"}
        if data:
            headers["Content-Type"] = "application/json"
        elif cached.is_file() and self.valid(cached, previous):
            if previous.get("etag"):
                headers["If-None-Match"] = previous["etag"]
            if previous.get("lastModified"):
                headers["If-Modified-Since"] = previous["lastModified"]
        for attempt in range(3):
            temp_path = None
            try:
                with urlopen(Request(url, data=data, headers=headers), timeout=90) as response:
                    hash_ = hashlib.sha256()
                    with tempfile.NamedTemporaryFile(dir=self.objects, delete=False) as out:
                        temp_path = Path(out.name)
                        while chunk := response.read(1024 * 1024):
                            out.write(chunk)
                            hash_.update(chunk)
                    length = temp_path.stat().st_size
                    if response.headers.get("Content-Length") and int(response.headers["Content-Length"]) != length:
                        raise OSError(f"Truncated download from {url}")
                    digest = hash_.hexdigest()
                    if digest == previous.get("sha256") and cached.is_file() and self.valid(cached, previous):
                        pointer.touch()
                        return cached, previous
                    result = {"url": url, "retrievedAt": utcnow(), "sha256": digest, "bytes": length}
                    if data:
                        result["request"] = body
                    if response.headers.get("Last-Modified"):
                        result["lastModified"] = response.headers["Last-Modified"]
                    if response.headers.get("ETag"):
                        result["etag"] = response.headers["ETag"]
                    os.replace(temp_path, self.objects / digest)
                    atomic_json(pointer, result)
                    return self.objects / digest, result
            except HTTPError as exc:
                if exc.code == 304 and cached.is_file():
                    return cached, previous
                if exc.code != 429 and exc.code < 500:
                    raise
                if attempt == 2:
                    raise
            except (URLError, TimeoutError, OSError) as exc:
                if attempt == 2:
                    raise RuntimeError(f"Failed to download {url}") from exc
            finally:
                if temp_path:
                    temp_path.unlink(missing_ok=True)
            time.sleep(2 ** attempt)

    @staticmethod
    def valid(path, metadata):
        if path.stat().st_size != metadata.get("bytes"):
            return False
        with path.open("rb") as f:
            return hashlib.file_digest(f, "sha256").hexdigest() == metadata["sha256"]


def number(raw, multiplier=1):
    if raw is None or raw.strip() in {"", "(NA)", "(NM)", "(D)", "(L)", "-", "."}:
        return None
    try:
        value = float(raw) * multiplier
    except ValueError as exc:
        raise ValueError(f"Unknown statistical value {raw!r}") from exc
    if not math.isfinite(value):
        raise ValueError(f"Invalid statistical value {raw!r}")
    return int(round(value)) if multiplier >= 1000 or value.is_integer() else value


def metric(id_, name, category, unit, source, description):
    return {"id": id_, "name": name, "category": category, "unit": unit, "source": source,
            "description": description}


# line, metric, label, exact raw table unit, scaling, output unit, definition
BEA_ROWS = [
    ("1", "real_gdp", "Real GDP", "Millions of chained 2017 dollars", 1000000, "USD",
     "Inflation-adjusted production within the geography, in chained 2017 dollars. Chained-dollar estimates generally cannot be added across regions."),
    ("4", "gdp", "Gross domestic product", "Millions of current dollars", 1000000, "USD",
     "Annual value of final goods and services produced within the geography in current dollars. Qualify comparisons over time for inflation."),
    ("8", "real_income_pc", "Real personal income per person", "Constant 2017 dollars", 1, "USD",
     "Annual personal income per resident, adjusted for regional price differences and national PCE inflation, in constant 2017 dollars."),
    ("10", "personal_income_pc", "Personal income per person", "Dollars", 1, "USD",
     "Total current-dollar personal income divided by midyear population. Includes earnings, transfers and income from assets."),
    ("11", "disposable_income_pc", "Disposable income per person", "Dollars", 1, "USD",
     "Annual personal income after personal current taxes divided by midyear population, in current dollars."),
    ("12", "consumption_pc", "Consumer spending per person", "Dollars", 1, "USD",
     "Annual personal consumption expenditures divided by midyear population, in current dollars."),
    ("14", "regional_price_deflator", "Regional price deflator", "Index", 1, "index",
     "BEA implicit regional price deflator. Multiplies the regional price parity by the U.S. PCE price index. Use annual percentage change as an indirect measure of regional inflation."),
]
LABOR = {
    "03": ("unemployment_rate", "Unemployment rate", "%", "Share of the civilian labor force age 16 and over that was unemployed."),
    "04": ("unemployed", "Unemployed residents", "people", "Civilian residents age 16 and over unemployed and in the labor force."),
    "05": ("employed", "Employed residents", "people", "Civilian residents age 16 and over who were employed. Each worker is counted once by residence."),
    "06": ("labor_force", "Civilian labor force", "people", "Civilian residents age 16 and over who were employed or unemployed."),
    "07": ("employment_pop_ratio", "Employment-to-population ratio", "%", "Share of the civilian noninstitutional population age 16 and over that was employed."),
    "08": ("labor_participation_rate", "Labor force participation", "%", "Share of the civilian noninstitutional population age 16 and over in the civilian labor force."),
}
CPS = {"LNU04000000": "03", "LNU03000000": "04", "LNU02000000": "05", "LNU01000000": "06",
       "LNU02300000": "07", "LNU01300000": "08"}


def add(values, geo, metric_id, year, value):
    years = values[geo, metric_id]
    if year in years:
        raise ValueError(f"Duplicate {geo}, {metric_id}, {year}")
    years[year] = value


def states_and_places(files, year):
    with files["states"].open(encoding="utf-8-sig") as f:
        states = {r["STATE"]: (r["STUSAB"], r["STATE_NAME"]) for r in csv.DictReader(f, delimiter="|")
                  if r["STATE"].isdigit() and 1 <= int(r["STATE"]) <= 56}
    if len(states) != 51:
        raise ValueError("State reference file must supply 50 states and DC")
    population = census.table_rows(files["places"].read_bytes(), "B01003", year)
    census_geos = census.geographies(files["names"].read_bytes(), population, year, 100000)
    cohort = {item["id"][6:] for item in census_geos.values() if item["type"] == "city"}
    geos = {item["id"]: item for item in census_geos.values() if item["type"] != "city"}
    if not cohort:
        raise ValueError("No city cohort found in ACS population file")
    area_map = {}
    with files["areas"].open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            code = r["area_code"]
            if r["area_type_code"] == "A" and re.fullmatch(r"ST\d{2}0{11}", code) and code[2:4] in states:
                area_map[code] = "state:" + code[2:4]
            if r["area_type_code"] != "G" or not re.fullmatch(r"CT\d{7}0{6}", code) or code[2:9] not in cohort:
                continue
            target = "place:" + code[2:9]
            name, _, state = r["area_text"].rpartition(", ")
            if state != states[code[2:4]][0] or not name:
                raise ValueError(f"Unmatched BLS city metadata for {code}")
            geos[target] = census_geos["1600000US" + code[2:9]]
            area_map[code] = target
    ranking = sorted(cohort, key=lambda code: (
        -int(population["1600000US" + code][census.column("B01003", 1, "E", year)]), code))
    return states, geos, area_map, cohort, ranking


def read_bea(file, states, values):
    definitions = {row[0]: row for row in BEA_ROWS}
    with zipfile.ZipFile(file) as archive:
        members = [m for m in archive.namelist() if re.fullmatch(r"SASUMMARY__ALL_AREAS_\d{4}_\d{4}\.csv", m)]
        if len(members) != 1:
            raise ValueError("Unrecognized BEA release structure")
        raw = archive.read(members[0]).decode("cp1252")
    release = re.search(r'"Last updated: ([^"]+)"', raw)
    if not release:
        raise ValueError("Missing BEA release date")
    for r in csv.DictReader(io.StringIO(raw), skipinitialspace=True):
        code, line = r["GeoFIPS"], r["LineCode"]
        if line not in definitions or (code != "00000" and not (code[:2] in states and code[2:] == "000")):
            continue
        _, mid, _, unit, scale, _, _ = definitions[line]
        if r["TableName"] != "SASUMMARY" or r["Unit"] != unit:
            raise ValueError(f"Unexpected BEA units/table for line {line}")
        geo = "US" if code == "00000" else "state:" + code[:2]
        for year, raw_value in r.items():
            if year.isdigit() and int(year) >= START - 1:
                add(values, geo, mid, int(year), number(raw_value, scale))
    return release.group(1)


def read_hpi(files, states, values):
    state_ids = {s[0]: "state:" + code for code, s in states.items()}
    warnings = {}
    last_period = None
    for key in ("hpi-state", "hpi-us"):
        with files[key].open(encoding="utf-8-sig") as stream:
            for r in csv.DictReader(stream, delimiter="\t"):
                if key == "hpi-state":
                    geo = state_ids.get(r["state"])
                    year, index = int(r["yr"]), r["indx_nsa"]
                    if geo and r.get("warning", "").strip():
                        warnings[geo] = r["warning"].strip(" *")
                else:
                    geo = "US" if r["division"] == "USA" else None
                    year, index = int(r["year"]), r["index_po_not_seasonally_adjusted"]
                if geo is None:
                    continue
                quarter = int(r["qtr"])
                last_period = max((year, quarter), last_period or (0, 0))
                if year >= START - 1 and quarter == 4:
                    add(values, geo, "house_price_index", year, number(index))
    return warnings, last_period


def read_laus(files, area_map, values):
    flags = defaultdict(lambda: defaultdict(set))
    with files["footnotes"].open(encoding="utf-8-sig") as f:
        notes = {r["footnote_code"]: r["footnote_text"] for r in csv.DictReader(f, delimiter="\t")}
    by_series = {f"LAU{area}{measure}".encode(): (geo, mid)
                 for area, geo in area_map.items()
                 for measure, (mid, *_rest) in LABOR.items()}
    # Read only annual (M13), unadjusted whole-area records. The city file
    # contains millions of monthly rows, so avoid allocating a string per cell.
    for key in ("laus-state", "laus-city"):
        with files[key].open("rb") as f:
            heading = [x.strip() for x in f.readline().split(b"\t")]
            if heading != [b"series_id", b"year", b"period", b"value", b"footnote_codes"]:
                raise ValueError("BLS bulk table header changed")
            for row in f:
                if b"\tM13\t" not in row:
                    continue
                sid, year_b, _, v, flags_b = row.split(b"\t")
                pair = by_series.get(sid.strip())
                if pair is None or (year := int(year_b)) < START:
                    continue
                add(values, *pair, year, number(v.decode()))
                for flag in flags_b.decode().strip().split(","):
                    if flag:
                        if flag not in notes:
                            raise ValueError(f"Undocumented BLS footnote code {flag}")
                        flags[pair][year].add(flag)
    return flags, notes


BLS_API = "https://api.bls.gov/publicAPI/v2/timeseries/data/"
CPS_BULK = "https://downloadt.bls.gov/pub/time.series/ln/ln.data.1.AllData"


class AnnualQuotaReached(Exception):
    def __init__(self, receipt):
        super().__init__("BLS daily API quota reached")
        self.receipt = receipt


def api_annual(cache, series_ids, start, end):
    body = {"seriesid": series_ids, "startyear": str(start), "endyear": str(end), "annualaverage": True}
    path, metadata = cache.download(BLS_API, body)
    obj = json.loads(path.read_bytes())
    rows = obj.get("Results", {}).get("series", [])
    if obj.get("status") != "REQUEST_SUCCEEDED" and any(
        "daily threshold" in str(msg).lower() for msg in obj.get("message", [])
    ):
        raise AnnualQuotaReached(metadata)
    if obj.get("status") != "REQUEST_SUCCEEDED" or {s["seriesID"] for s in rows} != set(series_ids):
        raise ValueError(f"BLS annual series query failed: {obj.get('message')}")
    return [(row["seriesID"], obs) for row in rows for obs in row["data"] if obs["period"] == "M13"], metadata


def read_cps(cache, values, end):
    artifacts = []
    rows = []
    quota = None
    try:
        for start in range(START, end + 1, 10):
            part, receipt = api_annual(cache, list(CPS), start, min(end, start + 9))
            rows.extend(part)
            artifacts.append(receipt)
    except AnnualQuotaReached as err:
        quota = err.receipt
        path, receipt = cache.download(CPS_BULK)
        rows = read_cps_bulk(path, end)
        artifacts = [receipt]
    for sid, row in rows:
        mid, _, unit, _ = LABOR[CPS[sid]]
        add(values, "US", mid, int(row["year"]), number(row["value"], 1000 if unit == "people" else 1))
    return artifacts, quota


def read_cps_bulk(path, end):
    """Use the agency's published annual averages, including its missing-month treatment."""
    selected = []
    expected = {s.encode() for s in CPS}
    with path.open("rb") as stream:
        columns = [s.strip() for s in stream.readline().split(b"\t")]
        if columns != [b"series_id", b"year", b"period", b"value", b"footnote_codes"]:
            raise ValueError("Unrecognized BLS national CPS bulk layout")
        for line in stream:
            if b"\tM13\t" not in line:
                continue
            sid, year, _, raw, _ = line.split(b"\t")
            sid = sid.strip()
            if sid in expected and START <= int(year) <= end:
                selected.append((sid.decode(), {"year": int(year), "value": raw.strip().decode()}))
    keys = {(sid, row["year"]) for sid, row in selected}
    required = {(sid, year) for sid in CPS for year in range(START, end + 1)}
    if len(keys) != len(selected) or keys != required:
        raise ValueError("Incomplete national CPS annual averages in official bulk file")
    return selected


def retain_city_year(data_root, wanted, year, values, flags, notes):
    """Only unavailable API supplement cells can inherit a verified city/year value."""
    if not wanted or not (data_root / "current.json").is_file():
        return 0
    import release
    pointer = release.read(data_root / "current.json")
    rid = pointer["release"]
    if not re.fullmatch(r"[a-f0-9]{20}", rid):
        raise ValueError("Invalid prior annual data release")
    folder = data_root / "releases" / rid
    release.verify_release(folder, pointer)
    catalog = release.read(folder / "catalog.json")
    original_notes = catalog["sources"][BLS_ID]["footnotes"]
    retained = 0
    by_geo = defaultdict(list)
    for gid, mid in sorted(wanted):
        by_geo[gid].append(mid)
    for gid, metrics in by_geo.items():
        if gid not in catalog["geographies"]:
            continue
        records = release.read(folder / "geo" / (gid.replace(":", "_") + ".json"))
        for mid in metrics:
            if mid not in records or catalog["metrics"][mid]["source"] != BLS_ID:
                continue
            series = records[mid]
            val = dict(series["points"]).get(year)
            if val is None or values[gid, mid].get(year) is not None:
                continue
            existing = [c for c, years in series.get("flags", {}).items() if year in years]
            for c in existing:
                if c in original_notes:
                    notes.setdefault(c, original_notes[c])
                    flags[gid, mid][year].add(c)
            if not any(c.startswith("atlas_retained_") for c in existing):
                code = "atlas_retained_" + rid
                notes[code] = ("BLS daily API quota reached. This city and reference-year observation is "
                               f"retained from verified Civic Atlas release {rid}.")
                flags[gid, mid][year].add(code)
            values[gid, mid][year] = val
            retained += 1
    return retained


def fill_latest_cities(cache, values, flags, notes, ranking, area_map, year, quota=None):
    # The API sometimes publishes annual observations ahead of the bulk city
    # file. Give the largest cities a bounded, key-free check of missing cells.
    wanted = {}
    for code in ranking[:25]:
        area, geo = "CT" + code + "000000", "place:" + code
        if area not in area_map:
            continue
        for measure in ("03", "04", "05", "06"):
            mid = LABOR[measure][0]
            if values[geo, mid].get(year) is None:
                wanted[f"LAU{area}{measure}"] = (geo, mid)
    artifacts, filled = [], 0
    ids = sorted(wanted)
    for start in range(0, len(ids), 25):
        if quota:
            break
        try:
            rows, metadata = api_annual(cache, ids[start:start + 25], year, year)
        except AnnualQuotaReached as err:
            quota = err.receipt
            break
        artifacts.append(metadata)
        for sid, row in rows:
            target = wanted[sid]
            v = number(row["value"])
            if int(row["year"]) == year and v is not None:
                values[target][year] = v
                filled += 1
                for footnote in row.get("footnotes", []):
                    if code := footnote.get("code"):
                        notes.setdefault(code, footnote["text"])
                        flags[target][year].add(code)
    retained = retain_city_year(ROOT / "dist/data", set(wanted.values()), year, values, flags, notes) if quota else 0
    return artifacts, filled, quota, retained


def validate(values, geos):
    rates_checked, balances_checked = 0, 0
    for gid in geos:
        if (gid, "unemployment_rate") not in values:
            raise ValueError(f"BLS geography has no annual observations: {gid}")
        if not gid.startswith("place:"):
            for mid in [row[1] for row in BEA_ROWS] + ["house_price_index", "unemployment_rate"]:
                if not any(v is not None for v in values.get((gid, mid), {}).values()):
                    raise ValueError(f"No usable {mid} for {gid}")
        for year, rate in values[gid, "unemployment_rate"].items():
            employed, unemployed, labor = [values[gid, k].get(year) for k in ("employed", "unemployed", "labor_force")]
            if any(x is None for x in (employed, unemployed, labor)):
                continue
            # National CPS annual levels are rounded to thousands; states and places to people.
            if abs(employed + unemployed - labor) > (1000 if gid == "US" else 1):
                raise ValueError(f"Labor force identity failed for {gid} {year}")
            balances_checked += 1
            if rate is None or not labor:
                continue
            if abs(rate - unemployed / labor * 100) > .055:
                raise ValueError(f"Unemployment rate differs from published levels for {gid} {year}")
            rates_checked += 1
    if rates_checked < 500:
        raise ValueError("Insufficient coverage for rate verification")
    return rates_checked, balances_checked


def build(cache, cohort_year):
    if cohort_year is None:
        listing, _ = cache.download(CENSUS)
        folders = re.findall(r'href="(20\d\d)/"', listing.read_text(encoding="utf-8"), re.I)
        if not folders:
            raise ValueError("No annual ACS release folders found")
        cohort_year = max(map(int, folders))
    urls = {
        "states": "https://www2.census.gov/geo/docs/reference/state.txt",
        "places": census.acs_url(cohort_year, "B01003"), "names": census.geo_url(cohort_year),
        "areas": BLS + "la.area", "footnotes": BLS + "la.footnote",
        "laus-state": BLS + "la.data.2.AllStatesU", "laus-city": BLS + "la.data.65.City",
        "bea": BEA, "hpi-state": FHFA + "hpi_po_state.txt", "hpi-us": FHFA + "hpi_po_us_and_census.txt",
    }
    with ThreadPoolExecutor(max_workers=4) as pool:
        entries = dict(zip(urls, pool.map(cache.download, urls.values())))
    files = {key: info[0] for key, info in entries.items()}
    records = {key: info[1] for key, info in entries.items()}
    states, geos, area_map, cohort, ranking = states_and_places(files, cohort_year)
    values = defaultdict(dict)
    bea_vintage = read_bea(files["bea"], states, values)
    warnings, latest_quarter = read_hpi(files, states, values)
    flags, notes = read_laus(files, area_map, values)
    labor_end = max(values["state:06", "unemployment_rate"])
    cps_files, national_quota = read_cps(cache, values, labor_end)
    city_files, filled, quota, retained = fill_latest_cities(cache, values, flags, notes, ranking, area_map, labor_end, national_quota)
    rates_checked, balances_checked = validate(values, geos)
    nulls = 0
    series = []
    for (gid, mid), years in sorted(values.items()):
        if not years:
            continue
        last = max(years)
        if gid.startswith("place:") and mid in {LABOR[k][0] for k in ("03", "04", "05", "06")}:
            last = max(last, labor_end)
        points = [(y, years.get(y)) for y in range(START, last + 1)]
        if not any(v is not None for _, v in points):
            continue
        row = {"geo": gid, "metric": mid, "points": points}
        nulls += sum(v is None for _, v in points)
        if mid == "house_price_index" and gid in warnings:
            row["note"] = warnings[gid]
        if (gid, mid) in flags:
            # One period list per source flag is more compact than repeated text by year.
            row["flags"] = {code: sorted(y for y, codes in flags[gid, mid].items() if code in codes)
                            for code in sorted(set.union(*flags[gid, mid].values()))}
        series.append(row)
        if mid in ("real_gdp", "house_price_index"):
            derived = "real_gdp_growth" if mid == "real_gdp" else "house_price_growth"
            growth = [(y, round(100 * (v / years[y-1] - 1), 3) if v is not None and years.get(y-1) else None) for y, v in points]
            nulls += sum(v is None for _, v in growth)
            grow_row = {"geo": gid, "metric": derived, "points": growth}
            if row.get("note"):
                grow_row["note"] = row["note"]
            series.append(grow_row)
    labor_note = ("Annual average, residence basis, unadjusted. The 2025 average excludes October because the federal shutdown "
                  "interrupted data collection. Compare 2025 with other years cautiously.")
    metrics = [metric(mid, name, "Economy", unit, BEA_ID, desc) for _, mid, name, _, _, unit, desc in BEA_ROWS]
    metrics.append(metric("real_gdp_growth", "Real GDP growth", "Economy", "%", BEA_ID,
                          "Year-over-year percentage change in annual chained 2017-dollar GDP, calculated from BEA SASUMMARY line 1."))
    metrics.extend(metric(mid, name, "Labor", unit, BLS_ID, desc + " " + labor_note) for mid, name, unit, desc in LABOR.values())
    hpi_desc = ("Fourth-quarter purchase-only index, unadjusted, 1991 Q1 = 100. The repeat-sales index tracks single-family prices "
                "using eligible purchase mortgages acquired by Fannie Mae and Freddie Mac. Index levels describe change from the base, "
                "not typical sale prices or transaction counts.")
    metrics.extend([metric("house_price_index", "House price index", "Housing", "index", FHFA_ID, hpi_desc),
                    metric("house_price_growth", "House price growth", "Housing", "%", FHFA_ID,
                           "Fourth-quarter to fourth-quarter percentage change in the unadjusted purchase-only house price index. " + hpi_desc)])
    periods = f"{latest_quarter[0]} Q{latest_quarter[1]}"
    sources = [
        {"id": BEA_ID, "name": "Bureau of Economic Analysis", "url": "https://apps.bea.gov/itable/?ReqID=70",
         "description": f"Regional economic accounts, annual SASUMMARY. Release dated {bea_vintage}. Unpublished source cells remain blank.",
         "vintage": bea_vintage, "artifacts": [records["bea"]]},
        {"id": BLS_ID, "name": "Bureau of Labor Statistics", "url": "https://www.bls.gov/lau/",
         "description": "Local Area Unemployment Statistics state and exact whole-place series. National figures use the Current Population Survey. "
                        + "Missing latest-year bulk observations for the 25 largest cohort places are checked against the official BLS API. "
                        + labor_note, "vintage": records["laus-state"].get("lastModified", records["laus-state"]["retrievedAt"]),
         "artifacts": [records[k] for k in ("laus-state", "laus-city", "areas", "footnotes", "states", "places", "names")] + cps_files + city_files,
         "footnotes": notes},
        {"id": FHFA_ID, "name": "Federal Housing Finance Agency", "url": "https://www.fhfa.gov/data/hpi/datasets",
         "description": f"Purchase-only HPI for states, DC and the United States. Source file through {periods}. Annual observations use Q4.",
         "vintage": periods, "artifacts": [records["hpi-state"], records["hpi-us"]]},
    ]
    for source in sources:
        source["frequency"] = "Annual"
        source["retrievedAt"] = max(r["retrievedAt"] for r in source["artifacts"])
    for m in metrics:
        m["frequency"] = "Annual"
        m["url"] = {BEA_ID: BEA, FHFA_ID: "https://www.fhfa.gov/data/hpi/datasets",
                    BLS_ID: "https://www.bls.gov/lau/tables.htm"}[m["source"]]
    covered_places = {gid[6:] for gid in geos if gid.startswith("place:")}
    return {"sources": sources, "metrics": metrics, "geographies": list(geos.values()), "series": series,
            "validation": {"laborBalanceChecks": balances_checked, "unemploymentRateChecks": rates_checked, "nullCells": nulls,
                           "cohortYear": cohort_year, "cohortPlaces": len(cohort), "exactBlsPlaceMatches": len(covered_places),
                           "latestCityApiObservations": filled, "placesWithoutExactBlsGeography": sorted(cohort - covered_places),
                           **({"annualApiQuotaReceipt": quota, "cityYearRetainedFromPublishedRelease": retained,
                               "nationalAnnualMethod": "BLS CPS bulk M13" if national_quota else "BLS annual API"} if quota else {})},
            "missingPolicy": "Unpublished cells remain null. Place GDP and house price indexes are outside the source geography. LAUS uses only exact whole-place matches. After the last annual observation, no value is projected."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "dist/data/economy.json")
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/economy")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--cohort-year", type=int, help="Pin ACS 1-year pilot cohort vintage. Default discovers the newest release.")
    args = parser.parse_args()
    result = build(Cache(args.cache, args.offline), args.cohort_year)
    atomic_json(args.output, result)
    print(f"Published {len(result['metrics'])} metrics, {len(result['series'])} series. {result['validation']}")


if __name__ == "__main__":
    main()
