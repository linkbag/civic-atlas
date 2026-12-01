"""Acquire ACS 1-year detailed tables and PEP vital components from Census bulk files.

Run with Python 3.10+. No API key or third-party package is required.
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
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ACS = "https://www2.census.gov/programs-surveys/acs/summary_file/"
PEP = "https://www2.census.gov/programs-surveys/popest/datasets/"
ACS_SITE = "https://www.census.gov/programs-surveys/acs/data/summary-file.html"
PEP_SITE = "https://www.census.gov/programs-surveys/popest/data/data-sets.html"
GAP_2020 = "No standard 2020 ACS 1-year release. The Census Bureau issued experimental estimates separately."
GEO = re.compile(r"0100000US|0400000US(?!72)\d{2}|1600000US(?!72)\d{7}")


@dataclass(frozen=True)
class Indicator:
    id: str
    name: str
    category: str
    unit: str
    table: str
    description: str
    cells: tuple[int, ...] = (1,)
    denominator: int | None = None

    def record(self, latest_year):
        lines = ", ".join(f"{n:03}" for n in self.cells)
        if self.denominator:
            formula = f"100 × sum of {self.table} line(s) {lines} / line {self.denominator:03}."
        else:
            formula = f"Published estimate, {self.table} line {lines}."
        return {"id": self.id, "name": self.name, "category": self.category, "unit": self.unit,
                "source": "acs", "description": self.description, "table": self.table,
                "method": formula, "url": f"https://data.census.gov/table/ACSDT1Y{latest_year}.{self.table}",
                "frequency": "Annual"}


INDICATORS = (
    Indicator("population", "Population", "Population", "people", "B01003",
              "ACS total population estimate for residents within the published geography. Population controls and place boundaries may change across releases."),
    Indicator("median_age", "Median age", "Population", "years", "B01002",
              "Median age in years of all residents."),
    Indicator("household_income", "Median household income", "Economy", "USD", "B19013",
              "Median income in the prior 12 months among households. Each estimate is in its survey year's dollars. Trend differences include inflation."),
    Indicator("per_capita_income", "Per capita income", "Economy", "USD", "B19301",
              "Aggregate income in the prior 12 months divided by the total population, in each survey year's dollars."),
    Indicator("poverty_rate", "Poverty rate", "Economy", "%", "C17002",
              "Residents whose income in the prior 12 months was below the federal poverty threshold, as a share of those for whom poverty status is determined.", (2, 3), 1),
    Indicator("deep_poverty_rate", "Deep poverty rate", "Economy", "%", "C17002",
              "Share of residents below half the federal poverty threshold, among those for whom poverty status is determined.", (2,), 1),
    Indicator("acs_unemployment_rate", "Unemployment rate (ACS)", "Labor", "%", "B23025",
              "Unemployed civilian residents aged 16 and over as a share of the civilian labor force, measured by the ACS.", (5,), 3),
    Indicator("labor_force_participation", "Labor force participation (ACS)", "Labor", "%", "B23025",
              "Residents aged 16 and over in the labor force, including the armed forces, as a share of all residents aged 16 and over.", (2,), 1),
    Indicator("median_home_value", "Median owner-assessed home value", "Housing", "USD", "B25077",
              "Median owner-reported value of owner-occupied housing in survey-year dollars. This measures the occupied stock and does not measure transaction prices."),
    Indicator("median_rent", "Median monthly gross rent", "Housing", "USD", "B25064",
              "Monthly contract rent plus renter-paid utilities and fuels among renter-occupied units paying cash rent. In each survey year's dollars."),
    Indicator("median_rent_income_share", "Median rent-to-income share", "Housing", "%", "B25071",
              "Median gross rent as a share of household income for renter-occupied units paying cash rent with a computed rent-to-income share."),
    Indicator("mortgaged_owner_cost", "Monthly cost for mortgaged owners", "Housing", "USD", "B25088",
              "Median selected monthly owner costs for owner-occupied units with a mortgage, including mortgage payments, real estate taxes, insurance, utilities, and applicable fees. In each survey year's dollars.", (2,)),
    Indicator("mortgaged_owner_income_share", "Owner cost-to-income share", "Housing", "%", "B25092",
              "Median selected monthly owner costs as a share of household income among owner-occupied homes with a mortgage.", (2,)),
    Indicator("housing_units", "Housing units", "Housing", "units", "B25002",
              "Total occupied and vacant housing units."),
    Indicator("housing_vacancy_rate", "Housing vacancy rate", "Housing", "%", "B25002",
              "Vacant units as a share of all housing units, including seasonal and other vacant units.", (3,), 1),
    Indicator("homeownership_rate", "Homeownership rate", "Housing", "%", "B25003",
              "Owner-occupied housing units as a share of all occupied housing units.", (2,), 1),
    Indicator("uninsured_rate", "Uninsured population", "Health", "%", "C27001",
              "Share of the civilian noninstitutionalized population without health insurance, across all published age and sex groups.", (5, 8, 11, 15, 18, 21), 1),
    Indicator("bachelor_degree_rate", "Bachelor’s degree or higher", "Population", "%", "C15002",
              "Share of adults aged 25 and over with a bachelor's, graduate or professional degree.", (8, 9, 16, 17), 1),
    Indicator("transit_commute_share", "Public transit commute share", "Labor", "%", "C08301",
              "Share of workers aged 16 and over whose usual means of transportation to work was public transportation (excluding taxicabs).", (8,), 1),
    Indicator("work_from_home_share", "Workers working from home", "Labor", "%", "C08301",
              "Share of workers aged 16 and over who usually worked from home.", (11,), 1),
    Indicator("broadband_rate", "Households with broadband", "Economy", "%", "B28002",
              "Households with any broadband subscription, including cellular data plans, as a share of all households.", (4,), 1),
    Indicator("snap_rate", "Households receiving SNAP", "Economy", "%", "B22010",
              "Households reporting receipt of food stamps or Supplemental Nutrition Assistance Program benefits in the past 12 months as a share of all households.", (2,), 1),
)

PEP_FIELDS = (
    ("birth_rate", "Birth rate", "Health", "per 1,000", "RBIRTH",
     "Births per 1,000 residents in the year ending July 1."),
    ("death_rate", "Death rate", "Health", "per 1,000", "RDEATH",
     "Deaths per 1,000 residents in the year ending July 1. This crude rate depends on the age structure."),
    ("births", "Births", "Population", "people", "BIRTHS", "Estimated births in the year ending July 1."),
    ("deaths", "Deaths", "Population", "people", "DEATHS", "Estimated deaths in the year ending July 1."),
    ("natural_population_change", "Natural population change", "Population", "people", "NATURALCHG",
     "Births less deaths in the year ending July 1."),
    ("net_migration", "Net migration", "Population", "people", "NETMIG",
     "Net domestic and international migration combined in the year ending July 1. Negative means net outmigration."),
    ("net_domestic_migration", "Net domestic migration", "Population", "people", "DOMESTICMIG",
     "Arrivals from other U.S. areas less departures to other U.S. areas in the year ending July 1."),
    ("net_international_migration", "Net international migration", "Population", "people", "INTERNATIONALMIG",
     "Net international migration in the year ending July 1."),
)


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        f.write(data)
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def stamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Bulk:
    """Content-addressed receipts. A failed source refresh never becomes a data gap."""
    def __init__(self, cache, offline):
        self.cache, self.offline = cache, offline
        self.receipts = {}

    def fetch(self, url, index=False):
        key = hashlib.sha256(url.encode()).hexdigest()
        meta = self.cache / f"{key}.json"
        prior = json.loads(meta.read_text(encoding="utf8")) if meta.exists() else {}
        cached = self.cache / prior["sha256"] if prior else None
        def cached_body():
            data = cached.read_bytes()
            if hashlib.sha256(data).hexdigest() != prior["sha256"]:
                raise ValueError(f"Cached checksum mismatch for {url}")
            return data

        if self.offline:
            if not cached or not cached.is_file():
                raise ValueError(f"Source missing from offline cache: {url}")
            self.receipts[url] = prior
            return cached_body()
        headers = {"User-Agent": "CivicAtlas-public-data/1.0"}
        if cached and cached.is_file():
            if prior.get("etag"):
                headers["If-None-Match"] = prior["etag"]
            if prior.get("lastModified"):
                headers["If-Modified-Since"] = prior["lastModified"]
        for attempt in range(3):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
                    data = r.read()
                    if not data or (not index and b"<html" in data[:1024].lower()):
                        raise ValueError(f"Unexpected file format for {url}")
                    received = int(r.headers.get("Content-Length") or len(data))
                    if len(data) != received:
                        raise ValueError(f"Incomplete file for {url}")
                    sha = hashlib.sha256(data).hexdigest()
                    receipt = {"url": url, "sha256": sha, "bytes": len(data), "retrievedAt": stamp(),
                               "lastModified": r.headers.get("Last-Modified"), "etag": r.headers.get("ETag")}
                    atomic_write(self.cache / sha, data)
                    atomic_write(meta, json.dumps(receipt).encode())
                    self.receipts[url] = receipt
                    return data
            except urllib.error.HTTPError as e:
                if e.code == 304 and prior and cached.is_file():
                    self.receipts[url] = prior
                    return cached_body()
                if e.code not in (408, 429, 500, 502, 503, 504) or attempt == 2:
                    raise
            except (OSError, ValueError):
                if attempt == 2:
                    raise
            time.sleep(2 ** attempt)
        raise RuntimeError(f"Could not retrieve {url}")


def acs_url(year, table):
    prefix = "prototype/" if year < 2021 else "table-based-SF/data/"
    return f"{ACS}{year}/{prefix}1YRData/acsdt1y{year}-{table.lower()}.dat"


def schema_labels(bulk, year):
    url = f"{ACS}{year}/table-based-SF/documentation/ACS{year}1YR_Table_Shells.txt"
    raw = bulk.fetch(url).decode("utf8")
    labels = {}
    for r in csv.DictReader(io.StringIO(raw), delimiter="|"):
        normalized = [re.sub(r"\b20\d{2}\b", "YYYY", r[k].lower().strip())
                      for k in ("Label", "Title", "Universe")]
        labels[r["Unique ID"]] = normalized
    return labels


def verify_new_schema(bulk, year):
    # Earlier vintages were checked during pilot validation. Use the official
    # table shells on future releases so moved cells cannot silently change meaning.
    reference = schema_labels(bulk, 2025)
    candidate = schema_labels(bulk, year)
    for metric in INDICATORS:
        lines = set(metric.cells)
        if metric.denominator is not None:
            lines.add(metric.denominator)
        for line in lines:
            key = f"{metric.table}_{line:03}"
            if key not in reference or candidate.get(key) != reference[key]:
                raise ValueError(f"{year} ACS definition changed at {key}. Review table shells before publishing.")


def geo_url(year):
    if year == 2018:
        return f"{ACS}2018/prototype/20181YRGeos.csv"
    if year == 2019:
        return f"{ACS}2019/prototype/Geos20191YR.csv"
    return f"{ACS}{year}/table-based-SF/documentation/Geos{year}1YR.txt"


def table_rows(data, table, year):
    reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")), delimiter="|")
    geo = "#GEO_ID" if year == 2018 else "GEO_ID"
    if geo not in (reader.fieldnames or ()) or len(reader.fieldnames) < 3:
        raise ValueError(f"Missing ACS columns for {year} {table}")
    rows = {}
    for row in reader:
        key = row[geo]
        if key and GEO.fullmatch(key):
            if key in rows:
                raise ValueError(f"Duplicate geography in {year} {table}: {key}")
            rows[key] = row
    if "0100000US" not in rows:
        raise ValueError(f"Missing national check row in {year} {table}")
    return rows


def column(table, line, kind, year):
    return f"{table}_{line:03}{kind}" if year == 2018 else f"{table}_{kind}{line:03}"


def geographies(geo_bytes, population, year, minimum):
    text = geo_bytes.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text), delimiter="," if year < 2021 else "|")
    result = {}
    for row in reader:
        raw = row.get("GEO_ID") or row.get("DADSID")
        if not raw or not GEO.fullmatch(raw):
            continue
        key = raw.split("US")[1]
        name = row["NAME"]
        if not key:
            item = {"id": "US", "name": "United States", "type": "nation", "abbr": "US"}
        elif len(key) == 2:
            item = {"id": f"state:{key}", "name": name, "type": "state", "abbr": row["STUSAB"].upper()}
        else:
            pop = population.get(raw, {}).get(column("B01003", 1, "E", year))
            if not pop or float(pop) < minimum:
                continue
            short = name.rsplit(", ", 1)[0]
            short = re.sub(r" (?:city|town|municipality)$", "", short)
            item = {"id": f"place:{key}", "name": short, "type": "city", "state": row["STUSAB"].upper(),
                    "officialName": name, "placeKind": "Census-designated place" if " CDP," in name else "Incorporated place or consolidated balance"}
        if raw in result:
            raise ValueError(f"Duplicate place {raw}")
        result[raw] = item
    if len([g for g in result.values() if g["type"] == "state"]) != 51 or "0100000US" not in result:
        raise ValueError("Geography file lacks a state, DC or national geography")
    return result


def num(cell):
    # All input ACS indicators in this adapter use nonnegative source estimates.
    if cell is None or cell.strip() in ("", ".", "N", "null"):
        return None
    v = float(cell)
    if not math.isfinite(v):
        raise ValueError(f"Non-finite source number: {cell}")
    return None if v < 0 else int(v) if v.is_integer() else v


def estimate(row, m, year):
    if row is None:
        return None, None, "Geography absent from this published table."
    nums, errors = [], []
    for line in m.cells:
        value = num(row[column(m.table, line, "E", year)])
        raw_error = row[column(m.table, line, "M", year)]
        if raw_error and raw_error.split(".")[0] == "-333333333":
            return None, None, "Median lies in an open-ended interval."
        if value is None:
            return None, None, "Census estimate unavailable, suppressed or inapplicable."
        nums.append(value)
        errors.append(num(raw_error))
    value = sum(nums)
    if m.denominator is None:
        return value, errors[0], None
    denominator = num(row[column(m.table, m.denominator, "E", year)])
    if not denominator:
        return None, None, "Denominator is zero or unavailable."
    if not 0 <= value <= denominator:
        raise ValueError(f"Invalid proportion for {m.id} ({year}): {value} / {denominator}")
    p = value / denominator
    denom_moe = num(row[column(m.table, m.denominator, "M", year)])
    moe = None
    if all(e is not None for e in errors) and denom_moe is not None:
        # ACS subset proportion approximation; summed disjoint cells use RSS.
        numerator_sq = sum(e * e for e in errors)
        weighted = (p * denom_moe) ** 2
        radicand = numerator_sq if p == 1 else numerator_sq - weighted
        if radicand < 0:
            radicand = numerator_sq + weighted
        moe = round(100 * math.sqrt(radicand) / denominator, 2)
    return round(100 * p, 2), moe, None


def acquire_acs(bulk, start, end, threshold):
    years = [y for y in range(start, end + 1) if y != 2020]
    if not years or years[0] < 2018:
        raise ValueError("The table-based adapter requires one or more standard 1-year releases beginning in 2018.")
    latest = years[-1]
    for year in years:
        if year > 2025:
            verify_new_schema(bulk, year)
    population = table_rows(bulk.fetch(acs_url(latest, "B01003")), "B01003", latest)
    regions = geographies(bulk.fetch(geo_url(latest)), population, latest, threshold)
    rows = {(geo, m.id): {"geo": g["id"], "metric": m.id, "points": [], "moe": []}
            for geo, g in regions.items() for m in INDICATORS}
    by_table = {}
    for m in INDICATORS:
        by_table.setdefault(m.table, []).append(m)

    def load_table(table, year):
        return table_rows(bulk.fetch(acs_url(year, table)), table, year)

    with ThreadPoolExecutor(max_workers=4) as pool:
        for year in range(start, end + 1):
            if year == 2020:
                for series in rows.values():
                    series["points"].append([year, None])
                    series["moe"].append(None)
                continue
            print(f"ACS {year}: {len(by_table)} tables, {len(regions)} geographies", flush=True)
            pending = {t: pool.submit(load_table, t, year) for t in by_table if (year, t) != (latest, "B01003")}
            for table, definitions in by_table.items():
                published = pending.pop(table).result() if table in pending else population
                for geo in regions:
                    obs = published.get(geo)
                    for m in definitions:
                        value, moe, gap = estimate(obs, m, year)
                        series = rows[geo, m.id]
                        series["points"].append([year, value])
                        series["moe"].append(moe)
                        if gap:
                            series.setdefault("gaps", {})[str(year)] = gap
    return list(regions.values()), list(rows.values())


def acquire_pep(bulk, vintage, geos):
    url = f"{PEP}2020-{vintage}/state/totals/NST-EST{vintage}-ALLDATA.csv"
    src = csv.DictReader(io.StringIO(bulk.fetch(url).decode("latin1")))
    allowed = {g["id"] for g in geos if g["type"] != "city"}
    seen, series = set(), []
    for row in src:
        level, code = row["SUMLEV"], row["STATE"]
        geo = "US" if level == "010" else f"state:{code}"
        if level not in ("010", "040") or geo not in allowed:
            continue
        if geo in seen:
            raise ValueError(f"Duplicate PEP geography: {geo}")
        seen.add(geo)
        for y in range(2021, vintage + 1):
            if int(row[f"BIRTHS{y}"]) - int(row[f"DEATHS{y}"]) != int(row[f"NATURALCHG{y}"]):
                raise ValueError(f"PEP natural change identity failed for {geo}, {y}")
            if int(row[f"INTERNATIONALMIG{y}"]) + int(row[f"DOMESTICMIG{y}"]) != int(row[f"NETMIG{y}"]):
                raise ValueError(f"PEP migration identity failed for {geo}, {y}")
        for ident, _, _, unit, field, _ in PEP_FIELDS:
            cast = float if unit == "per 1,000" else int
            points = [[y, round(cast(row[f"{field}{y}"]), 3)] for y in range(2021, vintage + 1)]
            series.append({"geo": geo, "metric": ident, "points": points})
    if seen != allowed:
        raise ValueError("PEP is missing required geographies")
    metrics = [{"id": i, "name": n, "category": c, "unit": u, "source": "pep", "description": d,
                "method": f"Direct Census PEP field {f}YYYY, vintage {vintage}.", "frequency": "Annual", "url": url}
               for i, n, c, u, f, d in PEP_FIELDS]
    return series, metrics, url


def discover(bulk, root, regex):
    index = bulk.fetch(root, index=True).decode()
    years = [int(y) for y in re.findall(regex, index, re.I)]
    if not years:
        raise ValueError(f"No annual release folders found at {root}")
    return max(years)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path, default=ROOT / "dist/data/census.json")
    p.add_argument("--cache", type=Path, default=Path.home() / ".cache/civic-atlas/census")
    p.add_argument("--offline", action="store_true", help="Replay verified raw files from the local cache.")
    p.add_argument("--start", type=int, default=2018)
    p.add_argument("--end", type=int, help="Pin the latest ACS year. Default discovers the latest release.")
    p.add_argument("--pep-vintage", type=int, help="Pin the PEP vintage. Default discovers the latest 2020s vintage.")
    p.add_argument("--minimum-place-population", type=int, default=100000)
    args = p.parse_args()
    if args.minimum_place_population < 0:
        p.error("Population cutoff must be nonnegative")
    bulk = Bulk(args.cache, args.offline)
    end = args.end or discover(bulk, ACS, r'href="(20\d\d)/"')
    vintage = args.pep_vintage or discover(bulk, PEP, r'href="2020-(20\d\d)/"')
    geos, series = acquire_acs(bulk, args.start, end, args.minimum_place_population)
    pep_series, pep_metrics, pep_url = acquire_pep(bulk, vintage, geos)
    metrics = [m.record(end) for m in INDICATORS] + pep_metrics
    dataset = {
        "sources": [
            {"id": "acs", "name": "American Community Survey", "agency": "U.S. Census Bureau", "url": ACS_SITE,
             "description": f"Standard annual ACS 1-year detailed estimates, {args.start}–{end}. The 2020 standard release is unavailable. Income and housing dollar amounts use each survey year's dollars.",
             "period": f"{args.start}–{end}", "frequency": "Annual", "missingPeriods": {"2020": GAP_2020},
             "geography": f"U.S., 50 states and DC, and Census places with at least {args.minimum_place_population:,} residents in the {end} ACS. Place boundaries follow each year's publication.",
             "uncertainty": "Each series includes a 90% margin of error aligned to its estimates. Derived percentage margins are approximated from source cells. A null margin is unavailable or inapplicable, including for controlled estimates.",
             "methodologyUrl": "https://www.census.gov/programs-surveys/acs/guidance/comparing-acs-data.html"},
            {"id": "pep", "name": "Population Estimates Program", "agency": "U.S. Census Bureau", "url": pep_url,
             "description": f"State components of population change, Vintage {vintage}. Each observation covers the 12 months ending July 1. The partial April–July 2020 interval is excluded.",
             "period": f"2021–{vintage}", "frequency": "Annual", "geography": "United States, 50 states and DC, from the state totals file.", "methodologyUrl": PEP_SITE}
        ],
        "geographies": geos, "metrics": metrics, "series": series + pep_series,
        "retrievedAt": max(r["retrievedAt"] for r in bulk.receipts.values()), "generatedAt": stamp(),
        "receipts": [bulk.receipts[k] for k in sorted(bulk.receipts)],
    }
    for source, prefix in zip(dataset["sources"], (ACS, PEP)):
        source["retrievedAt"] = max(r["retrievedAt"] for url, r in bulk.receipts.items() if url.startswith(prefix))
    dataset["validation"] = {"geographies": dict(Counter(g["type"] for g in geos)), "indicators": len(metrics),
                             "observations": sum(v is not None for s in dataset["series"] for _, v in s["points"]),
                             "explicitGaps": sum(v is None for s in dataset["series"] for _, v in s["points"]),
                             "rawFiles": len(bulk.receipts)}
    atomic_write(args.output, json.dumps(dataset, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode())
    print(f"{args.output}: {dataset['validation']}", flush=True)


if __name__ == "__main__":
    main()
