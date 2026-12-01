"""Acquire final annual Census Building Permits Survey records for the ACS place cohort."""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import openpyxl
import xlrd

if __package__:
    from . import census
else:
    import census


BASE = "https://www2.census.gov/econ/bps/"
WEBSITE = "https://www.census.gov/construction/bps/"
REGIONS = {"ne": "Northeast", "mw": "Midwest", "so": "South", "we": "West"}
NYC = "place:3651000"
BOROUGHS = {
    ("005", "bronx borough"), ("047", "brooklyn borough"), ("061", "manhattan borough"),
    ("081", "queens borough"), ("085", "staten island borough"),
}
NO_MATCH = "No exact permit-office FIPS and boundary match for this Census place."
UNKNOWN_NOTE = "Annual Census coverage footnote unavailable for this permit office."
BROAD_AREA = "Permit-office coverage differs from the city or could not be confirmed as coterminous."
METRICS = (
    ("new_housing_units_authorized", "Housing units authorized", "units", "New privately owned housing units authorized in all four residential structure-size groups."),
    ("residential_buildings_authorized", "Residential buildings authorized", "buildings", "New privately owned residential buildings authorized. A building can contain multiple housing units."),
    ("residential_permit_valuation", "Authorized residential construction valuation", "USD", "Estimated value of the authorized structures as recorded on permits, in current dollars. Construction expenditure and sale prices are different measures."),
    ("single_family_units_authorized", "Units authorized in single-unit buildings", "units", "New housing units authorized in one-unit structures, including attached and detached single-family homes."),
    ("two_unit_structure_units", "Units authorized in two-unit buildings", "units", "New housing units authorized in two-unit residential structures."),
    ("three_four_unit_structure_units", "Units authorized in 3–4 unit buildings", "units", "New housing units authorized in structures containing three or four housing units."),
    ("five_plus_units_authorized", "Units authorized in 5+ unit buildings", "units", "New housing units authorized in structures containing at least five units."),
    ("five_plus_unit_share", "Share authorized in 5+ unit buildings", "%", "Housing units authorized in structures with at least five units divided by all authorized housing units."),
    ("reported_authorized_units", "Reported-only authorized housing units", "units", "Authorized housing units in the Census reported-only columns, including administrative and equivalent sources. Excludes Census imputation for missing reports."),
    ("reported_authorized_unit_share", "Reported share of authorized housing units", "%", "Reported-only unit count divided by the estimate including imputation. This measures the share of estimated units represented by reported activity."),
)


def urls_in(data, pattern):
    return re.findall(r'href="(' + pattern + r')"', data.decode("utf8"), re.I)


def cohort(bulk, year):
    raw = bulk.fetch(census.acs_url(year, "B01003"))
    population = census.table_rows(raw, "B01003", year)
    regions = census.geographies(bulk.fetch(census.geo_url(year)), population, year, 100000)
    return {g["id"]: g for g in regions.values()}


def supplied_cohort(path, year):
    payload = json.loads(path.read_text("utf-8-sig"))
    rows = payload.get("geographies", payload) if isinstance(payload, dict) else payload
    if isinstance(rows, dict):
        rows = list(rows.values())
    if not isinstance(rows, list):
        raise ValueError("The supplied Census cohort must contain a geography array or map.")
    regions = {}
    for record in rows:
        gid = record["id"]
        if gid in regions or not re.fullmatch(r"US|state:\d{2}|place:\d{7}", gid):
            raise ValueError(f"Duplicate or unsupported cohort identifier: {gid}")
        kind = "nation" if gid == "US" else "city" if gid.startswith("place:") else "state"
        if not record.get("name") or (kind == "city" and not record.get("state")):
            raise ValueError(f"Incomplete cohort geography {gid}")
        regions[gid] = {k: record[k] for k in ("id", "name", "state", "abbr", "officialName", "placeKind") if k in record}
        regions[gid]["type"] = kind
    if "US" not in regions or sum(g["type"] == "state" for g in regions.values()) != 51:
        raise ValueError("Supplied Census cohort lacks the United States, 50 states or DC.")
    if year is None and isinstance(payload, dict):
        sources = payload.get("sources", [])
        if isinstance(sources, dict):
            sources = sources.values()
        acs = next((s for s in sources if s.get("id") == "acs"), {})
        match = re.search(r"(20\d{2})$", acs.get("period", ""))
        if match:
            year = int(match[1])
        else:
            year = payload.get("cohortYear")
    return regions, year


