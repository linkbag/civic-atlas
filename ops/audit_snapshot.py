"""Verify one Civic Atlas snapshot and optionally export its geography coverage."""
import argparse
import csv
import hashlib
import io
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
STATE_CODES = dict(zip(
    "01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56".split(),
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split()))
NAMED = {
    "0455000":"Phoenix", "0644000":"Los Angeles", "0666000":"San Diego", "0667000":"San Francisco",
    "0820000":"Denver", "1150000":"Washington", "1245000":"Miami", "1714000":"Chicago",
    "2507000":"Boston", "3611000":"Buffalo", "3651000":"New York", "4260000":"Philadelphia",
    "4805000":"Austin", "4835000":"Houston", "5363000":"Seattle",
}
MUNICIPAL = {"ca_sco_city_ftr":"CA", "ny_osc_city_afr":"NY", "ma_dls_schedule_a":"MA"}
STATE_ONLY = {"pep", "bea-regional", "fhfa-hpi", "cdc_nvss", "census_trade", "census_state_finance"}
EXPLICIT_GAPS = {"acs", "census_bps", "cdc_places", *MUNICIPAL}
TRANSPORT = {"retrievedAt", "retrieved", "generatedAt", "attemptedAt", "etag", "lastModified"}


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def unique_pairs(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), "Duplicated JSON object key")
    return result


def read(path):
    try:
        return json.loads(path.read_bytes(), object_pairs_hook=unique_pairs)
    except ValueError as error:
        raise ValueError(f"{path.name}: {error}") from error


