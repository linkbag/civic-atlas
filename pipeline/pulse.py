"""Monthly state and whole-city unemployment and quarterly state house prices.

Raw HTTP responses share the verified content-addressed cache used by economy.py.
Openpyxl reads the Washington LAUS workbook. --offline replays the last run.
"""
import argparse
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urljoin

from openpyxl import load_workbook

import census
from economy import BLS, BLS_API, CENSUS, FHFA, ROOT, Cache, atomic_json, number

FIRST = 2019
MONTHLY = "unemployment_sa_monthly"
CITY_MONTHLY = "unemployment_nsa_city_monthly"
INDEX = "house_price_sa_quarterly"
GROWTH = "house_price_yoy_quarterly"
LAUS, HPI, CITY_LAUS = "bls-laus-monthly", "fhfa-hpi-quarterly", "bls-laus-cities-monthly"
STATE_NAMES = "https://www2.census.gov/geo/docs/reference/state.txt"


def state_geographies(cache):
    path, receipt = cache.download(STATE_NAMES)
    with path.open(encoding="utf-8-sig") as stream:
        states = {r["STATE"]: {"id": "state:" + r["STATE"], "name": r["STATE_NAME"],
                               "abbr": r["STUSAB"], "type": "state"}
                  for r in csv.DictReader(stream, delimiter="|") if r["STATE"].isdigit() and 1 <= int(r["STATE"]) <= 56}
    if len(states) != 51:
        raise ValueError("State reference must contain all states and DC")
    return states, receipt


def serial_period(year, subperiod, frequency):
    if not 1 <= subperiod <= frequency:
        raise ValueError(f"Invalid observation subperiod {subperiod}")
    return year * frequency + subperiod - 1


def label(index, frequency):
    year, offset = divmod(index, frequency)
    return f"{year}-{offset+1:02}" if frequency == 12 else f"{year}-Q{offset+1}"


def unpack(geo, metric, values, frequency, end, notes=None):
    start = serial_period(FIRST, 1, frequency)
    if end < start or not values:
        raise ValueError(f"Missing observations for {geo} {metric}")
    points = [[label(i, frequency), values.get(i)] for i in range(start, end + 1)]
    if not any(v is not None for _, v in points):
        raise ValueError(f"Entirely missing series {metric} {geo}")
    result = {"geo": geo, "metric": metric, "points": points}
    if notes:
        result["footnotes"] = {label(i, frequency): text for i, text in sorted(notes.items()) if i >= start}
    return result


def parse_month_response(response, query, wanted):
    rows = response.get("Results", {}).get("series", [])
    if (response.get("status") != "REQUEST_SUCCEEDED" or len(rows) != len(query["seriesid"])
            or {s["seriesID"] for s in rows} != set(query["seriesid"])):
        raise ValueError(f"BLS monthly query unavailable: {response.get('message')}")
    seen = set()
    for series in rows:
        sid = series["seriesID"]
        if sid not in wanted:
            continue
        for r in series["data"]:
            if not re.fullmatch(r"M(0[1-9]|1[0-2])", r["period"]):
                continue
            year = int(r["year"])
            if not int(query["startyear"]) <= year <= int(query["endyear"]):
                raise ValueError("Unexpected year in BLS monthly response")
            i = serial_period(year, int(r["period"][1:]), 12)
            value = number(r["value"])
            if (sid, i) in seen or (value is not None and not 0 <= value <= 100):
                raise ValueError(f"Invalid unemployment rate for {sid} {label(i,12)}")
            seen.add((sid,i))
            note = " ".join(n["text"] for n in r.get("footnotes", []) if n.get("text"))
            yield sid, i, value, note


