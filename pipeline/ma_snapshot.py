"""Read a previously verified Massachusetts Schedule A slice without contacting DLS."""
from __future__ import annotations

import hashlib
import json
import math
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, urlsplit


SOURCE = "ma_dls_schedule_a"
FORM = "https://dls-gw.dor.state.ma.us/reports/rdPage.aspx?rdReport=ScheduleA.GeneralFund"
METRIC_IDS = {"ma_city_revenue", "ma_city_spending", "ma_city_tax", "ma_city_state_revenue",
              "ma_city_federal_revenue", "ma_city_debt_service", "ma_city_service_pct"}
GEO_FIELDS = ("id", "name", "type", "state", "officialName", "placeKind")
INDEX_FIELDS = {"geoCount", "scopeCounts", "firstYear", "lastYear"}


def check(condition, message):
    if not condition:
        raise ValueError("Cannot retain Massachusetts Schedule A: " + message)


def decode(data):
    def unique(pairs):
        obj = dict(pairs)
        check(len(obj) == len(pairs), "duplicate JSON keys in previous snapshot")
        return obj
    return json.loads(data, object_pairs_hook=unique)


def release_reader(location):
    base = Path(location)
    if base.is_file():
        check(base.name == "current.json", "expected a release directory or active pointer")
        base = base.parent
    pointer = None
    if (base / "current.json").is_file():
        pointer = decode((base / "current.json").read_bytes())
        check(re.fullmatch(r"[a-f0-9]{20}", pointer["release"]), "invalid release pointer")
        base = base / "releases" / pointer["release"]
    manifest = decode((base / "manifest.json").read_bytes())
    release_id, hashes = manifest["release"], manifest["sha256"]
    check(manifest.get("addressVersion") == 1, "unsupported release address format")
    address = json.dumps([manifest["previous"], hashes], ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    check(base.name == release_id == hashlib.sha256(address).hexdigest()[:20], "manifest address mismatch")
    check(pointer is None or pointer == {k:v for k,v in manifest.items() if k != "sha256"}, "stale or inconsistent pointer")

    def read_verified(relative):
        expected = hashes.get(relative)
        check(isinstance(expected,str) and re.fullmatch(r"[a-f0-9]{64}",expected), f"missing digest for {relative}")
        data = (base / relative).read_bytes()
        check(hashlib.sha256(data).hexdigest() == expected, f"checksum mismatch in {relative}")
        return decode(data)
    return release_id, read_verified


def ma_cities(cohort):
    cities = {}
    items = cohort.values() if isinstance(cohort,dict) else cohort
    for g in items:
        if g.get("state") != "MA" or not g.get("officialName","").endswith(" city, Massachusetts"):
            continue
        gid = g["id"]
        check(re.fullmatch(r"place:25\d{5}", gid) and gid not in cities and g["type"] == "city"
              and g.get("placeKind") != "Census-designated place", f"invalid municipal identity {gid}")
        cities[gid] = {field:g[field] for field in GEO_FIELDS}
    check(cities, "no matching Massachusetts place cohort")
    return cities


def verified_receipts(source, archive, years):
    files = source["files"]
    tables = {(y, kind) for y in years for kind in ("Revenues", "Expenditures")}
    check(len(files) == len(tables) and {(f["year"], f["table"]) for f in files} == tables,
          "incomplete or duplicate general fund workbook inventory")
    for item in files:
        parsed = urlsplit(item["url"])
        query = parse_qs(parsed.query)
        check(parsed.scheme == "https" and parsed.netloc == "dls-gw.dor.state.ma.us" and
              parsed.path == "/reports/rdPage.aspx" and query.get("islYear") == [str(item["year"])]
              and query.get("islAmountType") == [item["table"]] and query.get("rdReport") == ["ScheduleA.GeneralFund"]
              and query.get("rdReportFormat") == ["NativeExcel"] and query.get("rdExportTableID") == ["xtGenFund"],
              "workbook does not identify the recorded fiscal year, fund or table")
    required_urls = {FORM, *(f["url"] for f in files)}
    selected = [r for r in archive if r["url"] in required_urls]
    check(len(selected) == len(files)+1 and len({r["url"] for r in selected}) == len(selected),
          "missing or duplicate original DLS retrieval receipt")
    for r in selected:
        check(re.fullmatch(r"[a-f0-9]{64}", r["sha256"]) and type(r["bytes"]) is int and r["bytes"] > 0
              and timestamp(r["retrievedAt"]).tzinfo, "invalid original DLS retrieval receipt")
    latest = max(timestamp(r["retrievedAt"]) for r in selected if r["url"] != FORM)
    check(timestamp(source["retrievedAt"]) == latest, "source timestamp disagrees with workbook retrievals")
    return selected


def timestamp(value):
    return datetime.fromisoformat(value.replace("Z","+00:00"))


def load_ma_snapshot(release_dir, cohort, *, expected_metrics=None):
    """Return an MA-only annual adapter bundle from an explicitly selected prior release.

    The caller controls opt-in/conditions and records the failed live attempt.
    The original source dates and input receipts remain attached to the retained values.
    """
    release_id, read = release_reader(release_dir)
    catalog = read("catalog.json")
    audit = read("acquisition.json")["municipal"]
    source = catalog["sources"][SOURCE]
    check(source["id"] == SOURCE and source.get("url","").startswith("https://www.mass.gov/"), "incorrect publisher")
    cities = ma_cities(cohort)
    check(cities == ma_cities(catalog["geographies"]), "fresh Census cohort differs from the available city filings")
    crosswalk = {gid:x for gid,x in audit["crosswalk"].items() if x["state"] == "MA"}
    check(crosswalk.keys() == cities.keys(), "crosswalk differs from the current Census place cohort")
    codes = set()
    for gid, x in crosswalk.items():
        geo = cities[gid]
        check(re.fullmatch(r"\d{3}", x["code"]) and x["code"] not in codes and x["type"] == "Municipality"
              and x["entity"] == geo["name"] and x["censusName"] == geo["officialName"], f"invalid DOR crosswalk for {gid}")
        codes.add(x["code"])
    historic = audit["validation"]
    start,end = historic["releaseYears"]["MA"]
    check(type(start) is int and type(end) is int and 2000 <= start <= end <= 2200 and
          historic["cityCounts"]["MA"] == len(cities), "invalid fiscal year span or jurisdiction count")
    years = list(range(start,end+1))
    receipts = verified_receipts(source, audit["acquisitions"], years)
    metrics = {mid:{k:v for k,v in m.items() if k not in INDEX_FIELDS}
               for mid,m in catalog["metrics"].items() if m["source"] == SOURCE}
    check(metrics.keys() == METRIC_IDS and all(mid == m["id"] for mid,m in metrics.items()), "indicator set has changed")
    if expected_metrics is not None:
        expected = {m["id"]:m for m in expected_metrics if m["source"] == SOURCE}
        check(metrics == expected, "current indicator definitions differ from the archived definitions")

    reverse = {mid:read("metric/"+mid+".json") for mid in metrics}
    check(all(matrix.keys() == cities.keys() for matrix in reverse.values()), "metric index has missing or extraneous cities")
    filings = {gid:audit["filings"][gid] for gid in cities}
    points_available = 0
    series = []
    for gid in sorted(cities):
        shard = read("geo/"+gid.replace(":","_")+".json")
        check(metrics.keys() <= shard.keys() and set(filings[gid]) == set(map(str,years)), f"incomplete city history for {gid}")
        for mid in metrics:
            record = shard[mid]
            points = record["points"]
            check(points == reverse[mid][gid] and [p[0] for p in points] == years, f"city and metric indexes disagree for {gid}/{mid}")
            for year,value in points:
                check(value is None or type(value) in (int,float) and math.isfinite(value), f"invalid value for {gid}/{mid}/{year}")
                if value is None:
                    note = record.get("missingReasons",{}).get(str(year)) or record.get("gaps",{}).get(str(year))
                    check(isinstance(note,str) and note.strip(), f"missing explanation for {gid}/{mid}/{year}")
            series.append(dict(geo=gid,metric=mid,**record))
        for index, year in enumerate(years):
            fiscal = filings[gid][str(year)]
            check(fiscal["fiscalYearEnd"] == f"{year}-06-30", f"invalid reporting period for {gid}/{year}")
            values = {mid:reverse[mid][gid][index][1] for mid in metrics}
            if fiscal.get("gap"):
                check(all(v is None for v in values.values()), f"numeric values on an unavailable return for {gid}/{year}")
                continue
            income, expense = values["ma_city_revenue"], values["ma_city_spending"]
            check(income is not None and expense is not None, f"unverified revenue/expenditure return for {gid}/{year}")
            service = values["ma_city_debt_service"]
            derived = round(service / income * 100, 6) if service is not None and income > 0 else None
            check(derived == values["ma_city_service_pct"], f"debt-service ratio differs for {gid}/{year}")
            points_available += 1
    checks = {k:historic["reconciliations"][k] for k in ("MA revenues components", "MA expenditures components")}
    check(points_available > 0 and all(type(n) is int and n == points_available for n in checks.values()),
          "previous monetary reconciliations do not cover all retained financial returns")
    continuity = {"mode":"retained_normalized", "evidenceRelease":release_id, "originalRetrievedAt":source["retrievedAt"],
                  "rawRevalidated":False, "verifiedCityYears":points_available}
    earlier = historic.get("snapshotContinuity",{})
    continuity["originRelease"] = earlier.get("originRelease", earlier.get("evidenceRelease",release_id))
    validation = {"acsCohortYear":historic["acsCohortYear"], "releaseYears":{"MA":[start,end]}, "cityCounts":{"MA":len(cities)},
                  "reconciliations":checks, "snapshotContinuity":continuity}
    if "massachusettsYearDiscovery" in historic:
        validation["massachusettsYearDiscovery"] = historic["massachusettsYearDiscovery"]
    return {"sources":[source], "geographies":[cities[gid] for gid in sorted(cities)], "metrics":list(metrics.values()),
            "series":series, "crosswalk":crosswalk, "filings":filings, "acquisitions":receipts, "validation":validation}
