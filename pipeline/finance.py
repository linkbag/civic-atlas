"""Acquire government finances and final vital statistics from keyless official releases."""
from __future__ import annotations

import argparse
import collections
import concurrent.futures
import hashlib
import html
import io
import json
import math
import os
import re
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
CENSUS = "https://www2.census.gov/programs-surveys/gov-finances/tables/"
CENSUS_PAGE = "https://www.census.gov/programs-surveys/gov-finances/data/datasets.html"
CHANGE = CENSUS + "2022/Summary%20of%20Content%20Changes%20for%20State%20and%20Local%20Government%20Finance%20Surveys.pdf"
CDC = "https://www.cdc.gov"
VITAL_PAGE = CDC + "/nchs/state-stats/"
FASTATS = CDC + "/nchs/fastats/state-and-territorial-data.htm"
BIRTH_PAGE = VITAL_PAGE + "births/fertility-rate.html"
INFANT_PAGE = VITAL_PAGE + "deaths/infant-mortality.html"
NYC_PAGE = "https://www.ibo.nyc.gov/content/data-center"
NYC_CONTENT = "https://apps.nyc.gov/content-api/v1/content/ibo/data-center"
NYC_GEO = "place:3651000"
GOV, NYC, VITAL = "census_state_finance", "nyc_ibo_history", "cdc_nvss"

STATE_DATA = """01 AL Alabama
02 AK Alaska
04 AZ Arizona
05 AR Arkansas
06 CA California
08 CO Colorado
09 CT Connecticut
10 DE Delaware
11 DC District of Columbia
12 FL Florida
13 GA Georgia
15 HI Hawaii
16 ID Idaho
17 IL Illinois
18 IN Indiana
19 IA Iowa
20 KS Kansas
21 KY Kentucky
22 LA Louisiana
23 ME Maine
24 MD Maryland
25 MA Massachusetts
26 MI Michigan
27 MN Minnesota
28 MS Mississippi
29 MO Missouri
30 MT Montana
31 NE Nebraska
32 NV Nevada
33 NH New Hampshire
34 NJ New Jersey
35 NM New Mexico
36 NY New York
37 NC North Carolina
38 ND North Dakota
39 OH Ohio
40 OK Oklahoma
41 OR Oregon
42 PA Pennsylvania
44 RI Rhode Island
45 SC South Carolina
46 SD South Dakota
47 TN Tennessee
48 TX Texas
49 UT Utah
50 VT Vermont
51 VA Virginia
53 WA Washington
54 WV West Virginia
55 WI Wisconsin
56 WY Wyoming"""
STATES = {code: (abbr, name) for code, abbr, name in (x.split(" ", 2) for x in STATE_DATA.splitlines())}
BY_ABBR = {abbr: code for code, (abbr, _) in STATES.items()}
BY_NAME = {name: code for code, (_, name) in STATES.items()}


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        name = Path(temp.name)
        temp.write(data)
    try:
        os.replace(name, path)
    finally:
        name.unlink(missing_ok=True)