def recover_deferred(cache, deferred, id_map, through, values, notes):
    """Recover by exact series ID across different cohort batches and year windows."""
    records = {}
    for file in (cache.root / "pulse-city-batches").glob("*.json"):
        receipt = json.loads(file.read_bytes())
        if receipt["url"] == BLS_API and deferred.intersection(receipt["request"]["seriesid"]):
            records[receipt["sha256"]] = receipt
    used, recovered = {}, set()
    # Oldest first so that the last explicit revision of a cell takes priority.
    for receipt in sorted(records.values(), key=lambda r: (r["retrievedAt"], r["sha256"])):
        path = cache.objects / receipt["sha256"]
        if not path.is_file() or not cache.valid(path, receipt):
            raise ValueError("Invalid previously successful BLS monthly batch")
        for sid, i, v, note in parse_month_response(json.loads(path.read_bytes()), receipt["request"], deferred):
            if not FIRST <= i // 12 <= through:
                continue
            gid = id_map[sid]
            values[gid][i] = v
            notes[gid].pop(i, None)
            if note:
                notes[gid][i] = note
            recovered.add(sid)
            used[receipt["sha256"]] = receipt
    return list(used.values()), recovered


def api_months(cache, id_map, first_year, through, quota_report=None):
    ids = list(id_map)
    values, notes, receipts = defaultdict(dict), defaultdict(dict), []
    deferred = set()
    for start in range(first_year, through + 1, 10):
        for offset in range(0, len(ids), 25):
            query = {"seriesid": ids[offset:offset+25], "startyear": str(start), "endyear": str(min(through, start + 9))}
            if quota_report is not None and quota_report["limitReached"]:
                deferred.update(query["seriesid"])
                continue
            path, receipt = cache.download(BLS_API, query)
            response = json.loads(path.read_bytes())
            if quota_report is not None and response.get("status") != "REQUEST_SUCCEEDED" and any(
                    "daily threshold" in str(msg).lower() for msg in response.get("message", [])):
                quota_report["limitReached"] = True
                quota_report["limitReceipt"] = receipt
                deferred.update(query["seriesid"])
                continue
            for sid, i, v, note in parse_month_response(response, query, id_map):
                gid = id_map[sid]
                values[gid][i] = v
                if note:
                    notes[gid][i] = note
            receipts.append(receipt)
            if quota_report is not None and not cache.offline:
                # Immutable content IDs keep older validated batches available
                # when cohort membership, query windows, or source vintages change.
                destination = cache.root / "pulse-city-batches" / (receipt["sha256"] + ".json")
                if not destination.exists():
                    atomic_json(destination, receipt)
    if deferred:
        archived, recovered = recover_deferred(cache, deferred, id_map, through, values, notes)
        receipts.extend(archived)
        quota_report.update(deferred=len(deferred), replayed=len(recovered), deferredSeries=sorted(deferred))
    return values, notes, list({r["sha256"]:r for r in receipts}.values())


def labor(cache, states, through):
    id_map = {f"LASST{code}{'0'*11}03": g["id"] for code, g in sorted(states.items())}
    quota = {"limitReached": False, "deferred": 0, "replayed": 0}
    values, notes, receipts = api_months(cache, id_map, FIRST, through, quota)
    coverage, retained = {}, {}
    if quota["limitReached"]:
        raw, raw_notes, bulk_receipts = bulk_rates(cache, id_map, through, "la.data.3.AllStatesS")
        receipts.extend(bulk_receipts)
        authoritative = {gid: set(periods) for gid, periods in values.items()}
        for gid, api_values in values.items():
            coverage[gid] = period_ranges(api_values)
            for i, v in api_values.items():
                raw[gid][i] = v
                raw_notes[gid].pop(i, None)
                if i in notes[gid]:
                    raw_notes[gid][i] = notes[gid][i]
        values, notes = raw, raw_notes
        retained = retain_published_cells(prior_monitor(ROOT / "dist/data"), id_map, set(quota["deferredSeries"]),
                                          through, values, notes, MONTHLY, bulk_receipts[0], authoritative)
    end = max(max(vals) for vals in values.values())
    out = []
    for sid, gid in id_map.items():
        row = unpack(gid, MONTHLY, values[gid], 12, end, notes[gid])
        row["sourceSeriesId"] = sid
        if quota["limitReached"]:
            row["apiCoverage"] = coverage.get(gid, [])
            attach_retained(row, retained.get(gid, {}))
        out.append(row)
    return out, receipts, label(end, 12), quota