def encoded(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def semantic(value):
    if isinstance(value, dict):
        return {k: semantic(value[k]) for k in sorted(value) if k not in TRANSPORT}
    if isinstance(value, list):
        return [semantic(v) for v in value]
    return value


def finite(value):
    return type(value) in (float, int) and math.isfinite(value)


def snapshot(location):
    if location.is_file():
        require(location.name == "current.json", "Select a data directory, current.json or immutable release directory")
        location = location.parent
    if (location/"current.json").is_file():
        pointer = read(location/"current.json")
        require(re.fullmatch(r"[a-f0-9]{20}", pointer["release"]), "Unexpected release identifier")
        folder = location/"releases"/pointer["release"]
    else:
        folder = location
        pointer = None
    manifest = read(folder/"manifest.json")
    public = {k:v for k,v in manifest.items() if k != "sha256"}
    require(pointer is None or public == pointer, "Manifest and active pointer disagree")
    require(folder.name == public["release"], "Immutable directory and release ID disagree")
    hashes = manifest["sha256"]
    if public.get("addressVersion") == 1:
        address = hashlib.sha256(encoded([public.get("previous"), hashes])).hexdigest()[:20]
        require(address == public["release"], "Manifest address mismatch")
    actual = {p.relative_to(folder).as_posix() for p in folder.rglob("*.json") if p != folder/"manifest.json"}
    require(actual == hashes.keys(), "Manifest has extra or missing JSON files")
    for name in actual:
        require(hashlib.sha256((folder/name).read_bytes()).hexdigest() == hashes[name], f"Digest mismatch for {name}")
    return folder, public, actual


def cohort_check(catalog, audit, population, cities, cache):
    statement = catalog["sources"]["acs"]["geography"]
    match = re.search(r"at least ([\d,]+) residents in the (20\d\d) ACS", statement)
    require(match, "ACS cohort threshold or vintage is unspecified")
    floor, year = int(match[1].replace(",", "")), int(match[2])
    for gid in cities:
        value = dict(population[gid]).get(year)
        require(finite(value) and value >= floor, f"{gid} outside the {year} ACS population cohort")
    receipts = [r for r in audit["census"]["receipts"] if r["url"].endswith(f"acsdt1y{year}-b01003.dat")]
    require(len(receipts) == 1, "Missing or ambiguous cohort population release receipt")
    digest = receipts[0]["sha256"]
    raw = (cache or Path.home()/".cache/civic-atlas/census")/digest
    if not raw.exists():
        require(cache is None, f"Requested Census cache lacks {digest}")
        return year, floor, "included places verified; full ACS population file unavailable locally"
    body = raw.read_bytes()
    require(hashlib.sha256(body).hexdigest() == digest, "Source population file checksum mismatch")
    qualified = {}
    for row in csv.DictReader(io.StringIO(body.decode("utf-8-sig")), delimiter="|"):
        raw_id = row["GEO_ID"]
        if re.fullmatch(r"1600000US\d{7}", raw_id) and raw_id[9:11] in STATE_CODES:
            value = int(row["B01003_E001"])
            if value >= floor:
                gid = "place:" + raw_id[9:]
                require(gid not in qualified, f"Duplicated ACS place {gid}")
                qualified[gid] = value
    require(qualified.keys() == cities, "Cohort differs from the qualifying universe in the checksummed ACS population file")
    require(all(dict(population[gid])[year] == n for gid,n in qualified.items()), "Snapshot population differs from ACS")
    return year, floor, "full qualifying universe verified against checksummed ACS source"


def check_points(points, label, periods):
    require(isinstance(points, list) and points, f"Empty series: {label}")
    for pair in points:
        require(isinstance(pair, list) and len(pair) == 2, f"Invalid observation: {label}")
        date, value = pair
        require(periods(date) and (value is None or finite(value)), f"Invalid period or value: {label} {date}")
    dates = [p[0] for p in points]
    require(dates == sorted(set(dates)), f"Unordered or duplicate periods: {label}")


def annual_notes(series, source, metric, label, counter):
    pts = series["points"]
    values = {str(y):v for y,v in pts}
    for key in ("gaps", "missingReasons"):
        for y, note in series.get(key, {}).items():
            require(y in values and values[y] is None and isinstance(note,str) and note.strip(), f"Invalid gap note: {label}/{y}")
    flags = series.get("flags", {})
    for code, years in flags.items():
        require(source.get("footnotes",{}).get(code) and years and len(set(years)) == len(years)
                and all(str(y) in values for y in years), f"Invalid annual flag: {label}/{code}")
    if metric["source"] in EXPLICIT_GAPS:
        noted = set(series.get("gaps", {})) | set(series.get("missingReasons", {})) | set(source.get("missingPeriods", {}))
        require({y for y,v in values.items() if v is None} <= noted, f"Unexplained annual gap: {label}")
    if metric["source"] == "acs":
        require("moe" in series, f"Missing ACS margin array: {label}")
    if metric["source"] == "cdc_places":
        require("ci95" in series, f"Missing PLACES interval array: {label}")
    for key in ("moe", "ci95"):
        if key not in series:
            continue
        require(len(pts) == len(series[key]), f"Unaligned {key}: {label}")
        for (year, value), item in zip(pts, series[key]):
            if key == "moe":
                if item is None:
                    continue
                require(finite(item) and item >= 0 and value is not None, f"Invalid MOE: {label}/{year}")
            else:
                require(isinstance(item, list) and len(item) == 2, f"Invalid 95% CI shape: {label}/{year}")
                if value is None:
                    require(item == [None, None], f"Interval on missing value: {label}/{year}")
                    continue
                require(all(map(finite,item)) and item[0] <= value <= item[1], f"Invalid 95% CI: {label}/{year}")
                if metric["source"] == "cdc_places":
                    require(0 <= item[0] <= item[1] <= 100, f"Prevalence interval beyond 0–100: {label}/{year}")
            counter[key] += 1


def source_boundary(sid, gid, geo, audits):
    if sid in STATE_ONLY:
        require(geo["type"] in {"nation", "state"}, f"National/state series on a city: {sid}/{gid}")
    if sid == "census_state_finance":
        require(gid != "state:11", "DC attributed a state-government financial statement")
    if sid in {"nyc_ibo_history", "nyc_dof_sales"}:
        require(gid == "place:3651000", f"NYC data outside NYC: {gid}")
    if sid == "cdc_places":
        require(geo["type"] == "city", f"Place model attached to wrong government level: {gid}")
    if sid in MUNICIPAL:
        cross = audits["municipal"]["crosswalk"].get(gid, {})
        require(geo["type"] == "city" and geo["state"] == MUNICIPAL[sid] == cross.get("state")
                and cross.get("censusName") == geo["officialName"] and cross.get("code")
                and geo["placeKind"] != "Census-designated place", f"Wrong municipal filing jurisdiction: {sid}/{gid}")


def monitor_check(pulse, geos, rows):
    sources = {s["id"]:s for s in pulse["sources"]}
    metrics = {m["id"]:m for m in pulse["metrics"]}
    require(len(metrics) == len(pulse["metrics"]) and len(sources) == len(pulse["sources"]), "Duplicated monitor definition")
    seen, counts = set(), Counter()
    for s in pulse["series"]:
        gid, mid, pts = s["geo"], s["metric"], s["points"]
        require(gid in geos and mid in metrics and (gid,mid) not in seen, f"Unexpected monitor series {gid}/{mid}")
        seen.add((gid,mid))
        m = metrics[mid]
        require(m.get("source") in sources, f"Missing monitor source for {mid}")
        frequency = m["frequency"].lower()
        require(frequency in ("monthly", "quarterly"), f"Unsupported monitor frequency {frequency}")
        fmt = r"\d{4}-(?:0[1-9]|1[0-2])" if frequency == "monthly" else r"\d{4}-Q[1-4]"
        check_points(pts, gid+"/"+mid, lambda v: isinstance(v,str) and re.fullmatch(fmt,v))
        if mid == "unemployment_nsa_city_monthly":
            require(gid.startswith("place:") and s.get("sourceSeriesId") == "LAUCT"+gid[6:]+"00000003", f"Wrong whole-place LAUS source series: {gid}")
        if mid == "unemployment_sa_monthly":
            require(gid.startswith("state:") and s.get("sourceSeriesId") == "LASST"+gid[6:]+"0000000000003", f"Wrong state LAUS series: {gid}")
        if m["source"] == "fhfa-hpi-quarterly":
            require(geos[gid]["type"] == "state", f"FHFA state monitor attributed to {gid}")
        dates = dict(pts)
        require(all(p in dates and isinstance(note,str) and note.strip() for p,note in s.get("footnotes",{}).items()), f"Invalid monitor footnote: {gid}/{mid}")
        valid = [p for p,v in pts if v is not None]
        if "latestValidPeriod" in s:
            require(s["latestValidPeriod"] == max(valid,default=None), f"Wrong latest monitor period: {gid}/{mid}")
        gaps = len(pts) - len(valid)
        counts["monitorObservations"] += len(valid)
        counts["monitorGaps"] += gaps
        row = rows[gid]
        row["monitorNumeric"] += len(valid)
        row["monitorGaps"] += gaps
        if valid:
            row["monitorLatest"][mid] = max(valid)
    for gid,geo in geos.items():
        require(set(geo.get("monitorMetrics",[])) == rows[gid]["monitorLatest"].keys(), f"Monitor coverage metadata mismatch: {gid}")
    pulse_geos = {g["id"] for g in pulse["geographies"]}
    require(len(pulse_geos) == len(pulse["geographies"]) and pulse_geos == {gid for gid,_ in seen}, "Mismatch in monitor geography roster")
    states = {"state:"+fips for fips in STATE_CODES}
    places = {gid for gid,g in geos.items() if g["type"] == "city"}
    for mid, m in metrics.items():
        covered = {gid for gid, key in seen if key == mid}
        if m["source"] in {"bls-laus-monthly", "fhfa-hpi-quarterly"}:
            require(covered == states, f"State monitor coverage mismatch: {mid}")
        if mid == "unemployment_nsa_city_monthly":
            unmatched = {"place:"+code for code in pulse["validation"]["cityNoExactBlsMatch"]}
            require(not (unmatched & covered) and covered | unmatched == places, "Whole-place LAUS coverage differs from its match ledger")
    require(counts["monitorObservations"] == pulse["validation"]["observations"] and
            counts["monitorGaps"] == pulse["validation"]["explicitGaps"], "Monitor acquisition counts disagree")
    counts["monitorMetrics"] = len(metrics)
    return counts


def coverage_ledgers(audits, cities, indexes):
    economy = audits["economy"]["validation"]
    missing_labor = {"place:"+code for code in economy["placesWithoutExactBlsGeography"]}
    require(cities - missing_labor == cities.intersection(indexes["unemployment_rate"]),
            "Annual LAUS whole-place coverage differs from its match ledger")
    health = audits["healthplaces"]["validation"]
    health_ids = cities.intersection(indexes["places_access2"])
    require(health["matchedPlaces"] == len(health_ids) and health["cohortPlaces"] == len(cities), "CDC place match ledger disagrees")
    permits = audits["permits"]["placeCoverageAudit"]
    require(permits.keys() == cities, "Permit office matching ledger does not cover the full cohort")
    for gid, records in permits.items():
        published = dict(indexes["new_housing_units_authorized"].get(gid, []))
        require(set(map(str,published)) <= records.keys(), f"Missing permit office boundary checks: {gid}")
        for year, proof in records.items():
            value = published.get(int(year))
            if proof.get("gap"):
                require(value is None, f"Permit value assigned despite an unresolved office boundary: {gid}/{year}")
            if value is not None:
                offices = proof["offices"]
                require(offices and len(set(offices)) == len(offices) and all(re.fullmatch(r"\d{6}", x) for x in offices),
                        f"Missing or duplicate permit office identifier: {gid}/{year}")


def audit(location, cache=None):
    folder, pointer, files = snapshot(location)
    catalog, audits, pulse = (read(folder/p) for p in ("catalog.json", "acquisition.json", "pulse.json"))
    geos, metrics, sources = (catalog[k] for k in ("geographies","metrics","sources"))
    state_ids = {"state:"+code for code in STATE_CODES}
    cities = {gid for gid,g in geos.items() if g["type"] == "city"}
    require(geos.keys() == {"US"} | state_ids | cities and geos["US"]["type"] == "nation", "Invalid U.S. jurisdiction roster")
    for gid,geo in geos.items():
        require(gid == geo["id"], f"Geography key mismatch {gid}")
        if gid in cities:
            require(re.fullmatch(r"place:\d{7}",gid) and STATE_CODES.get(gid[6:8]) == geo["state"]
                    and geo["placeKind"] and geo["officialName"], f"Invalid city geography: {gid}")
        elif gid in state_ids:
            require(geo["type"] == "state" and STATE_CODES[gid[6:]] == geo["abbr"], f"Invalid state code: {gid}")
    for sid,source in sources.items():
        require(sid == source["id"] and source.get("url","").startswith("https://"), f"Invalid publisher: {sid}")
    for mid,m in metrics.items():
        require(mid == m["id"] and m["source"] in sources and all(m.get(k) for k in ("name","unit","category","description")), f"Invalid metric definition {mid}")
    metric_files = {"metric/"+mid+".json" for mid in metrics}
    geo_files = {"geo/"+gid.replace(":","_")+".json" for gid in geos}
    require(files == metric_files | geo_files | {"catalog.json","acquisition.json","pulse.json","revisions.json"}, "Snapshot file set differs from indexes")
    indexes = {mid:read(folder/"metric"/(mid+".json")) for mid in metrics}
    remainder = {mid:set(by_geo) for mid,by_geo in indexes.items()}
    scope = defaultdict(Counter)
    extent = defaultdict(list)
    rows = {}
    counts = Counter(states=len(state_ids), cities=len(cities), sources=len(sources), metrics=len(metrics))
    uncertainty = Counter()
    fp = hashlib.sha256(encoded(semantic(catalog)))
    fp.update(encoded(semantic(pulse)))
    for gid,geo in sorted(geos.items()):
        series = read(folder/"geo"/(gid.replace(":","_")+".json"))
        fp.update(encoded([gid,series]))
        available, nums, gaps = Counter(), 0, 0
        for mid,s in series.items():
            require(mid in metrics and gid in remainder[mid], f"Metric index lacks {gid}/{mid}")
            remainder[mid].remove(gid)
            m = metrics[mid]
            pts = s["points"]
            require(pts == indexes[mid][gid], f"Indexes disagree for {gid}/{mid}")
            check_points(pts, gid+"/"+mid, lambda y: type(y) is int and 1800 <= y <= 2200)
            annual_notes(s, sources[m["source"]], m, gid+"/"+mid, uncertainty)
            source_boundary(m["source"], gid, geo, audits)
            dates = [y for y,v in pts if v is not None]
            if dates:
                extent[mid].extend((dates[0], dates[-1]))
                scope[mid][geo["type"]] += 1
                available[m["source"]] += 1
            nums += len(dates)
            gaps += len(pts)-len(dates)
        require(geo["metricCount"] == len(series) and geo["availableMetricCount"] == sum(available.values())
                and geo["sourceCounts"] == available, f"Annual coverage metadata mismatch: {gid}")
        counts.update(series=len(series), observations=nums, explicitGaps=gaps)
        rows[gid] = dict(geo=gid, name=geo["name"], type=geo["type"], state=geo.get("state",geo.get("abbr","")),
                         placeKind=geo.get("placeKind",""), series=len(series), available=sum(available.values()),
                         numeric=nums, gaps=gaps, sources=available, monitorNumeric=0, monitorGaps=0, monitorLatest={})
    for mid,m in metrics.items():
        require(not remainder[mid] and extent[mid] and scope[mid] == m["scopeCounts"] and
                (m["geoCount"],m["firstYear"],m["lastYear"]) == (len(indexes[mid]),min(extent[mid]),max(extent[mid])),
                f"Metric metadata, date span or reverse index mismatch: {mid}")
    require(fp.hexdigest() == pointer["contentHash"], "Semantic content fingerprint does not match reconstructed snapshot")
    counts.update(monitor_check(pulse, geos, rows))
    coverage_ledgers(audits, cities, indexes)
    require(dict(counts) == catalog["summary"] and all(pointer[k] == n for k,n in counts.items()), "Catalog or manifest summary mismatch")
    for code,name in NAMED.items():
        gid = "place:"+code
        require(gid in cities and geos[gid]["name"] == name and rows[gid]["sources"]["acs"], f"Named city or source missing: {name}")
    for sid,state in MUNICIPAL.items():
        if sid in sources:
            expected = {gid for gid in cities if geos[gid].get("state") == state
                        and " city, " in geos[gid]["officialName"] and gid != "place:3651000"}
            actual = {gid for gid in cities if rows[gid]["sources"][sid]}
            require(actual == expected, f"Municipal city coverage differs from eligible jurisdictions in {state}")
    for sid in ("nyc_ibo_history","nyc_dof_sales"):
        require(rows["place:3651000"]["sources"][sid] > 0, f"NYC pilot missing {sid}")
    year, floor, coverage = cohort_check(catalog, audits, indexes["population"], cities, cache)
    return pointer["release"], rows, sorted(sources), counts, uncertainty, (year,floor,coverage)


def export_csv(path, rows, sources):
    fields = "geo name type state placeKind series available numeric gaps monitorNumeric monitorGaps".split()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w",encoding="utf-8-sig",newline="") as f:
        writer = csv.writer(f)
        writer.writerow(fields+["monitor_latest_by_indicator"]+["series_"+s for s in sources])
        for _,r in sorted(rows.items()):
            writer.writerow([r[k] for k in fields]+[json.dumps(r["monitorLatest"],sort_keys=True)]+[r["sources"][sid] for sid in sources])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release-dir", type=Path, default=ROOT/"dist/data", help="Data directory with current.json, pointer file, or immutable release directory")
    parser.add_argument("--csv", type=Path, help="Write all geographies, annual source counts, and latest numeric monitor periods")
    parser.add_argument("--census-cache", type=Path, help="Require the release's checksummed B01003 file in this local Census cache")
    args = parser.parse_args()
    try:
        release, rows, sources, total, ci, cohort = audit(args.release_dir, args.census_cache)
        if args.csv:
            export_csv(args.csv, rows, sources)
        print(f"Verified {release}: {len(rows):,} geographies, {total['metrics']} annual indicators, {total['series']:,} series, "
              f"{total['observations']:,} numeric annual values and {total['explicitGaps']:,} annual gaps.")
        print(f"Monitor: {total['monitorMetrics']} indicators, {total['monitorObservations']:,} values, {total['monitorGaps']:,} gaps. "
              f"Uncertainty: {ci['moe']:,} reported margins and {ci['ci95']:,} reported 95% intervals.")
        print(f"Cohort: {cohort[0]} ACS, {cohort[1]:,} residents; {cohort[2]}. "
              f"Verified {len(NAMED)} named place IDs. Coverage CSV: {args.csv if args.csv else 'not requested'}")
    except (ValueError, OSError, TypeError, KeyError, IndexError) as error:
        parser.exit(1, f"Snapshot audit failed: {error}\n")