class Archive:
    """Preserve each distinct input. Revalidate cached files on every online run."""
    def __init__(self, directory, offline=False):
        self.directory = directory
        self.offline = offline
        self.receipts = {}

    def get(self, url):
        key = hashlib.sha256(url.encode()).hexdigest()
        receipt = self.directory / "urls" / (key + ".json")
        old = json.loads(receipt.read_text()) if receipt.exists() else {}
        old_path = self.directory / "blobs" / old.get("sha256", "missing")
        def cached():
            body = old_path.read_bytes()
            if hashlib.sha256(body).hexdigest() != old["sha256"]:
                raise ValueError(f"Archived checksum mismatch for {url}")
            self.receipts[url] = old
            return body
        if self.offline:
            return cached()
        headers = {}
        if old_path.is_file() and old.get("etag"):
            headers["If-None-Match"] = old["etag"]
        elif old_path.is_file() and old.get("lastModified"):
            headers["If-Modified-Since"] = old["lastModified"]
        for attempt in range(3):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=45) as r:
                    body = r.read()
                    attrs = {"etag": r.headers.get("ETag"), "lastModified": r.headers.get("Last-Modified")}
                break
            except urllib.error.HTTPError as e:
                if e.code == 304 and old_path.is_file():
                    return cached()
                if e.code not in (408, 429, 500, 502, 503, 504) or attempt == 2:
                    raise
            except (TimeoutError, urllib.error.URLError):
                if attempt == 2:
                    raise
            time.sleep(2 ** attempt)
        digest = hashlib.sha256(body).hexdigest()
        blob = self.directory / "blobs" / digest
        if not blob.is_file():
            atomic(blob, body)
        record = {"url": url, "sha256": digest, "bytes": len(body), **attrs,
                  "retrievedAt": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        atomic(receipt, json.dumps(record).encode())
        self.receipts[url] = record
        return body


def metric(mid, name, unit, description, source=GOV, **extra):
    return dict(id=mid, name=name, category="Health" if source == VITAL else "Public finance",
                unit=unit, source=source, description=description, **extra)


DEBT_BREAK = " From FY2022 the Census Bureau excludes conduit debt. Values across FY2021 and FY2022 have different coverage."
SPEND_BREAK = " FY2022 changed the treatment of social insurance contributions and capital purchases."
METRICS = [
    metric("state_general_revenue", "State general revenue", "USD", "Fiscal-year own-source general revenue plus intergovernmental receipts of the state government, in current dollars. Excludes insurance trusts, liquor stores and public utilities."),
    metric("state_own_revenue", "Own-source general revenue", "USD", "Taxes, general charges and miscellaneous general revenue collected by the state government in the fiscal year. Excludes transfers received."),
    metric("state_tax_revenue", "State tax revenue", "USD", "State-government tax collections in the fiscal year across all Census tax categories."),
    metric("state_transfers", "Intergovernmental revenue", "USD", "State-government fiscal-year receipts from federal and local governments, including grants and reimbursements."),
    metric("state_federal_transfers", "Federal transfers received", "USD", "State-government fiscal-year intergovernmental revenue received from the federal government."),
    metric("state_direct_spending", "Direct general expenditure", "USD", "State-government fiscal-year direct spending on general functions. Excludes intergovernmental payments, utilities, liquor stores and insurance trusts." + SPEND_BREAK, breaks=[2022]),
    metric("state_debt", "State debt outstanding", "USD", "Short- and long-term state-government debt outstanding at fiscal year end. Pension liabilities are outside this measure." + DEBT_BREAK, breaks=[2022]),
    metric("state_interest", "State interest expense", "USD", "Fiscal-year interest paid on general and utility debt of the state government. Principal repayments are excluded."),
    metric("state_debt_own_revenue_pct", "Debt to own-source revenue", "%", "Year-end state debt divided by same-year own-source general revenue, multiplied by 100. A stock-to-flow measure of scale. Debt maturity, restrictions, reserves and refinancing affect repayment capacity." + DEBT_BREAK, breaks=[2022]),
    metric("state_interest_own_revenue_pct", "Interest to own-source revenue", "%", "Annual interest on state debt divided by same-year own-source general revenue, multiplied by 100. This measures interest pressure. Principal repayments are outside the numerator."),
    metric("state_federal_revenue_pct", "Federal share of general revenue", "%", "Federal transfers received divided by state general revenue in the same fiscal year, multiplied by 100. Program design and temporary federal aid influence changes."),
]


def percent(numerator, denominator):
    return round(100 * numerator / denominator, 3) if denominator and numerator is not None else None


def parse_finance(raw, year):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        matches = [n for n in z.namelist() if Path(n).name.lower() == f"{year % 100:02}statetypepu.txt"]
        if len(matches) != 1:
            raise ValueError(f"Review Census file layout in FY{year}")
        lines = z.read(matches[0]).decode("ascii").splitlines()
    items = collections.defaultdict(dict)
    for line in lines:
        if line[2:3] != "2":
            continue
        state, code = line[:2], line[4:7]
        if not re.fullmatch(r"[0-9A-Z]{3}", code) or line[33:35] != str(year)[-2:] or code in items[state]:
            raise ValueError(f"Malformed or duplicate Census row for FY{year}: {line!r}")
        items[state][code] = int(line[8:20])
    if set(items) != (set(STATES) - {"11"}) | {"00"}:
        raise ValueError(f"FY{year}: incomplete state government coverage")
    national = items["00"]
    for code in set().union(*[set(r) for r in items.values()]):
        total = sum(row.get(code, 0) for state, row in items.items() if state != "00")
        if abs(total - national.get(code, 0)) > 50:
            raise ValueError(f"FY{year}: state/national subtotal mismatch for {code}")
    output = {}
    for state, row in items.items():
        def subtotal(predicate):
            parts = [v for k, v in row.items() if predicate(k)]
            # A completely absent category is unverified for this jurisdiction.
            return 1000 * sum(parts) if parts else None
        federal = subtotal(lambda k: k.startswith("B"))
        transfers = subtotal(lambda k: k[0] in "BD")
        own = subtotal(lambda k: k[0] in "TU" or k[0] == "A" and k[1:] < "90")
        taxes = subtotal(lambda k: k[0] == "T")
        interest = subtotal(lambda k: k[0] == "I")
        debt = subtotal(lambda k: k in {"44T", "49U", "64V"})
        direct = subtotal(lambda k: (k[0] in "EFG" and k[1:] < "90") or k[0] == "J" or k == "I89")
        if None in (own, federal, transfers, taxes, direct, debt):
            raise ValueError(f"Missing core state finance category {state}/{year}")
        revenue = own + transfers
        output[state] = dict(state_general_revenue=revenue, state_own_revenue=own, state_tax_revenue=taxes,
                             state_transfers=transfers, state_federal_transfers=federal, state_debt=debt,
                             state_interest=interest, state_direct_spending=direct,
                             state_debt_own_revenue_pct=percent(debt, own),
                             state_interest_own_revenue_pct=percent(interest, own),
                             state_federal_revenue_pct=percent(federal, revenue))
        if not (0 < taxes <= own and 0 < federal <= transfers <= revenue and debt > 0):
            raise ValueError(f"Fiscal identity or scale check failed for {state}/{year}")
    return output


def finance_archive_url(archive, year):
    folder = CENSUS + f"{year}/"
    try:
        listing = archive.get(folder).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        if exc.code not in (403, 404, 429, 500, 502, 503, 504):
            raise
        listing = ""
    pattern = fr"{year}_individual_unit_files?\.zip"
    names = set(re.findall(r'href="([^"]+)"', listing, re.I))
    files = [name for name in names if re.fullmatch(pattern, name, re.I)]
    if len(files) == 1:
        return folder + files[0]
    if not files and (not listing or re.search(r"<title>\s*Request Rejected\s*</title>", listing, re.I)):
        # Direct Census filenames already reviewed in the published releases.
        if 2017 <= year <= 2022:
            return folder + f"{year}_Individual_Unit_File.zip"
        if year in (2023, 2024):
            return folder + f"{year}_Individual_Unit_Files.zip"
    raise ValueError(f"Review FY{year} Census archive naming")


def fiscal_years(archive, series, provenance):
    index = archive.get(CENSUS).decode("utf-8", errors="replace")
    years = sorted({int(x) for x in re.findall(r'href="(20\d\d)/"', index) if int(x) >= 2017})
    if not years or max(years) < 2024:
        raise ValueError("Census release index lost a known vintage")

    def fetch_year(year):
        url = finance_archive_url(archive, year)
        return year, url, parse_finance(archive.get(url), year)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for year, url, rows in pool.map(fetch_year, years):
            provenance[str(year)] = url
            for code, values in rows.items():
                geo = "US" if code == "00" else "state:" + code
                for mid, val in values.items():
                    series[geo, mid][year] = val
    return years


def check_published_tables(archive, series):
    """Cross-check the aggregation logic against published, independently formatted tables."""
    lines = {2:"state_general_revenue", 3:"state_transfers", 4:"state_federal_transfers",
             7:"state_own_revenue", 8:"state_tax_revenue", 62:"state_interest",
             66:"state_direct_spending", 125:"state_debt"}
    files = {2017:"17slsstab1.xlsx",2019:"19slsstab1%20Revised.xlsx",2021:"21slsstab1%20Revised.xlsx"}
    checks = 0
    for year, filename in files.items():
        url = CENSUS + f"{year}/{filename}"
        book = load_workbook(io.BytesIO(archive.get(url)),read_only=True,data_only=True)
        try:
            rows = list(book.worksheets[0].values)
        finally:
            book.close()
        header = next(r for r in rows if "Alabama" in r[:12])
        data_rows = {r[0]:r for r in rows if r[0] in lines}
        state_count = 0
        for col, name in enumerate(header):
            if name == "United States Total":
                geo = "US"
            elif name in BY_NAME and name != "District of Columbia":
                geo = "state:" + BY_NAME[name]
            else:
                continue
            state_count += 1
            for line, mid in lines.items():
                # The state-government amount column is two cells to the right of
                # the state-and-local amount under the same merged header.
                expected = data_rows[line][col + 2]
                actual = series[geo,mid][year]
                if actual is None or actual != expected * 1000:
                    raise ValueError(f"Census Table 1 mismatch for {geo}/{mid}, FY{year}. Review source revisions.")
                checks += 1
        if state_count != 51:
            raise ValueError(f"Missing geographies in Census Table 1, FY{year}")
    return checks


NYC_TABLES = {
    "All Revenue": ("All Revenue", 3, 1, {
        "TOTAL REVENUES": ("nyc_ibo_revenue", "City budget revenue", "Total city budget revenue."),
        "Total City Taxes": ("nyc_ibo_tax", "City tax revenue", "Total taxes collected by the city."),
        "Total State Categorical Aid": ("nyc_ibo_state_aid", "State categorical aid", "State grants earmarked for specific purposes."),
        "Total Federal Categorical Aid": ("nyc_ibo_fed_aid", "Federal categorical aid", "Federal grants earmarked for specific purposes."),
    }),
    "Agency Expenditures": ("DETAIL", 3, 1, {
        "Total Citywide Expenditures, less Interfund Agreements":
            ("nyc_ibo_spending", "City budget expenditure", "Citywide expenditure after deducting interfund agreements."),
    }),
    "Debt Outstanding": ("Sheet1", 2, 1_000_000, {
        "TOTAL New York City Debt Outstanding":
            ("nyc_ibo_debt", "City debt outstanding", "Fiscal year-end debt under IBO's definition, including TFA Building Aid Revenue Bonds. Water authority debt is reported separately."),
    }),
    "Debt Service": ("Sheet1", 2, 1_000_000, {
        "TOTAL: Adjusted Debt Service Expense of Outstanding Debt as Defined by IBO":
            ("nyc_ibo_service", "Adjusted city debt service", "Principal and interest attributed to the originally scheduled payment year, including TFA Building Aid Revenue Bonds and TSASC. Water authority debt service is reported separately."),
    }),
}


def get_nyc(archive, series, metrics):
    listing = json.loads(archive.get(NYC_CONTENT))["description"]
    links = {html.unescape(text.strip()): urljoin(NYC_PAGE, href) for href, text in
             re.findall(r'href="([^"]+\.xlsx)"[^>]*>([^<]+)</a>', listing, re.I)}
    files = {}
    for title, (sheet, header_index, factor, selected) in NYC_TABLES.items():
        url = links[title]
        if not url.startswith("https://www.ibo.nyc.gov/assets/ibo/"):
            raise ValueError(f"Review new IBO workbook location for {title}")
        files[title] = url
        book = load_workbook(io.BytesIO(archive.get(url)), read_only=True, data_only=True)
        try:
            rows = list(book[sheet].values)
        finally:
            book.close()
        if factor == 1_000_000 and rows[1][0] != "Dollars in millions":
            raise ValueError(f"Review the IBO scale in {title}")
        columns = [(i, y) for i, y in enumerate(rows[header_index]) if isinstance(y, int) and 1970 < y < 2200]
        years = [year for _, year in columns]
        if len(years) != len(set(years)) or not years or max(years) < 2024:
            raise ValueError(f"Review the IBO year sequence for {title}")
        found = set()
        for row in rows[header_index+1:]:
            label = str(row[0]).strip()
            if label not in selected:
                continue
            mid, name, definition = selected[label]
            if mid in found:
                raise ValueError(f"Duplicate IBO label {label}")
            found.add(mid)
            metrics.append(metric(mid, name, "USD", "NYC Independent Budget Office fiscal-year actuals, in current dollars. " + definition,
                                  NYC, url=url, workbookSheet=sheet, workbookLabel=label))
            for i, year in columns:
                val = row[i]
                if val is not None and (not isinstance(val, (int,float)) or val < 0):
                    raise ValueError(f"Unexpected IBO value {year}/{mid}: {val}")
                series[NYC_GEO, mid][year] = round(val * factor) if val is not None else None
        if len(found) != len(selected):
            raise ValueError(f"Missing IBO series in {title}")
    mid = "nyc_ibo_service_tax_pct"
    metrics.append(metric(mid, "City debt service to tax revenue", "%",
                          "IBO adjusted city debt service divided by actual city tax collections for the same fiscal year, multiplied by 100. A measure of budget pressure. Debt service includes principal and interest.", NYC,
                          url=NYC_PAGE, inputMetrics=["nyc_ibo_service","nyc_ibo_tax"]))
    for year, val in series[NYC_GEO, "nyc_ibo_service"].items():
        series[NYC_GEO, mid][year] = percent(val, series[NYC_GEO, "nyc_ibo_tax"].get(year))
    for year in series[NYC_GEO,"nyc_ibo_revenue"]:
        revenue = series[NYC_GEO,"nyc_ibo_revenue"][year]
        taxes = series[NYC_GEO,"nyc_ibo_tax"][year]
        if taxes is None or revenue is None or not 0 < taxes <= revenue:
            raise ValueError(f"NYC tax and revenue scale mismatch in FY{year}")
    return files


VITAL_METRICS = [
    ("nvss_births", "Registered resident births", "births", "Final live births by mother's state of residence, calendar year.", BIRTH_PAGE),
    ("nvss_fertility", "General fertility rate", "per 1,000 women", "Final live births per 1,000 women aged 15–44 in the resident population, calendar year.", BIRTH_PAGE),
    ("nvss_infant_mortality", "Infant mortality rate", "per 1,000 live births", "Infant deaths before age one per 1,000 live births, by state of residence and calendar year. Small counts can produce unstable rates.", INFANT_PAGE),
    ("nvss_deaths", "Registered resident deaths", "deaths", "Final all-cause resident deaths in the calendar year from CDC FastStats.", FASTATS),
    ("nvss_death_crude", "Crude death rate", "per 100,000 people", "All-cause deaths per 100,000 residents in the calendar year. Age structure affects comparisons.", FASTATS),
    ("nvss_death_adjusted", "Age-adjusted death rate", "per 100,000 people", "All-cause calendar-year mortality standardized to the 2000 U.S. population. Use to compare populations with different age structures.", FASTATS),
]


def fetch_map(archive, page):
    markup = archive.get(page).decode("utf-8")
    urls = re.findall(r'data-config-url="([^"]+\.json)"', markup)
    if len(urls) != 1 or not urls[0].startswith("/nchs/"):
        raise ValueError(f"Review NCHS map changes at {page}")
    return json.loads(archive.get(CDC + urls[0]))["data"]


def numeric(value):
    if value is None:
        return None
    txt = str(value).strip().replace(",", "")
    if txt.lower() in ("", "n/a", "na", "unreliable", "suppressed", "*", "—", "--"):
        return None
    val = float(txt)
    if not math.isfinite(val) or val < 0:
        raise ValueError(f"Invalid vital statistic {value}")
    return int(val) if val.is_integer() else val


def parse_faststats(raw, series):
    # Use the reference year in the source notes. The page modification date is not the vintage.
    doc = raw.decode("utf-8")
    tables = [block for block in re.findall(r"<table\b[^>]*>(.*?)</table>",doc,re.S|re.I) if "Age Adjusted Rate" in block]
    if len(tables) != 1:
        raise ValueError("Review CDC FastStats schema")
    table = tables[0]
    year = int(re.search(r"Mortality state data \((\d{4})\)", table, re.I).group(1))
    fields = re.findall(r"<th\b[^>]*>(.*?)</th>", table.split("</thead>")[0], re.S|re.I)
    if fields != ["State/Territory","Births","Fertility Rate","Deaths","Death Rate","Age Adjusted Rate"]:
        raise ValueError("Review CDC FastStats indicator sequence")
    seen = set()
    for record in re.findall(r"<tr\b[^>]*>(.*?)</tr>", table.split("<tbody>")[1], re.S|re.I):
        cells = [html.unescape(re.sub("<[^>]+>", "", x)).strip() for x in re.findall(r"<t[dh]\b[^>]*>(.*?)</t[dh]>",record,re.S|re.I)]
        if not cells or cells[0] not in BY_NAME:
            continue
        code = BY_NAME[cells[0]]
        if code in seen or len(cells) != 6:
            raise ValueError("Invalid CDC FastStats state")
        seen.add(code)
        geo = "state:" + code
        for key, value in zip(("nvss_births","nvss_fertility","nvss_deaths","nvss_death_crude","nvss_death_adjusted"), cells[1:]):
            val = numeric(value)
            if year in series[geo,key] and series[geo,key][year] != val:
                raise ValueError(f"NCHS releases disagree on {geo}, {key}, {year}")
            series[geo,key][year] = val
    if seen != set(STATES):
        raise ValueError("Incomplete FastStats state coverage")
    series["US","nvss_deaths"][year] = sum(series["state:" + c,"nvss_deaths"][year] for c in STATES)
    return year


def vital_statistics(archive, series, metrics):
    metrics.extend(metric(mid, name, unit, desc, VITAL, url=url) for mid, name, unit, desc, url in VITAL_METRICS)
    map_gaps = {}
    for page, fields in [(BIRTH_PAGE, {"BIRTHS": "nvss_births", "FERTILITY RATE": "nvss_fertility"}),
                         (INFANT_PAGE, {"RATE": "nvss_infant_mortality"})]:
        by_year = collections.defaultdict(set)
        for row in fetch_map(archive, page):
            label, year = row["STATE"], int(row["YEAR"])
            state = BY_ABBR[label] if label in BY_ABBR else BY_NAME[label]
            if state in by_year[year]:
                raise ValueError(f"Duplicate vital statistics row {state}/{year}")
            by_year[year].add(state)
            for key, mid in fields.items():
                gid = "state:" + state
                number = numeric(row[key])
                series[gid, mid][year] = number
                if number is None:
                    map_gaps.setdefault((gid,mid),{})[str(year)] = str(row[key]).strip() or "Source field blank"
        if set(STATES) != by_year[max(by_year)]:
            raise ValueError("Latest NCHS map has incomplete state coverage")
        if fields.get("BIRTHS"):
            for year, states in by_year.items():
                counts = [series["state:" + c, "nvss_births"].get(year) for c in STATES]
                if set(states) == set(STATES) and None not in counts:
                    series["US", "nvss_births"][year] = sum(counts)
    # The FastStats page rotates to the latest year. Keep a validated source
    # receipt per year so the next edition extends this sequence.
    year = parse_faststats(archive.get(FASTATS), series)
    annual = archive.directory / "faststats"
    receipt = archive.receipts[FASTATS]
    atomic(annual / f"{year}.json", json.dumps(receipt).encode())
    vintages = {str(year):receipt}
    for path in sorted(annual.glob("*.json")):
        if path.stem == str(year):
            continue
        previous = json.loads(path.read_text())
        raw = (archive.directory/"blobs"/previous["sha256"]).read_bytes()
        if hashlib.sha256(raw).hexdigest() != previous["sha256"] or str(parse_faststats(raw,series)) != path.stem:
            raise ValueError(f"Invalid archived FastStats edition for {path.stem}")
        vintages[path.stem] = previous
    return year, map_gaps, vintages


def run(args):
    archive = Archive(args.cache, args.offline)
    series = collections.defaultdict(dict)
    metrics, provenance = list(METRICS), {}
    years = fiscal_years(archive, series, provenance)
    checks = check_published_tables(archive, series)
    nyc_files = get_nyc(archive, series, metrics)
    vital_year, map_gaps, vital_vintages = vital_statistics(archive, series, metrics)
    geographies = [{"id":"US","type":"nation","name":"United States","abbr":"US"}]
    geographies.extend(dict(id="state:"+fips,type="state",abbr=abbr,name=name) for fips,(abbr,name) in STATES.items())
    geographies.append(dict(id=NYC_GEO,name="New York",state="NY",type="city"))
    observations = []
    for (geo, mid), values in sorted(series.items()):
        points = [[year, values.get(year)] for year in range(min(values), max(values)+1)]
        item = dict(geo=geo,metric=mid,points=points)
        if (geo,mid) in map_gaps:
            item["missingReasons"] = map_gaps[geo,mid]
        observations.append(item)
    bundle = {
        "sources": [
            dict(id=GOV,name="Census Bureau · Government Finances",url=CENSUS_PAGE,
                 description=f"Public-use state-government-level summaries for FY{min(years)}–{max(years)}. The U.S. series covers the 50 state governments. DC and municipal governments are outside this sector. Census reviews published aggregates. These reconstructions may contain nonsampling error and have not been reviewed by Census.",
                 period=f"FY{min(years)}–FY{max(years)}", frequency="Annual", files=provenance, classificationChange=CHANGE),
            dict(id=NYC,name="NYC Independent Budget Office",url=NYC_PAGE,
                 description="City-published historical budget actuals from IBO’s fiscal history workbooks. Revenue and spending begin in FY1980. Debt and adjusted debt service begin in FY2000. Expenditures exclude interfund agreements.",
                 period=f"FY1980–FY{max(series[NYC_GEO,'nyc_ibo_revenue'])}", frequency="Annual", files=nyc_files),
            dict(id=VITAL,name="CDC · National Vital Statistics System",url=VITAL_PAGE,
                 description=f"Final calendar-year resident vital records. The maps include 2005 and annual observations from 2014. FastStats supplies all-cause mortality through {vital_year}. National counts sum the states and DC. Census population-estimate components use a July-to-June interval and a different estimation process.",
                 period=f"2005, 2014–{vital_year}",frequency="Annual", fastStatsEditions=vital_vintages,
                 files=[BIRTH_PAGE,INFANT_PAGE,FASTATS]),
        ],
        "geographies":geographies,"metrics":metrics,"series":observations,
        "validated":{"stateGovernments":50,"stateFiscalYears":years,"latestFinalMortalityYear":vital_year,
                     "fiscalTableCellsMatched":checks,
                     "checks":["Census level-of-government code 2 and all 50 states",
                               "National item totals reconciled to states within published thousand-dollar rounding",
                               "Eight fiscal aggregates matched to published Table 1 across all states and the U.S. in FY2017, FY2019 and FY2021",
                               "Government transfer and revenue relationships",
                               "NYC budget-table units, unique labels and fiscal years",
                               "NCHS resident births and fertility cross-checked against FastStats for all 51 jurisdictions"]},
        "acquisitions":sorted(archive.receipts.values(),key=lambda x:x["url"]),
    }
    for src, prefix in zip(bundle["sources"],(CENSUS,"https://www.ibo.nyc.gov/",CDC)):
        src["retrievedAt"] = max(r["retrievedAt"] for url,r in archive.receipts.items() if url.startswith(prefix))
    atomic(args.output, json.dumps(bundle,ensure_ascii=False,allow_nan=False,separators=(",",":")).encode("utf-8"))
    print(f"Validated {len(metrics)} indicators and {len(observations)} series across {len(geographies)} geographies.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path,default=ROOT/"dist"/"data"/"finance.json")
    parser.add_argument("--cache",type=Path,default=ROOT/".work"/"finance-archive")
    parser.add_argument("--offline",action="store_true",help="Replay previously acquired and checksummed inputs")
    run(parser.parse_args())