def city_reference(cache, year, cohort_path):
    receipts = []
    if cohort_path:
        from permits import supplied_cohort
        regions, year = supplied_cohort(cohort_path, year)
    else:
        if year is None:
            path, receipt = cache.download(CENSUS)
            receipts.append(receipt)
            candidates = re.findall(r'href="(20\d\d)/"', path.read_text(encoding="utf-8"), re.I)
            if not candidates:
                raise ValueError("Missing ACS release directory")
            year = max(map(int, candidates))
        places, pop_receipt = cache.download(census.acs_url(year, "B01003"))
        names, geo_receipt = cache.download(census.geo_url(year))
        receipts.extend([pop_receipt, geo_receipt])
        population = census.table_rows(places.read_bytes(), "B01003", year)
        raw = census.geographies(names.read_bytes(), population, year, 100000)
        regions = {v["id"]: v for v in raw.values()}
    cohort = {gid[6:] for gid,g in regions.items() if g["type"] == "city"}
    if not cohort:
        raise ValueError("No Census places in the release cohort")
    areas, receipt = cache.download(BLS+"la.area")
    receipts.append(receipt)
    geos, ids = {}, {}
    with areas.open(encoding="utf-8-sig") as stream:
        for row in csv.DictReader(stream, delimiter="\t"):
            area = row["area_code"]
            if row["area_type_code"] != "G" or not re.fullmatch(r"CT\d{7}0{6}",area) or area[2:9] not in cohort:
                continue
            gid, sid = "place:" + area[2:9], "LAU" + area + "03"
            record = regions[gid]
            state = regions.get("state:" + area[2:4], {}).get("abbr")
            area_name, _, postal = row["area_text"].rpartition(", ")
            if not state or record["state"] != state or postal != state or not area_name:
                raise ValueError(f"Conflicting state for matched city {gid} {sid}")
            if sid in ids or gid in geos:
                raise ValueError(f"Ambiguous whole-place join {gid} {sid}")
            geos[gid], ids[sid] = record, gid
    if not ids:
        raise ValueError("No whole-place BLS match in the release cohort")
    digest = hashlib.sha256(json.dumps(regions, sort_keys=True, separators=(",",":")).encode()).hexdigest()
    return year, geos, dict(sorted(ids.items())), cohort, receipts, digest


def bulk_rates(cache, ids, through, file_name):
    path, receipt = cache.download(BLS + file_name)
    notes_path, notes_receipt = cache.download(BLS + "la.footnote")
    with notes_path.open(encoding="utf-8-sig") as stream:
        dictionary = {r["footnote_code"]: r["footnote_text"] for r in csv.DictReader(stream, delimiter="\t")}
    byte_ids = {sid.encode(): gid for sid, gid in ids.items()}
    values, notes = defaultdict(dict), defaultdict(dict)
    with path.open("rb") as stream:
        if [c.strip() for c in stream.readline().split(b"\t")] != [b"series_id", b"year", b"period", b"value", b"footnote_codes"]:
            raise ValueError("Unrecognized BLS monthly bulk file")
        for row in stream:
            gid = byte_ids.get(row[:20])
            if gid is None:
                continue
            sid, year, period, raw, flags = row.split(b"\t")
            if sid.strip() not in byte_ids:
                raise ValueError("Malformed BLS monthly series ID")
            if not FIRST <= int(year) <= through or period == b"M13":
                continue
            if not re.fullmatch(rb"M(0[1-9]|1[0-2])", period):
                raise ValueError("Unrecognized BLS monthly period")
            i, value = serial_period(int(year), int(period[1:]), 12), number(raw.decode())
            if i in values[gid] or (value is not None and not 0 <= value <= 100):
                raise ValueError(f"Invalid or duplicate unemployment rate {gid} {label(i,12)}")
            values[gid][i] = value
            codes = [v.strip() for v in flags.decode().split(",") if v.strip()]
            if codes:
                notes[gid][i] = " ".join(dictionary[code] for code in codes)
    return values, notes, [receipt, notes_receipt]


def period_ranges(periods):
    """Inclusive ranges identify the exact API-backed cells inside each city series."""
    spans = []
    for i in sorted(periods):
        if spans and spans[-1][1] + 1 == i:
            spans[-1][1] = i
        else:
            spans.append([i, i])
    return [[label(a, 12), label(b, 12)] for a, b in spans]