def excel_rows(data, sheet_index=0):
    if data.startswith(b"PK"):
        wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        try:
            yield from wb.worksheets[sheet_index].values
        finally:
            wb.close()
    else:
        wb = xlrd.open_workbook(file_contents=data, on_demand=True)
        try:
            sheet = wb.sheet_by_index(sheet_index)
            for i in range(sheet.nrows):
                yield sheet.row_values(i)
        finally:
            wb.release_resources()


def coverage_notes(data):
    rows = excel_rows(data)
    header = [str(x or "").strip().lower() for x in next(rows)]
    expected = ["state code", "county", "bpo id", "footnote"]
    if not all(col in header for col in expected):
        raise ValueError("Census annual BPS coverage workbook changed columns")
    indexes = [header.index(c) for c in expected]
    out = defaultdict(list)
    for row in rows:
        vals = [str(row[i] or "").strip() for i in indexes]
        if not vals[0] or not vals[3]:
            continue
        ids = tuple(v.removesuffix(".0").zfill(n) for v, n in zip(vals, (2, 3, 6)))
        note = " ".join(vals[3].split())
        if note not in out[ids]:
            out[ids].append(note)
    return {k: " ".join(notes) for k, notes in out.items()}


def scoped_note(note):
    """Recognize notes explicitly consistent with an entire single municipality."""
    text = note.lower().replace("st.", "saint").replace("ste.", "sainte")
    # Some Census notes put a decimal area measurement in a sentence.
    parts = re.split(r"\.(?=\s+[a-z]|$)", text)
    patterns = (
        r"the main (?:portion|part) of .+ located in .+ (?:issues (?:the )?permits for|covers) the other portions? in .+",
        r"(?:permit system|the city of .+) (?:also covers .+, with which it is coextensive|is coextensive with .+)",
        r"(?:permit system|the city) (?:also covers an additional|de-annexed|annexed) [\d.,]+ (?:squared? )?miles? of (?:annexed )?land.*\(\d{4}\)",
        r"permit system no longer covers .+ which was processed as a deleted entity",
        r"previously published as .+\(\d{4}\)",
    )
    return all(any(re.fullmatch(p, part.strip()) for p in patterns) for part in parts if part.strip())


def row_iterator(data, year, state):
    rows = csv.reader(io.StringIO(data.decode("latin1")))
    headers = [s.strip().lower() for s in next(rows)]
    detail = [s.strip().lower() for s in next(rows)]
    offset = 5 if state else 17
    if (len(detail) != offset + 24 or detail[offset:] != ["bldgs", "units", "value"] * 8
            or headers[1] != ("fips" if state else "state")
            or (not state and headers[5] != "fips place")):
        raise ValueError(f"Unexpected BPS annual {'state' if state else 'place'} columns in {year}")
    for raw in rows:
        r = [cell.strip() for cell in raw]
        if not any(r):
            continue
        if len(r) != len(detail) or r[0] not in {str(year), f"{year}99"}:
            raise ValueError(f"Incorrect BPS row width or annual period in {year}: {r[:5]}")
        yield r


def number(s):
    if s in {"", ".", "(X)", "(D)", "NA", "N/A", "-"}:
        return None
    n = int(s)
    if n < 0:
        raise ValueError(f"Unexpected negative BPS code {s}")
    return n


def total(items):
    items = tuple(items)
    return None if any(x is None for x in items) else sum(items)


def percentage(numerator, denominator):
    return None if numerator is None or not denominator else round(100 * numerator / denominator, 2)


def measurements(rows, state):
    offset = 5 if state else 17
    cells = [total(number(r[i]) for r in rows) for i in range(offset, offset + 24)]
    buildings, units, value = (total(cells[i:12:3]) for i in range(3))
    reported = total(cells[13:24:3])
    if state and value is not None:
        value *= 1000
    values = (units, buildings, value, *cells[1:12:3], percentage(cells[10], units), reported, percentage(reported, units))
    return {m[0]: v for m, v in zip(METRICS, values)}