def prior_monitor(data_root):
    pointer = data_root / "current.json"
    if not pointer.is_file():
        return None
    release = json.loads(pointer.read_bytes())["release"]
    if not re.fullmatch(r"[a-f0-9]{20}", release):
        raise ValueError("Invalid prior release identifier")
    folder = data_root / "releases" / release
    path = folder / "pulse.json"
    if not path.is_file():
        return None
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != json.loads((folder / "manifest.json").read_bytes())["sha256"].get("pulse.json"):
        raise ValueError("Prior monitor does not match its published manifest")
    return release, digest, json.loads(raw)


def previous_bulk_is_current(bundle, metric, receipt):
    """Prove the current bulk baseline has not advanced past the verified release's baseline."""
    if not receipt:
        return False
    source_id = CITY_LAUS if metric == CITY_MONTHLY else LAUS
    for source in bundle.get("sources", []):
        if source["id"] != source_id:
            continue
        for prior in source["artifacts"]:
            if prior["url"] != receipt["url"]:
                continue
            if prior["sha256"] == receipt["sha256"]:
                return True
            if prior.get("lastModified") and receipt.get("lastModified"):
                return parsedate_to_datetime(receipt["lastModified"]) < parsedate_to_datetime(prior["lastModified"])
    return False


def retain_published_cells(prior, ids, deferred, through, values, notes, metric=CITY_MONTHLY,
                           bulk_receipt=None, authoritative=None):
    """Keep verified history on a cold acquisition cache or a changed batch."""
    retained = defaultdict(lambda: defaultdict(set))
    if not prior:
        return retained
    release, digest, bundle = prior
    keep_api_revisions = previous_bulk_is_current(bundle, metric, bulk_receipt)
    authoritative = authoritative or {}
    for series in bundle["series"]:
        sid, gid = series.get("sourceSeriesId"), series["geo"]
        if not sid and metric == MONTHLY and gid.startswith("state:"):
            sid = "LASST"+gid[6:]+"0000000000003"
        if sid not in deferred or ids.get(sid) != gid or series["metric"] != metric:
            continue
        for period, previous in series["points"]:
            year, month = map(int, period.split("-"))
            if not FIRST <= year <= through:
                continue
            i = serial_period(year, month, 12)
            if i in authoritative.get(gid, ()) or previous == values[gid].get(i):
                continue
            original = next(((r["release"],r["sha256"]) for r in series.get("retainedReleases", [])
                             if any(start <= period <= end for start, end in r["periods"])), None)
            has_prior_api = original or any(start <= period <= end for start, end in series.get("apiCoverage", []))
            if i in values[gid] and not (keep_api_revisions and has_prior_api):
                continue
            values[gid][i] = previous
            retained[gid][original or (release,digest)].add(i)
            notes[gid][i] = series.get("footnotes", {}).get(period) or "Retained published value. The BLS API revision check was quota-limited."
    return retained


def attach_retained(row, groups):
    if groups:
        row["retainedReleases"] = [{"release": release, "sha256": sha, "periods": period_ranges(periods)}
                                   for (release, sha), periods in sorted(groups.items())]


WASHINGTON_LAUS = "https://esd.wa.gov/jobs-and-training/labor-market-information/labor-force-and-unemployment/labor-force-laus"


def washington_updates(cache, ids, through, values, notes):
    """Append newer city periods from the official federal-state LAUS partner."""
    listing, page_receipt = cache.download(WASHINGTON_LAUS)
    urls = re.findall(r'href="([^"]*/(20\d{4})-labor-force-laus-historical-nsa-all-areasxlsx[^"]*)"',
                      listing.read_text(encoding="utf-8"), re.I)
    if not urls:
        raise ValueError("WA ESD historical unadjusted LAUS workbook missing")
    href, _ = max(urls, key=lambda p: p[1])
    path, receipt = cache.download(urljoin(WASHINGTON_LAUS, href))
    match = {sid[3:-2]: gid for sid, gid in ids.items() if gid.startswith("place:53")}
    baseline = {gid: max(values[gid], default=0) for gid in match.values()}
    periods = defaultdict(set)
    statuses = {"B": "Benchmarked", "R": "Revised", "P": "Preliminary"}
    with path.open("rb") as f:
        book = load_workbook(f, read_only=True, data_only=True)
        try:
            rows = iter(book["NSA_Columns"].values)
            cols = {v: i for i,v in enumerate(next(rows))}
            required = {"Area Code","Area Type","Area Title","Year","Month","Ref_Type","Version",
                        "Labor Force","Employment","Unemployment","Unemployment Rate"}
            if not required <= cols.keys():
                raise ValueError("Unrecognized WA LAUS table")
            for row in rows:
                gid = match.get(row[cols["Area Code"]])
                if not gid or row[cols["Area Type"]] != "City":
                    continue
                yr, month = int(row[cols["Year"]]), row[cols["Month"]]
                if not FIRST <= yr <= through or not str(month).isdigit() or not 1 <= int(month) <= 12:
                    continue
                idx = serial_period(yr,int(month),12)
                if idx <= baseline[gid]:
                    continue
                raw = row[cols["Unemployment Rate"]]
                val = number(str(raw)) if raw is not None else None
                if idx in periods[gid] or (val is not None and not 0 <= val <= 100):
                    raise ValueError(f"Invalid Washington LAUS rate {gid} {label(idx,12)}")
                lf, employed, unemployed = (row[cols[k]] for k in ("Labor Force","Employment","Unemployment"))
                if val is not None and (not lf or employed is None or unemployed is None or
                        abs(employed + unemployed - lf) > 1 or abs(100 * unemployed / lf - val) > .055):
                    raise ValueError(f"Washington LAUS component reconciliation failed {gid} {label(idx,12)}")
                values[gid][idx] = val
                ref_type, version = row[cols["Ref_Type"]], row[cols["Version"]]
                notes[gid][idx] = "Washington ESD LAUS. " + statuses.get(ref_type, str(ref_type)) + " (version " + str(version) + ")."
                periods[gid].add(idx)
        finally:
            book.close()
    return periods, [page_receipt, receipt], receipt["url"]


def city_labor(cache, through, cohort_year, cohort_path=None, known_limit=None):
    year, geos, ids, cohort, receipts, digest = city_reference(cache, cohort_year, cohort_path)
    values, notes, bulk_receipts = bulk_rates(cache, ids, through, "la.data.65.City")
    # BLS revises prior estimates. Read the five-year revision window plus the
    # current year, prioritizing published API records including explicit gaps.
    api_from = max(FIRST, through - 5)
    quota = {"limitReached": False, "deferred": 0, "replayed": 0}
    if known_limit:
        quota.update(limitReached=True, limitReceipt=known_limit)
    recent, api_notes, api_receipts = api_months(cache, ids, api_from, through, quota)
    for sid, gid in ids.items():
        if not values[gid] and not recent[gid]:
            raise ValueError(f"Missing both BLS inputs for matched whole place {gid}")
        for i, v in recent[gid].items():
            values[gid][i] = v
            notes[gid].pop(i, None)
            if i in api_notes[gid]:
                notes[gid][i] = api_notes[gid][i]
    partner, partner_receipts, partner_url = washington_updates(cache, ids, through, values, notes)
    retained = {}
    if quota["limitReached"]:
        authoritative = {gid: set(recent[gid]) | partner[gid] for gid in ids.values()}
        retained = retain_published_cells(prior_monitor(ROOT / "dist/data"), ids, set(quota["deferredSeries"]),
                                          through, values, notes, CITY_MONTHLY, bulk_receipts[0], authoritative)
    rows, latest_by_place = [], Counter()
    for sid, gid in ids.items():
        end = max(values[gid])
        row = unpack(gid, CITY_MONTHLY, values[gid], 12, end, notes[gid])
        valid = [p for p, v in row["points"] if v is not None]
        row.update(sourceSeriesId=sid, apiCoverage=period_ranges(recent[gid]), latestValidPeriod=valid[-1])
        if partner[gid]:
            row.update(partnerCoverage=period_ranges(partner[gid]), partnerUrl=partner_url)
        attach_retained(row, retained.get(gid, {}))
        rows.append(row)
        latest_by_place[valid[-1]] += 1
    omitted = sorted(cohort - {gid[6:] for gid in geos})
    duplicates = {name: sorted(g["id"] for g in geos.values() if g["name"] == name)
                  for name, count in Counter(g["name"] for g in geos.values()).items() if count > 1}
    audit = {"cityCohortYear": year, "cohortSha256": digest, "cityCohortSize": len(cohort), "cityGeographies": len(geos),
             "cityNoExactBlsMatch": omitted, "latestCityMonth": max(latest_by_place),
             "cityLatestPeriods": dict(sorted(latest_by_place.items())), "sameNamePlaces": duplicates,
             "cityApiStartYear": api_from, "cityApi": quota,
             "cityPartnerObservations": sum(map(len, partner.values())),
             "cityRetainedPublishedCells": sum(len(points) for origins in retained.values() for points in origins.values())}
    return rows, geos, receipts + bulk_receipts + api_receipts + partner_receipts, audit