def normalized_name(name):
    text = re.sub(r"\s+(?:city|town|municipality|urban county)$", "", name.strip(), flags=re.I)
    text = re.sub(r"^Municipality of |\s*\([^)]*\)$", "", text, flags=re.I)
    return re.sub(r"[^a-z0-9]", "", text.lower())


def geography_match(geo, rows, notes):
    if not rows:
        return NO_MATCH, []
    if geo["id"] == NYC:
        if len(rows) != 5 or {(r[3], r[16].lower()) for r in rows} != BOROUGHS:
            return "The exact five NYC borough permit offices are incomplete or ambiguous.", []
    elif len(rows) != 1:
        return "Multiple permit offices share the place identifier and boundaries are unresolved.", []
    found = []
    for r in rows:
        note = notes.get((r[1], r[3], r[2]))
        if note:
            found.append(note)
        historic_marker = re.search(r"[#@]|\(N\)", r[16], re.I)
        if (r[10] not in ("", "0") or historic_marker) and not note:
            return UNKNOWN_NOTE, found
        if note and not scoped_note(note):
            return BROAD_AREA, found
        if geo["id"] != NYC:
            name = re.sub(r"\s+" + geo.get("state", "") + "$", "", r[16])
            if normalized_name(name) != normalized_name(geo["name"]):
                return NO_MATCH, found
    return None, found


def reconcile_workbook(bulk, year, geos, facts):
    index = bulk.fetch(WEBSITE + "statemonthly.html", index=True)
    links = urls_in(index, rf'https://www\.census\.gov/construction/bps/xls/stateannual_{year}99\.xlsx?')
    if not links:
        return {"status": "Annual companion workbook not listed", "year": year}
    url = links[0]
    raw = bulk.fetch(url)
    def label(n):
        return re.sub(r"[^a-z]", "", str(n).lower())
    dictionary = {label(g["name"]): gid for gid, g in geos.items() if g["type"] != "city"}
    observed = []
    for sheet, fields in enumerate((("new_housing_units_authorized", "single_family_units_authorized",
                                    "two_unit_structure_units", "three_four_unit_structure_units", "five_plus_units_authorized"),
                                   ("residential_permit_valuation",))):
        matched = set()
        for row in excel_rows(raw, sheet):
            if not row:
                continue
            # Annual workbook labels begin in the first populated cell.
            data = [v for v in row if v is not None and str(v).strip() != ""]
            gid = dictionary.get(label(data[0])) if data else None
            if not gid:
                continue
            if gid in matched:
                raise ValueError(f"Duplicate benchmark row in {url}: {gid}")
            matched.add(gid)
            for i, mid in enumerate(fields, start=1):
                expected = int(data[i])
                factor = 1000 if sheet == 1 else 1
                # State dollar components are independently rounded to thousands.
                tolerance = 2000 if sheet == 1 else 0
                if abs(facts[gid][year][mid] - expected * factor) > tolerance:
                    raise ValueError(f"BPS differs from companion workbook: {year} {gid} {mid}")
        if len(matched) != 52:
            raise ValueError(f"Missing benchmark rows in {url}, sheet {sheet + 1}, found {len(matched)}")
        observed.append(len(matched) * len(fields))
    return {"status": "Reconciled", "year": year, "checkedValues": sum(observed), "url": url}