def housing(cache, states):
    path, receipt = cache.download(FHFA + "hpi_po_state.txt")
    summary, summary_receipt = cache.download("https://www.fhfa.gov/hpi-state/csv")
    state_by_abbr = {g["abbr"]: g["id"] for g in states.values()}
    state_by_name = {g["name"]: g["id"] for g in states.values()}
    values, warnings = defaultdict(dict), {}
    with path.open(encoding="utf-8-sig") as stream:
        for r in csv.DictReader(stream, delimiter="\t"):
            gid = state_by_abbr.get(r["state"])
            if not gid or int(r["yr"]) < FIRST - 1:
                continue
            i = serial_period(int(r["yr"]), int(r["qtr"]), 4)
            v = number(r["indx_sa"])
            if i in values[gid] or (v is not None and v <= 0):
                raise ValueError(f"Invalid house price index for {gid} {label(i,4)}")
            values[gid][i] = v
            if warning := (r.get("warning") or "").strip(" *"):
                warnings[gid] = warning
    last = max(max(series) for series in values.values())
    out, changes = [], {}
    for gid in state_by_abbr.values():
        series = values[gid]
        changes[gid] = {i: round(100 * (v / series[i-4] - 1), 4)
                        for i, v in series.items() if v is not None and series.get(i-4)}
        for key, series_values in [(INDEX, series), (GROWTH, changes[gid])]:
            row = unpack(gid, key, series_values, 4, last)
            if gid in warnings:
                row["note"] = warnings[gid]
            out.append(row)
    checked = set()
    with summary.open(encoding="utf-8-sig") as stream:
        for r in csv.DictReader(stream):
            gid = state_by_name.get(r["State"])
            if not gid:
                continue
            expected = number(r["1 Year"])
            actual = changes[gid].get(last)
            if actual is None or expected is None or abs(actual - expected) > .025 or gid in checked:
                raise ValueError(f"FHFA latest four-quarter change does not reconcile for {gid}")
            checked.add(gid)
    if len(checked) != len(states):
        raise ValueError("Incomplete FHFA summary cross-check")
    return out, [receipt, summary_receipt], label(last,4), len(checked)