def build(bulk, first, last, cohort_year, cohort_path=None):
    state_index = bulk.fetch(BASE + "State/", index=True)
    available = {int(name[2:6]): BASE + "State/" + name for name in urls_in(state_index, r"st\d{4}a\.txt")}
    last = last or max(available)
    if first < 2010 or last < first or any(y not in available for y in range(first, last + 1)):
        raise ValueError("Expected a continuous range of final annual state files from 2010 onward")
    years = list(range(first, last + 1))
    if cohort_path:
        geos, cohort_year = supplied_cohort(cohort_path, cohort_year)
    else:
        if cohort_year is None:
            cohort_year = census.discover(bulk, census.ACS, r'href="(20\d\d)/"')
        geos = cohort(bulk, cohort_year)
    cohort_digest = hashlib.sha256(json.dumps(geos, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    index = bulk.fetch(BASE + "Place/", index=True)
    note_urls = {int(name[8:12]): BASE + "Place/" + name for name in urls_in(index, r"footnote\d{4}\.xlsx?")}
    # The pilot's final annual regional layout is confirmed through 2025.
    # Check the combined directory for a final annual replacement in subsequent years.
    combined = {}
    if last > 2025:
        folder = BASE + "Place/Combined%20Regions/"
        combined = {int(name[2:6]): folder + name for name in urls_in(bulk.fetch(folder, index=True), r"pl\d{4}a\.txt")}
    files = {}
    for y in years:
        groups = ({"all": combined[y]} if y in combined else
                  {abbr: f"{BASE}Place/{name}%20Region/{abbr}{y}a.txt" for abbr, name in REGIONS.items()})
        files[y] = {"state": available[y], **groups}
        if y in note_urls:
            files[y]["coverageNotes"] = note_urls[y]
    facts, audits = defaultdict(dict), defaultdict(dict)
    footnotes = {"imputation": "The Census estimate includes units beyond its reported-only total.",
                 "nyc_boroughs": "Whole city constructed by summing the five distinct borough permit offices with the New York city FIPS code.",
                 "us_valuation_2025": "The annual Census ASCII file and the Census state valuation workbook both total $379.051 billion. The 2025 Annual Highlights PDF quotes $378.99 billion. This series uses the tabular estimate."}
    place_groups = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for y in years:
            payload = {k: pool.submit(bulk.fetch, url) for k, url in files[y].items()}
            notes = coverage_notes(payload["coverageNotes"].result()) if y in note_urls else {}
            expected = {gid for gid, g in geos.items() if g["type"] != "city"}
            seen = set()
            for r in row_iterator(payload["state"].result(), y, True):
                gid = "US" if r[1] == "US" else "state:" + r[1]
                if gid not in expected:
                    continue
                if gid in seen:
                    raise ValueError(f"Duplicate BPS state row in {y}: {gid}")
                seen.add(gid)
                facts[gid][y] = measurements([r], True)
            if seen != expected:
                raise ValueError(f"Incomplete BPS national or state rows in {y}")
            for k in ("new_housing_units_authorized", "residential_buildings_authorized", "reported_authorized_units"):
                from_states = total(facts[gid][y][k] for gid in seen if gid != "US")
                if from_states != facts["US"][y][k]:
                    raise ValueError(f"BPS state and national {k} totals differ in {y}")
            offices = defaultdict(list)
            for group, future in payload.items():
                if group in ("state", "coverageNotes"):
                    continue
                for r in row_iterator(future.result(), y, False):
                    gid = "place:" + r[1] + r[5]
                    if gid in geos:
                        offices[gid].append(r)
                        place_groups.setdefault(gid, {})[y] = group
            for gid, g in geos.items():
                if g["type"] != "city":
                    continue
                matched_offices = offices[gid]
                gap, messages = geography_match(g, matched_offices, notes)
                audit = {"offices": [r[2] for r in matched_offices], "monthsReported": [r[15] for r in matched_offices]}
                if gap:
                    audit["gap"] = gap
                else:
                    facts[gid][y] = measurements(matched_offices, False)
                    if any(not m.isdigit() or not 0 <= int(m) <= 12 for m in audit["monthsReported"]):
                        raise ValueError(f"Invalid months reported for {gid} in {y}")
                    nmonths = min(map(int, audit["monthsReported"]))
                    if nmonths < 12:
                        code = f"months_{nmonths}"
                        footnotes[code] = f"The least complete contributing permit office has {nmonths} of 12 months of reported residential data. Compare reported-only and imputation-inclusive unit totals."
                        audit.setdefault("notes", []).append(code)
                for msg in messages:
                    code = "scope_" + hashlib.sha256(msg.encode()).hexdigest()[:14]
                    footnotes[code] = msg
                    audit.setdefault("notes", []).append(code)
                audits[gid][y] = audit
            print(f"BPS {y}: {sum(y in facts[gid] for gid in geos if gid.startswith('place:'))} verified places", flush=True)
    metrics = [{"id": k, "name": n, "unit": u, "category": "Housing", "source": "census_bps", "description": d,
                "method": "Final calendar-year authorizations of new privately owned residential construction in permit-issuing areas.",
                "frequency": "Annual", "breaks": [y for y in (2014, 2023) if y in years],
                "caveat": "Permits can precede construction or expire. The survey universe changed in 2014 and began annual updates in 2023. Census revised its monthly imputation procedure in 2025."}
               for k, n, u, d in METRICS]
    series = []
    for gid, g in geos.items():
        if not facts[gid]:
            continue
        for k, _, _, _ in METRICS:
            s = {"geo": gid, "metric": k, "points": []}
            if gid in place_groups:
                # Resolve the observation URL through files[year][sourceGroup],
                # or the "all" entry after Census publishes combined files.
                groups = set(place_groups[gid].values()) - {"all"}
                if len(groups) > 1:
                    raise ValueError("Place unexpectedly crosses Census regions")
                s["sourceGroup"] = next(iter(groups), "all")
            else:
                s["sourceGroup"] = "state"
            flags = defaultdict(list)
            for y in years:
                f = facts[gid].get(y, {})
                val = f.get(k)
                s["points"].append([y, val])
                audit = audits.get(gid, {}).get(y, {})
                if val is None:
                    reason = audit.get("gap")
                    if not reason:
                        reason = "Share undefined because zero units were authorized." if f.get("new_housing_units_authorized") == 0 and k.endswith("share") else "An input value is unavailable in the Census file."
                    s.setdefault("gaps", {})[y] = reason
                if f.get("reported_authorized_unit_share") is not None and f["reported_authorized_unit_share"] < 100:
                    flags["imputation"].append(y)
                if gid == NYC and f:
                    flags["nyc_boroughs"].append(y)
                if gid == "US" and k == "residential_permit_valuation" and y == 2025 and val == 379050517000:
                    flags["us_valuation_2025"].append(y)
                for note in audit.get("notes", []):
                    flags[note].append(y)
            if flags:
                s["flags"] = dict(flags)
            series.append(s)
    checks = {"years": years, "cohortYear": cohort_year, "cohortSha256": cohort_digest,
              "eligiblePlaces": sum(g["type"] == "city" for g in geos.values()),
              "placesWithData": sum(bool(facts[gid]) for gid in geos if gid.startswith("place:")),
              "latestPlaces": sum(last in facts[gid] for gid in geos if gid.startswith("place:")),
              "lastYearUsUnits": facts["US"][last]["new_housing_units_authorized"],
              "companionWorkbook": reconcile_workbook(bulk, last, geos, facts),
              "observations": sum(v is not None for s in series for _, v in s["points"]),
              "explicitGaps": sum(v is None for s in series for _, v in s["points"])}
    downloaded = max(r["retrievedAt"] for r in bulk.receipts.values())
    source = {"id": "census_bps", "name": "Building Permits Survey", "agency": "U.S. Census Bureau",
              "url": WEBSITE + "annual.html", "methodologyUrl": WEBSITE + "methodology.html",
              "description": "Final annual estimates of residential authorizations. Estimated totals include Census imputation. Reported-only records permit a separate check on that contribution.",
              "period": f"{first}–{last}", "frequency": "Annual", "retrievedAt": downloaded, "files": files, "footnotes": footnotes,
              "geography": f"United States, 50 states and DC, and directly matched permit offices for the selected ACS {cohort_year or ''} place cohort. Five identified boroughs are aggregated for New York City."}
    return {"geographies": list(geos.values()), "sources": [source], "metrics": metrics, "series": series,
            "validation": checks, "placeCoverageAudit": audits, "generatedAt": census.stamp(), "retrievedAt": downloaded,
            "receipts": [bulk.receipts[u] for u in sorted(bulk.receipts)]}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path, default=census.ROOT / "dist/data/permits.json")
    p.add_argument("--cache", type=Path, default=Path.home() / ".cache/civic-atlas/permits")
    p.add_argument("--offline", action="store_true")
    p.add_argument("--start", type=int, default=2010)
    p.add_argument("--end", type=int)
    p.add_argument("--cohort-year", type=int)
    p.add_argument("--cohort", type=Path, help="Fresh Census bundle or geography array/map used to freeze the release cohort.")
    args = p.parse_args()
    data = build(census.Bulk(args.cache, args.offline), args.start, args.end, args.cohort_year, args.cohort)
    census.atomic_write(args.output, json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode())
    print(f"{args.output}: {data['validation']}")


if __name__ == "__main__":
    main()