def build(cache, through, cohort_year=None, cohort_path=None):
    if through < FIRST:
        raise ValueError(f"Latest year must be at least {FIRST}")
    states, ref = state_geographies(cache)
    monthly, bls_files, latest_month, state_quota = labor(cache, states, through)
    quarterly, fhfa_files, latest_quarter, matched = housing(cache, states)
    city_rows, cities, city_files, city_audit = city_labor(cache, through, cohort_year, cohort_path, state_quota.get("limitReceipt"))
    if state_quota["limitReached"]:
        city_audit["stateApi"] = state_quota
    sources = [
        {"id": LAUS, "name": "Bureau of Labor Statistics", "url": "https://www.bls.gov/lau/",
         "description": "Local Area Unemployment Statistics. Unadjusted annual estimates are maintained separately in the indicator directory.",
         "release": latest_month, "artifacts": bls_files + [ref]},
        {"id": HPI, "name": "Federal Housing Finance Agency", "url": "https://www.fhfa.gov/data/hpi/datasets",
         "description": "Quarterly purchase-only House Price Index for states and DC, seasonally adjusted.",
         "release": latest_quarter, "artifacts": fhfa_files},
        {"id": CITY_LAUS, "name": "Bureau of Labor Statistics · City LAUS", "url": "https://www.bls.gov/lau/",
         "description": "Monthly city series use the BLS whole-city bulk file, with revisions from the public API and newer "
                        "Washington ESD LAUS observations where published. Exact Census place GEOIDs join to BLS area type G. "
                        "A quota-limited API batch retains previously verified data. City release dates can differ.",
         "release": city_audit["latestCityMonth"], "artifacts": city_files}
    ]
    for source in sources:
        source["retrievedAt"] = max(r["retrievedAt"] for r in source["artifacts"])
    metrics = [
        {"id": MONTHLY, "name": "Unemployment rate", "unit": "%", "source": LAUS, "frequency": "Monthly",
         "scope": "state", "adjustment": "Seasonally adjusted",
         "description": "Seasonally adjusted share of the civilian labor force that is unemployed, by state of residence. BLS can revise estimates. The October 2025 observation is unavailable after the federal shutdown."},
        {"id": INDEX, "name": "Purchase-only house price index", "unit": "index", "source": HPI, "frequency": "Quarterly",
         "scope": "state", "adjustment": "Seasonally adjusted",
         "description": "Seasonally adjusted repeat-sales index for single-family homes with eligible purchase mortgages acquired by Fannie Mae or Freddie Mac. The base is 1991 Q1 = 100. Values track price movement rather than typical transaction prices."},
        {"id": GROWTH, "name": "Four-quarter house price change", "unit": "%", "source": HPI, "frequency": "Quarterly",
         "scope": "state", "adjustment": "Seasonally adjusted",
         "description": "Percentage change from the same quarter one year earlier in FHFA's seasonally adjusted purchase-only index. Derived using published index levels and reconciled to FHFA's latest state summary within 0.025 percentage points."},
        {"id": CITY_MONTHLY, "name": "City unemployment rate", "unit": "%", "source": CITY_LAUS, "frequency": "Monthly",
         "scope": "city", "adjustment": "Not seasonally adjusted",
         "description": "Share of the resident civilian labor force that is unemployed within the matched Census place. "
                        "Seasonal patterns can affect changes between adjacent months. Compare the same month one year earlier when available."}
    ]
    series = monthly + quarterly + city_rows
    total = sum(len(s["points"]) for s in series)
    missing = sum(v is None for s in series for _, v in s["points"])
    return {"sources": sources, "metrics": metrics, "geographies": [*states.values(), *cities.values()], "series": series,
            "validation": {"latestMonth": latest_month, "latestQuarter": latest_quarter, "geographies": len(states) + len(cities),
                           "stateGeographies": len(states), **city_audit,
                           "observations": total - missing, "explicitGaps": missing, "fhfaStateCrossChecks": matched,
                           "geographyScope": "50 states, the District of Columbia and exact whole-place LAUS matches", "firstYear": FIRST}}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path, default=ROOT / "dist/data/pulse.json")
    p.add_argument("--cache", type=Path, default=ROOT / ".cache/economy")
    p.add_argument("--offline", action="store_true")
    p.add_argument("--query-through-year", type=int, help="BLS query end year. Defaults to current year or last completed offline replay vintage.")
    p.add_argument("--cohort-year", type=int, help="Pin the ACS one-year large-place cohort. Defaults to the latest release.")
    p.add_argument("--cohort", type=Path, help="Reuse the exact geography set of a staged Census bundle or catalog.")
    args = p.parse_args()
    cache = Cache(args.cache, args.offline)
    state = cache.root / "pulse-query-year.json"
    through = args.query_through_year or (json.loads(state.read_bytes())["year"] if args.offline and state.exists() else datetime.now(timezone.utc).year)
    result = build(cache, through, args.cohort_year, args.cohort)
    atomic_json(args.output, result)
    if not args.offline:
        atomic_json(state, {"year": through})
    print(json.dumps(result["validation"]))


if __name__ == "__main__":
    main()
