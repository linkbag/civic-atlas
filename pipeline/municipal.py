"""Acquire California, Massachusetts and New York government financial reports."""
from __future__ import annotations

import argparse
import json
import math
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from html.parser import HTMLParser
from io import BytesIO
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit

from openpyxl import load_workbook

if __package__:
    from .census import ACS, acs_url, geo_url, geographies, table_rows
    from .finance import Archive, ROOT, atomic
else:
    from census import ACS, acs_url, geo_url, geographies, table_rows
    from finance import Archive, ROOT, atomic


CA, NY, MA = "ca_sco_city_ftr", "ny_osc_city_afr", "ma_dls_schedule_a"
FIRST = 2018
CA_INDEX = "https://data.ca.gov/api/3/action/package_search?" + urlencode({"q": '"Cities Raw Data"', "rows": 100})
CA_GUIDE = "https://www.sco.ca.gov/Files-ARD-Local/LocRep/City_FTR_Instructions_24-25_V3.pdf"
NY_ROOT = "https://wwe1.osc.state.ny.us/localgov/findata/"
NY_GUIDE = "https://www.osc.ny.gov/local-government/data/local-government-financial-data-sources"
MA_GUIDE = "https://www.mass.gov/lists/schedule-a-reports-revenues-expenditures-and-more"
MA_REPORT = "https://dls-gw.dor.state.ma.us/reports/rdPage.aspx?"
MA_FORM = MA_REPORT + "rdReport=ScheduleA.GeneralFund"
SF_NOTE = "San Francisco is a consolidated city and county. Its governmental funds support both city and county functions."
MISSING = "The publisher left this financial field blank or unavailable."
DENOM = "The ratio requires reported components and positive same-year revenue."
SF_ID = "place:0667000"


def metric(source, key, label, description, unit="USD", **extra):
    return dict(id=key, name=label, category="Public finance", unit=unit, source=source,
                description=description, frequency="Fiscal year", **extra)


CA_SCOPE = "California city governmental funds only. Proprietary and fiduciary funds are excluded. " + SF_NOTE
NY_SCOPE = ("City Annual Financial Report, as summarized by the New York State Comptroller. "
            "School districts are a separate reporting class. Education financing differs in Buffalo, Rochester, Syracuse and Yonkers.")
MA_SCOPE = ("Massachusetts Schedule A general fund, year ending June 30, current dollars. The municipality files this return on a non-audited basis. "
            "Special revenue, capital, enterprise and trust funds are outside the general fund.")
DEBT_CHANGE = "The detailed form changed its lease-principal categories in FY2022 and added separate lease and subscription financing payment lines in FY2025."
METRICS = [
    metric(CA, "ca_city_revenue", "Governmental fund revenue (CA cities)", "Total fiscal-year revenue of the reporting city's governmental funds before other financing sources."),
    metric(CA, "ca_city_spending", "Governmental fund expenditures (CA cities)", "Total fiscal-year expenditures across governmental funds, including capital outlay and debt service."),
    metric(CA, "ca_city_balance", "Governmental fund balance (CA cities)", "Reported ending balance across governmental funds. Restricted and committed amounts can limit available resources."),
    metric(CA, "ca_city_tax", "Governmental fund tax revenue (CA cities)", "General and functional tax revenues reported across city governmental funds."),
    metric(CA, "ca_city_state_aid", "State intergovernmental revenue (CA cities)", "State intergovernmental revenues classified by the State Controller in the city's governmental funds."),
    metric(CA, "ca_city_federal_aid", "Federal intergovernmental revenue (CA cities)", "Federal intergovernmental revenues classified by the State Controller in the city's governmental funds."),
    metric(CA, "ca_city_go_bonds", "General obligation bonds outstanding (CA cities)", "Year-end principal of general obligation bonds assigned to governmental funds. The Controller's supplemental liabilities form draws on the end-of-year payable. Other bonds, loans and proprietary-fund debt are outside this measure."),
    metric(CA, "ca_city_bond_principal", "Governmental long-term debt form principal (CA cities)", "Year-end principal payable summed across the governmental entries on the long-term debt form: general obligation, revenue and pension obligation bonds, certificates of participation and other agency debt. Loans, notes, leases and proprietary-fund debt have separate reporting forms. A city with no entries or an incomplete principal schedule has a blank."),
    metric(CA, "ca_city_interest", "Long-term debt interest (CA cities)", "Governmental fund interest payments on long-term debt. Combined short-term principal and interest are in a separate field. " + DEBT_CHANGE, breaks=[2022, 2025]),
    metric(CA, "ca_city_debt_service", "Governmental fund debt service (CA cities)", "Reported current expenditures for debt service, including principal, interest and other debt-service charges. " + DEBT_CHANGE, breaks=[2022, 2025]),
    metric(CA, "ca_city_service_pct", "Debt service share of revenue (CA cities)", "Governmental fund debt-service expenditures divided by governmental fund revenue in the same fiscal year, times 100. " + DEBT_CHANGE, "%", breaks=[2022, 2025]),
    metric(NY, "ny_city_revenue", "City revenue (NY cities)", "Fiscal-year local revenues plus state and federal aid. Borrowing proceeds and other financing sources are excluded."),
    metric(NY, "ny_city_spending", "City expenditures (NY cities)", "Total fiscal-year expenditures in the Comptroller's City Level One report, excluding its separate other uses."),
    metric(NY, "ny_city_local_revenue", "Local revenue (NY cities)", "City local revenues, including taxes, charges, use and sale of property, and other local revenues."),
    metric(NY, "ny_city_state_aid", "State aid (NY cities)", "State aid reported by the city for the fiscal year in its Annual Financial Report."),
    metric(NY, "ny_city_federal_aid", "Federal aid (NY cities)", "Federal aid reported by the city for the fiscal year in its Annual Financial Report."),
    metric(NY, "ny_city_debt", "City debt outstanding (NY cities)", "Debt outstanding at the city's fiscal year end as reported in the Comptroller's City Level One file."),
    metric(NY, "ny_city_debt_service", "City debt service (NY cities)", "Fiscal-year debt-service expenditures reported in the city's Annual Financial Report."),
    metric(NY, "ny_city_service_pct", "Debt service share of revenue (NY cities)", "City debt-service expenditures divided by same-year total revenues, times 100. Revenue excludes debt proceeds and other financing sources.", "%"),
    metric(NY, "ny_city_debt_local_pct", "Debt to local revenue (NY cities)", "Year-end debt divided by annual local revenues, times 100. This stock-to-flow ratio measures the scale of debt. Maturity, reserves and restrictions affect repayment capacity.", "%"),
    metric(MA, "ma_city_revenue", "General fund revenue (MA cities)", "DLS Schedule A total general fund inflows less transfers and other financing sources. Includes taxes, service charges, licenses and permits, intergovernmental receipts and other reported revenues."),
    metric(MA, "ma_city_spending", "General fund expenditures (MA cities)", "Reported general fund expenditures for the fiscal year across DLS functional categories, fixed costs, intergovernmental assessments, other expenditures and debt service."),
    metric(MA, "ma_city_tax", "General fund taxes (MA cities)", "Tax revenue in the general fund as reported on Schedule A."),
    metric(MA, "ma_city_state_revenue", "State revenue in general fund (MA cities)", "State revenue in the general fund as reported on Schedule A. Other fund receipts are outside the measure."),
    metric(MA, "ma_city_federal_revenue", "Federal revenue in general fund (MA cities)", "Federal revenue in the general fund as reported on Schedule A. Grants recorded in other funds are outside the measure."),
    metric(MA, "ma_city_debt_service", "General fund debt service (MA cities)", "Fiscal-year expenditures classified as general fund debt service on Schedule A."),
    metric(MA, "ma_city_service_pct", "Debt service share of general fund revenue (MA cities)", "General fund debt-service expenditures divided by same-year general fund revenues before transfers and other financing sources, times 100.", "%"),
]
SCOPES = {CA: CA_SCOPE, NY: NY_SCOPE, MA: MA_SCOPE}
for m in METRICS:
    m["scope"] = SCOPES[m["source"]]

CA_TABLES = {
    "CIX_SUMM_STATS": {
        "ca_city_revenue": "Revenues_Governmental Funds_Summary",
        "ca_city_spending": "Expenditures/Expenses_Governmental Funds_Summary",
        "ca_city_balance": "Fund Balance/Net Position (Deficit), End of Fiscal Year_Governmental Funds_Summary",
        "_net": "Excess (Deficiency) of Revenues Over (Under) Expenditures_Governmental Funds_Summary",
    },
    "CI_EXP_DEBT_SERV": {
        "ca_city_interest": "Interest Payments on Long-Term Debt_Current Expenditures_Debt Service",
        "ca_city_debt_service": "Total Debt Service_Current Expenditures",
        "_expense": "Grand Totals_Current Expenditures_",
    },
    "CI_REV_MISC_REV_GRANDTOT": {"_income": "Grand Totals_Total Revenues"},
    "CI_REV_TAXES": {"ca_city_tax": "Total Taxes_Total Revenues_"},
    "CI_REV_STATE_AGENCIES": {"ca_city_state_aid": "Total Intergovernmental - State_Total Revenues"},
    "CI_REV_FEDERAL_AGENCIES": {"ca_city_federal_aid": "Total Intergovernmental - Federal_Total Revenues_Intergovernmental - Federal"},
    "CIX_NONCURR_ASSET_LIAB_GOVT": {
        "ca_city_go_bonds": "General Obligation Bonds_Noncurrent Liabilities",
        "_revenue_bonds": "Revenue Bonds_Noncurrent Liabilities",
        "_cop": "Certificates of Participation_Noncurrent Liabilities",
        "_other_bonds": "Other Bonds_Noncurrent Liabilities",
    },
}
NY_FIELDS = {
    "ny_city_revenue": "Total Revenues", "ny_city_spending": "Total Expenditures",
    "ny_city_local_revenue": "Local Revenues", "ny_city_state_aid": "State Aid",
    "ny_city_federal_aid": "Federal Aid", "ny_city_debt": "Debt Outstanding",
    "ny_city_debt_service": "Debt Service",
}


def amount(cell):
    if cell is None or cell in ("NULL", "", "Not Filed"):
        return None
    if isinstance(cell, bool) or not isinstance(cell, (int, float)) or not math.isfinite(cell):
        raise ValueError(f"Unexpected monetary field: {cell!r}")
    return cell


def ratio(numerator, denominator):
    if numerator is None or denominator is None or denominator <= 0:
        return None
    return round(numerator / denominator * 100, 6)


def reconcile(expected, components, label, counters):
    if expected is None or any(x is None for x in components):
        return
    if abs(expected - sum(components)) > 0.05:
        raise ValueError(f"Reconciliation failed for {label}: {expected} vs {components}")
    counters[label.split(":")[0]] += 1


def header(text):
    return re.sub(r"\s+", " ", str(text or "").strip().replace("–", "-").replace("—", "-"))


def column_map(fields, required):
    columns = [header(x) for x in fields]
    result = {}
    for key in required:
        if columns.count(key) != 1:
            raise ValueError(f"Expected exactly one source column {key!r}")
        result[key] = columns.index(key)
    return result


def tab_rows(book, key, required):
    names = {re.sub(r"^\d+[a-z]?\s+", "", n): n for n in book.sheetnames}
    if key == "CIX_NONCURR_ASSET_LIAB_GOVT" and key not in names:
        key = "CIX_NONCURRENT_ASSET_LIAB_GOVT"
    rows = book[names[key]].values
    lookup = column_map(next(rows), required)
    for cells in rows:
        if cells and any(x is not None for x in cells):
            yield {k: cells[i] for k, i in lookup.items()}


def incorporated_cohort(archive, cohort_path=None):
    if cohort_path:
        bundle = json.loads(cohort_path.read_bytes())
        universe = bundle["geographies"]
        items = universe.values() if isinstance(universe, dict) else universe
        sources = bundle.get("sources", [])
        sources = sources.values() if isinstance(sources, dict) else sources
        acs = next((s for s in sources if s.get("id") == "acs"), {})
        years = re.findall(r"20\d\d", acs.get("period", ""))
        year = max(map(int, years)) if years else None
    else:
        years = re.findall(r'href="(20\d\d)/"', archive.get(ACS).decode())
        year = max(map(int, years))
        population = table_rows(archive.get(acs_url(year, "B01003")), "B01003", year)
        items = geographies(archive.get(geo_url(year)), population, year, 100000).values()
    cities = {g["id"]: g for g in items
              if g.get("state") in {"CA", "MA", "NY"} and g["officialName"].endswith(
                  (" city, California", " city, Massachusetts", " city, New York")) and g["id"] != "place:3651000"}
    if not cities:
        raise ValueError("No eligible incorporated cities in cohort")
    return year, cities


def ca_editions(archive):
    data = json.loads(archive.get(CA_INDEX))["result"]
    if data["count"] != len(data["results"]):
        raise ValueError("California workbook directory is truncated")
    editions = []
    years = set()
    for item in data["results"]:
        title = item["title"]
        if not title.startswith("Cities Raw Data for Fiscal Year"):
            continue
        periods = re.findall(r"(20\d\d)-(\d\d)", title)
        if not periods or any(int(a) + 1 != 2000 + int(b) for a, b in periods):
            raise ValueError(f"Unrecognized financial reporting edition: {title}")
        first, last = (2000 + int(periods[i][1]) for i in (0, -1))
        if last < FIRST:
            continue
        urls = [r["url"] for r in item["resources"] if r["url"].startswith("https://bythenumbers.sco.ca.gov/download/")
                and r["url"].endswith("openxmlformats-officedocument.spreadsheetml.sheet")]
        if len(urls) != 1 or years.intersection(range(first, last + 1)):
            raise ValueError(f"Duplicated fiscal year or workbook for {title}")
        years.update(range(first, last + 1))
        editions.append(dict(first=first, last=last, url=urls[0], edition="https://data.ca.gov/dataset/" + item["name"]))
    if years != set(range(FIRST, max(years) + 1)):
        raise ValueError("Incomplete California workbook directory")
    return sorted(editions, key=lambda d: d["first"])


def register(crosswalk, gid, info):
    if gid in crosswalk and crosswalk[gid] != info:
        raise ValueError(f"Government identity changed for {gid}: {info}")
    crosswalk[gid] = info


def ca_debt_schedules(book, units, edition, records, checks):
    groups = {"General Obligation Bonds": "ca_city_go_bonds", "Revenue Bonds": "_revenue_bonds",
              "Certificates of Participation": "_cop", "Pension Obligation Bonds": "_other_bonds",
              "Other Agency Debt": "_other_bonds"}
    by_unit = defaultdict(lambda: defaultdict(list))
    fields = ("Entity ID", "Entity Name", "Fiscal Year", "Fund Type", "Debt Type", "Principal Payable, End of Fiscal Year")
    for row in tab_rows(book, "CIX_LT_DEBT", fields):
        uid, y = row["Entity ID"], row["Fiscal Year"]
        if uid not in units or row["Fund Type"] != "Governmental":
            continue
        gid, name = units[uid]
        if row["Entity Name"] != name or not edition["first"] <= y <= edition["last"] or row["Debt Type"] not in groups:
            raise ValueError(f"Unexpected governmental debt instrument for {name}/{y}")
        by_unit[gid, y][groups[row["Debt Type"]]].append(amount(row["Principal Payable, End of Fiscal Year"]))
    for (gid, y), kinds in by_unit.items():
        cells = records[gid, y]
        principals = [v for items in kinds.values() for v in items]
        cells["ca_city_bond_principal"] = None if None in principals else sum(principals)
        for kind, items in kinds.items():
            reconcile(cells.get(kind), items, f"CA instrument principal:{gid}/{y}/{kind}", checks)


def california(archive, cohort, crosswalk, records, filings, checks):
    names = {g["name"].removesuffix(" (Ventura)"): gid for gid, g in cohort.items() if g["state"] == "CA"}
    editions = ca_editions(archive)
    for edition in editions:
        book = load_workbook(BytesIO(archive.get(edition["url"])), read_only=True, data_only=True)
        try:
            units = {}
            for row in tab_rows(book, "ENTITIES", ("Entity Name", "Entity ID", "Entity Type", "County Name", "State", "Fiscal Year End")):
                name = row["Entity Name"]
                if name not in names:
                    continue
                gid, uid = names[name], row["Entity ID"]
                if row["State"] != "CA" or row["Entity Type"] != "CIT" or uid in units:
                    raise ValueError(f"Ambiguous California municipality: {name}")
                units[uid] = (gid, name)
                register(crosswalk, gid, dict(code=str(uid), entity=name, type="CIT", state="CA", county=row["County Name"]))
                end = str(row["Fiscal Year End"]).zfill(4)
                for y in range(edition["first"], edition["last"] + 1):
                    filings[gid, y] = {"fiscalYearEnd": datetime.strptime(f"{y}{end}", "%Y%m%d").date().isoformat()}

            audited = "Does the report contain data from audited financial statements?"
            contains_bcu = "Does this city have blended component unit(s) (BCU(s))?"
            bcu_data = "Is financial data of the BCU(s) included in this City’s FTR?"
            for row in tab_rows(book, "ENTITIES_BCU", ("Entity Name", "Fiscal Year", audited, contains_bcu, bcu_data)):
                if row["Entity Name"] not in names:
                    continue
                gid, y = names[row["Entity Name"]], row["Fiscal Year"]
                filing = filings[gid, y]
                for label, key in ((audited, "fromAuditedStatements"), (contains_bcu, "hasBlendedUnits"), (bcu_data, "includesBlendedUnits")):
                    value = row[label]
                    if value in (None, "NULL", ""):
                        continue
                    if key in filing and filing[key] != value:
                        raise ValueError(f"Inconsistent filing indicators: {gid}/{y}")
                    filing[key] = value

            for sheet, fields in CA_TABLES.items():
                for row in tab_rows(book, sheet, ("Entity Name", "Entity ID", "Fiscal Year", *fields.values())):
                    uid, y = row["Entity ID"], row["Fiscal Year"]
                    if uid not in units:
                        if row["Entity Name"] in names:
                            raise ValueError(f"Unmatched SCO entity ID: {uid}")
                        continue
                    gid, name = units[uid]
                    if name != row["Entity Name"] or not edition["first"] <= y <= edition["last"]:
                        raise ValueError(f"Wrong name or edition for SCO {uid}/{y}")
                    cells = records[gid, y]
                    for mid, field in fields.items():
                        if mid in cells:
                            raise ValueError(f"Duplicate {gid}/{y}/{mid}")
                        cells[mid] = amount(row[field])
            ca_debt_schedules(book, units, edition, records, checks)
        finally:
            book.close()
    if set(names.values()) - crosswalk.keys():
        raise ValueError(f"Missing incorporated places in California entity tables: {set(names.values()) - crosswalk.keys()}")
    for (gid, y), cells in records.items():
        if gid not in names.values():
            continue
        revenue, spending = cells.get("ca_city_revenue"), cells.get("ca_city_spending")
        reconcile(revenue, [cells.get("_income")], f"CA revenue form:{gid}/{y}", checks)
        reconcile(spending, [cells.get("_expense")], f"CA expenditure form:{gid}/{y}", checks)
        reconcile(revenue, [spending, cells.get("_net")], f"CA summary balance:{gid}/{y}", checks)
        cells["ca_city_service_pct"] = ratio(cells.get("ca_city_debt_service"), revenue)
    return editions


def ny_years(archive):
    page = archive.get(NY_ROOT + "scripts/findata.js").decode()
    options = re.search(r"yearSet\.allOther\s*=\s*\{[^}]*years:\s*\[([^\]]+)\]", page)
    if options is None:
        raise ValueError("New York City-class financial year selector changed")
    years = sorted(int(y) for y in re.findall(r'"(20\d\d)"', options[1]) if int(y) >= FIRST)
    if not years or years != list(range(FIRST, max(years) + 1)):
        raise ValueError("Missing NY City Level One fiscal years")
    return years


def new_york(archive, cohort, crosswalk, records, filings, checks):
    names = {"City of " + g["name"]: gid for gid, g in cohort.items() if g["state"] == "NY"}
    editions = []
    for y in ny_years(archive):
        url = NY_ROOT + f"cities/levelone{y % 100:02d}.xlsx"
        book = load_workbook(BytesIO(archive.get(url)), read_only=True, data_only=True)
        try:
            rows = list(book.worksheets[0].values)
        finally:
            book.close()
        if rows[0][0] != "Government Level One":
            raise ValueError(f"Unexpected New York City Level One workbook title for {y}")
        stamp = next((r[1] for r in rows if r[0] == "Snapshot Date"), None)
        editions.append(dict(year=y, url=url, snapshotDate=stamp.date().isoformat() if stamp else None))
        head = next(i for i, row in enumerate(rows) if "Muni Code" in row)
        extra = ("Muni Code", "Entity Name", "County", "Fiscal Year End Date", "Months in Fiscal Period",
                 "Real Property Taxes and Assessments", "Total Revenues and Other Sources", "Proceeds of Debt",
                 "Other Sources", "Total Expenditures and Other Uses", "Other Uses")
        indexes = column_map(rows[head], (*extra, *NY_FIELDS.values()))
        for cells in rows[head+1:]:
            row = {k: cells[i] for k, i in indexes.items()}
            name = row["Entity Name"]
            if name not in names:
                continue
            gid = names[name]
            end = datetime.strptime(row["Fiscal Year End Date"], "%m/%d/%Y").date()
            if end.year != y or not re.fullmatch(r"\d{12}", row["Muni Code"]) or (gid, y) in filings:
                raise ValueError(f"Ambiguous New York city filing for {name}/{y}")
            register(crosswalk, gid, dict(code=row["Muni Code"], entity=name, county=row["County"], type="City", state="NY"))
            filing = filings[gid, y] = dict(fiscalYearEnd=end.isoformat(), months=row["Months in Fiscal Period"])
            if row["Real Property Taxes and Assessments"] == "Not Filed":
                filing["gap"] = "The Comptroller marked the Annual Financial Report as not filed."
                continue
            if filing["months"] != 12:
                filing["gap"] = "The reported fiscal period does not cover twelve months."
                continue
            values = records[gid, y]
            values.update({mid: amount(row[field]) for mid, field in NY_FIELDS.items()})
            revenue, local, debt, service = (values[k] for k in ("ny_city_revenue", "ny_city_local_revenue", "ny_city_debt", "ny_city_debt_service"))
            reconcile(revenue, [local, values["ny_city_state_aid"], values["ny_city_federal_aid"]], f"NY revenue components:{gid}/{y}", checks)
            reconcile(amount(row["Total Revenues and Other Sources"]), [revenue, amount(row["Proceeds of Debt"]), amount(row["Other Sources"])], f"NY total sources:{gid}/{y}", checks)
            reconcile(amount(row["Total Expenditures and Other Uses"]), [values["ny_city_spending"], amount(row["Other Uses"])], f"NY total uses:{gid}/{y}", checks)
            values["ny_city_debt_local_pct"] = ratio(debt, local)
            values["ny_city_service_pct"] = ratio(service, revenue)
    if set(names.values()) - crosswalk.keys():
        raise ValueError("Missing incorporated NY city in OSC directory")
    return editions


class ScheduleAYears(HTMLParser):
    def __init__(self):
        super().__init__()
        self.years = set()
        self.year_select = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        year_control = "islYear" in (attrs.get("name"), attrs.get("id"))
        if tag == "select":
            self.year_select = year_control
        if (tag == "option" and self.year_select) or (tag == "input" and year_control):
            value = (attrs.get("value") or "").strip()
            if re.fullmatch(r"20\d\d", value):
                self.years.add(int(value))

    def handle_endtag(self, tag):
        if tag == "select":
            self.year_select = False


class MassachusettsUnavailable(ValueError):
    """A transport outage or recognizable access/maintenance response at the DLS report endpoint."""
    def __init__(self, url, issue, *, status=None, content_type=None, response_format=None):
        self.diagnostic = {"host": urlsplit(url).hostname, "endpoint": url, "classification": issue}
        if status is not None:
            self.diagnostic["httpStatus"] = status
        if content_type:
            self.diagnostic["contentType"] = content_type
        if response_format:
            self.diagnostic["responseFormat"] = response_format
        details = ", ".join(str(v) for k, v in self.diagnostic.items() if k != "endpoint")
        super().__init__(f"Massachusetts Schedule A source unavailable ({details}) at {url}")


def dls_get(archive, url):
    try:
        raw = archive.get(url)
    except HTTPError as error:
        if error.code not in (401, 403, 407, 408, 429, 451, 500, 502, 503, 504):
            raise
        mime = error.headers.get_content_type() if error.headers else None
        raise MassachusettsUnavailable(url, "HTTP access restriction or upstream outage",
                                       status=error.code, content_type=mime) from error
    except (TimeoutError, ConnectionError, URLError) as error:
        raise MassachusettsUnavailable(url, "network connection unavailable") from error
    if raw.startswith(b"PK"):
        return raw
    sample = raw[:16000]
    restrictions = rb"access (?:has been )?denied|request rejected|request blocked|403 forbidden|verify you are human|just a moment\.\.\."
    if re.search(restrictions, sample, re.I):
        raise MassachusettsUnavailable(url, "access restriction", response_format="HTML or text")
    if re.search(rb"<title[^>]*>\s*(?:50[234] |temporarily )?(?:bad gateway|service unavailable|gateway time.?out|scheduled maintenance)", sample, re.I):
        raise MassachusettsUnavailable(url, "upstream service unavailable", response_format="HTML")
    return raw


def schedule_a_years(archive, as_of=None):
    body = dls_get(archive, MA_FORM)
    selector = ScheduleAYears()
    selector.feed(body.decode("utf-8", errors="replace"))
    # Schedule A reports fiscal years ending June 30. A completed year is a
    # candidate only; each pair of year-specific official Excel reports must prove it.
    if as_of is None and getattr(archive, "offline", False):
        stamp = archive.receipts[MA_FORM]["retrievedAt"]
        as_of = datetime.fromisoformat(stamp.replace("Z", "+00:00")).date()
    as_of = as_of or datetime.now(timezone.utc).date()
    closed = as_of.year if as_of >= date(as_of.year, 7, 1) else as_of.year - 1
    listed = sorted(y for y in selector.years if FIRST <= y <= closed)
    complete = bool(listed) and listed == list(range(FIRST, closed + 1))
    candidates = listed if complete else list(range(FIRST, closed + 1))
    return candidates, {"source": MA_FORM, "method": "report selector" if complete else "direct fiscal-year exports",
                        "listedYears": listed, "lastCompletedFiscalYear": closed, "unfiledYears": []}


MA_FIELDS = {
    "Revenues": ("Taxes", "Service Charges", "Licenses and Permits", "Federal Revenue", "State Revenue",
                 "Revenue from Other Governments", "Special Assessments", "Fines and Forfeitures",
                 "Miscellaneous", "Other Financing Sources", "Transfers", "Total Revenues"),
    "Expenditures": ("General Government", "Public Safety", "Education", "Public Works", "Human Services",
                     "Culture and Recreation", "Fixed Costs", "Intergov Assessments", "Other Expenditures",
                     "Debt Service", "Total Expenditures"),
}


def schedule_a_export(archive, year, kind):
    url = MA_REPORT + urlencode(dict(rdReport="ScheduleA.GeneralFund", islYear=year, islAmountType=kind,
                                     rdReportFormat="NativeExcel", rdExportTableID="xtGenFund", rdExcelOutputFormat="Excel2007"))
    body = dls_get(archive, url)
    if not body:
        raise MassachusettsUnavailable(url, "Excel export unavailable; empty response", response_format="empty")
    if not body.startswith(b"PK"):
        # DLS can return HTML with a successful HTTP response from the same
        # export URL. Preserve the distinction between an HTML reply and proven denial.
        sample = body[:24000]
        request = urlsplit(url)
        html = re.search(rb"<(?:html\b|!doctype\s+html\b|head\b|body\b|script\b|iframe\b|title\b)", sample, re.I)
        if html and request.hostname == "dls-gw.dor.state.ma.us":
            if re.search(rb"_Incapsula_Resource|incident id.*imperva|imperva.*incident id", sample, re.I):
                kind_of_page = "Excel export unavailable; Imperva gateway HTML returned"
            elif re.search(rb"awswaf|aws-waf-token|challenge\.js|cf-chl-|verify.{0,24}browser", sample, re.I):
                kind_of_page = "Excel export unavailable; browser challenge HTML returned"
            elif re.search(rb"<title[^>]*>[^<]*(?:Division of Local Services|DLS Gateway)", sample, re.I):
                kind_of_page = "Excel export unavailable; DLS portal HTML returned"
            else:
                kind_of_page = "Excel export unavailable; HTML returned"
            raise MassachusettsUnavailable(url, kind_of_page, response_format="HTML")
        raise ValueError(f"Massachusetts Schedule A FY{year} {kind} from {request.hostname}: "
                         f"response is not an Excel workbook (unrecognized content, {len(body)} bytes)")
    book = load_workbook(BytesIO(body), read_only=True, data_only=True)
    try:
        reader = book.active.values
        fields = MA_FIELDS[kind]
        raw_header = next(reader, ())
        expected = ("DOR Code", "Municipality", "Fiscal Year", *fields)
        if set(raw_header) != set(expected) or len(raw_header) != len(expected):
            raise ValueError(f"Changed Schedule A {kind} categories in FY{year}: {raw_header!r}")
        data = {}
        for row in reader:
            record = dict(zip(raw_header, row))
            code = str(record["DOR Code"])
            if code == "Totals:":
                continue
            name = record["Municipality"]
            if (not re.fullmatch(r"\d{3}", code) or code in data or str(record["Fiscal Year"]).strip() != str(year)
                    or not isinstance(name, str) or not name.strip()):
                raise ValueError(f"Unexpected DOR municipality or fiscal year in FY{year} {kind}: {row[:3]}")
            data[code] = (name.strip(), {key: amount(record[key]) for key in fields})
    finally:
        book.close()
    return url, data


def ma_values(income, expense, gid, year, checks):
    if income["Total Revenues"] in (None, 0) and expense["Total Expenditures"] in (None, 0):
        if all(v in (0, None) for v in (*income.values(), *expense.values())):
            return None
    for amounts, kind in ((income, "Revenues"), (expense, "Expenditures")):
        fields = MA_FIELDS[kind]
        reconcile(amounts[fields[-1]], [amounts[f] for f in fields[:-1]], f"MA {kind.lower()} components:{gid}/{year}", checks)
    components = [income[k] for k in ("Total Revenues", "Transfers", "Other Financing Sources")]
    revenue = None if None in components else components[0] - components[1] - components[2]
    return dict(ma_city_revenue=revenue, ma_city_spending=expense["Total Expenditures"],
                ma_city_tax=income["Taxes"], ma_city_state_revenue=income["State Revenue"],
                ma_city_federal_revenue=income["Federal Revenue"], ma_city_debt_service=expense["Debt Service"],
                ma_city_service_pct=ratio(expense["Debt Service"], revenue))


def massachusetts(archive, cohort, crosswalk, records, filings, checks):
    years, discovery = schedule_a_years(archive)
    names = {g["name"]: gid for gid, g in cohort.items() if g["state"] == "MA"}
    editions = []
    for year in years:
        income_url, income = schedule_a_export(archive, year, "Revenues")
        expense_url, expense = schedule_a_export(archive, year, "Expenditures")
        if income.keys() != expense.keys() or len(income) != 351:
            raise ValueError(f"Massachusetts workbook municipality roster changed in {year}")
        municipality_names = {name for name, _ in income.values()}
        if len(municipality_names) != 351 or set(names) - municipality_names:
            raise ValueError(f"Missing or duplicate Massachusetts municipality in FY{year}")
        if any(income[code][0] != expense[code][0] for code in income):
            raise ValueError(f"Municipality mismatch between Massachusetts DOR reports in FY{year}")
        if not any(amount not in (None, 0) for schedule in (income, expense)
                   for _, amounts in schedule.values() for amount in amounts.values()):
            discovery["unfiledYears"].append(year)
            continue
        if discovery["unfiledYears"]:
            raise ValueError(f"Entirely empty Massachusetts fiscal year before filed FY{year}")
        editions.extend([dict(year=year, url=income_url, table="Revenues"),
                         dict(year=year, url=expense_url, table="Expenditures")])
        for code, (name, receipts) in income.items():
            spending = expense[code][1]
            if name not in names:
                continue
            gid = names[name]
            if (gid, year) in filings:
                raise ValueError(f"Ambiguous Massachusetts municipality {name} in {year}")
            register(crosswalk, gid, dict(code=code, entity=name, state="MA", type="Municipality"))
            filing = filings[gid, year] = dict(fiscalYearEnd=f"{year}-06-30")
            values = ma_values(receipts, spending, gid, year, checks)
            if values is None:
                filing["gap"] = "DLS shows all-zero or blank lines in both general fund reports. A usable Schedule A return is unavailable in this snapshot."
            else:
                records[gid, year] = values
    if not editions or set(names.values()) - crosswalk.keys():
        raise ValueError("No verified Massachusetts fiscal series for the selected governments")
    return editions, discovery


def acquire_massachusetts(args, cohort, crosswalk, records, filings, checks):
    """Commit this source as a unit. Never mix partially fetched years with retained data."""
    ma_archive = Archive(args.cache, args.offline)
    units, values, reported, reconciliations = {}, defaultdict(dict), {}, Counter()
    try:
        files, discovery = massachusetts(ma_archive, cohort, units, values, reported, reconciliations)
    except MassachusettsUnavailable as error:
        if not getattr(args, "retain_unavailable_ma", False):
            raise
        if __package__:
            from .ma_snapshot import load_ma_snapshot
        else:
            from ma_snapshot import load_ma_snapshot
        prior = load_ma_snapshot(ROOT / "dist" / "data", cohort,
                                 expected_metrics=[m for m in METRICS if m["source"] == MA])
        original = prior["validation"]["snapshotContinuity"]
        status = dict(mode="retained", release=original["originRelease"],
                      originalRetrievedAt=original["originalRetrievedAt"], rawRevalidated=False,
                      attemptedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                      attemptMode="archive replay" if args.offline else "online",
                      reason=error.diagnostic["classification"], diagnostic=error.diagnostic)
        prior["sources"][0]["continuity"] = status
        prior["validation"]["snapshotContinuity"] = {**status, **original}
        print(f"Massachusetts: {status['reason']}. Using verified evidence from {status['release']}.", flush=True)
        return None, prior["validation"].get("massachusettsYearDiscovery"), prior, prior["acquisitions"]
    crosswalk.update(units)
    records.update(values)
    filings.update(reported)
    checks.update(reconciliations)
    return files, discovery, None, list(ma_archive.receipts.values())


def run(args):
    archive = Archive(args.cache, args.offline)
    acs_year, cohort = incorporated_cohort(archive, args.cohort)
    crosswalk, records, filings, checks = {}, defaultdict(dict), {}, Counter()
    ca = california(archive, cohort, crosswalk, records, filings, checks)
    ny = new_york(archive, cohort, crosswalk, records, filings, checks)
    ma, ma_discovery, retained, ma_receipts = acquire_massachusetts(args, cohort, crosswalk, records, filings, checks)
    sources = [
        dict(id=CA, name="California State Controller · City Financial Transactions Reports",
             agency="California State Controller’s Office", url=ca[-1]["edition"], methodologyUrl=CA_GUIDE,
             description="City-submitted governmental fund financial reports in current dollars. Each filing indicates whether the city used audited financial statements. " + SF_NOTE,
             period=f"FY{FIRST}–FY{ca[-1]['last']}", files=ca, frequency="Annual",
             yearUrls={str(y): f["edition"] for f in ca for y in range(f["first"], f["last"]+1)},
             footnotes={"unauditedInputs": "The city reported that its filing does not contain data from audited financial statements.",
                        "auditBasisUnavailable": "The state workbook does not specify whether this filing used audited financial statements.",
                        "bcuOmitted": "The city reported blended component units and indicated their financial data were excluded."}),
        dict(id=NY, name="New York State Comptroller · City Annual Financial Reports",
             agency="New York State Office of the State Comptroller", url=NY_ROOT + "financial-data-for-local-governments.cfm",
             methodologyUrl=NY_GUIDE, description="City Level One actuals from local government annual financial reports outside New York City. State and federal aid are separately reported. Debt proceeds are a financing source.",
             period=f"FY{FIRST}–FY{ny[-1]['year']}", files=ny, frequency="Annual",
             yearUrls={str(f["year"]): f["url"] for f in ny}),
    ]
    if retained:
        sources.extend(retained["sources"])
        ma_last = retained["validation"]["releaseYears"]["MA"][1]
    else:
        ma_last = ma[-1]["year"]
        sources.append(dict(id=MA, name="Massachusetts DLS · Schedule A General Fund",
             agency="Massachusetts Department of Revenue, Division of Local Services", url=MA_GUIDE,
             methodologyUrl="https://www.mass.gov/doc/scheduleaguidelinepdf/download",
             description="General fund figures from the annual city and town financial return. Current-year data fill in as municipalities submit. "
                         "All-zero general fund returns are unavailable. Other funds follow separate schedules.",
             period=f"FY{FIRST}–FY{ma[-1]['year']}", files=ma, frequency="Annual",
             yearUrls={str(f["year"]): MA_FORM + "&islYear=" + str(f["year"]) for f in ma}))
    receipts = {**archive.receipts, **{r["url"]: r for r in ma_receipts}}
    for source in sources:
        if retained and source["id"] == MA:
            continue
        source["retrievedAt"] = max(receipts[f["url"]]["retrievedAt"] for f in source["files"])
    observations = []
    source_for_state = {"CA": CA, "NY": NY, "MA": MA}
    last_year = {"CA": ca[-1]["last"], "NY": ny[-1]["year"], "MA": ma_last}
    for gid, unit in sorted(crosswalk.items()):
        state = unit["state"]
        for m in METRICS:
            if m["source"] != source_for_state[state]:
                continue
            mid = m["id"]
            pts, gaps, flags = [], {}, defaultdict(list)
            for year in range(FIRST, last_year[state] + 1):
                filing = filings.get((gid, year), {})
                values = records.get((gid, year), {})
                value = values.get(mid)
                if state == "CA" and values.get("ca_city_revenue") is None and values.get("ca_city_spending") is None:
                    value = None
                    reason = "No governmental fund financial summary was published for this city and fiscal year."
                else:
                    reason = filing.get("gap") or ("No filing row in the selected city report." if not filing else
                                                   DENOM if m["unit"] == "%" else MISSING)
                    if mid == "ca_city_bond_principal":
                        reason = "No complete governmental principal schedule in the long-term debt form."
                pts.append([year, value])
                if value is None:
                    gaps[str(year)] = reason
                elif state == "CA":
                    basis = filing.get("fromAuditedStatements")
                    if basis != "Yes":
                        flags["unauditedInputs" if basis == "No" else "auditBasisUnavailable"].append(year)
                    if filing.get("hasBlendedUnits") == "Yes" and filing.get("includesBlendedUnits") == "No":
                        flags["bcuOmitted"].append(year)
            series = dict(geo=gid, metric=mid, points=pts)
            if gaps:
                series["missingReasons"] = gaps
            if flags:
                series["flags"] = dict(flags)
            if gid == SF_ID:
                series["note"] = SF_NOTE
            observations.append(series)
    metrics = METRICS
    source_filings = {gid: {str(y): info for (city, y), info in filings.items() if city == gid} for gid in sorted(crosswalk)}
    if retained:
        metrics = [m for m in METRICS if m["source"] != MA] + retained["metrics"]
        observations.extend(retained["series"])
        crosswalk.update(retained["crosswalk"])
        source_filings.update(retained["filings"])
        checks.update(retained["validation"]["reconciliations"])
    for name in ("CA revenue form", "CA expenditure form", "CA summary balance", "CA instrument principal", "NY revenue components",
                 "NY total sources", "NY total uses", "MA revenues components", "MA expenditures components"):
        if not checks[name]:
            raise ValueError("No completed reconciliation for " + name)
    if not all(any(v is not None for s in observations if s["metric"] == m["id"] for _, v in s["points"]) for m in metrics):
        raise ValueError("A municipal metric has no observations")
    result = dict(sources=sources, geographies=[cohort[gid] for gid in sorted(crosswalk)], metrics=metrics, series=observations,
                  validation=dict(acsCohortYear=acs_year, cohortBasis="Provided Census place cohort" if args.cohort else "ACS 1-year incorporated places with population of at least 100,000",
                                  releaseYears={state: [FIRST, year] for state, year in last_year.items()},
                                  massachusettsYearDiscovery=ma_discovery,
                                  reconciliations=dict(checks), cityCounts=dict(Counter(u["state"] for u in crosswalk.values()))),
                  crosswalk={gid: {**unit, "censusName": cohort[gid]["officialName"]} for gid, unit in sorted(crosswalk.items())},
                  filings=source_filings, acquisitions=sorted(receipts.values(), key=lambda r: r["url"]))
    if retained:
        result["validation"]["snapshotContinuity"] = retained["validation"]["snapshotContinuity"]
    atomic(args.output, json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode())
    print(f"Municipal finance: {len(crosswalk)} cities, {len(METRICS)} measures, {sum(checks.values())} accounting checks.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / ".work" / "audit-bundles" / "municipal.json")
    parser.add_argument("--cache", type=Path, default=ROOT / ".work" / "municipal-archive")
    parser.add_argument("--cohort", type=Path, help="Fresh census.json bundle or release catalog with the selected Census geographies.")
    parser.add_argument("--offline", action="store_true", help="Replay archived responses and verify each SHA-256.")
    parser.add_argument("--retain-unavailable-ma", action="store_true",
                        help="On a Massachusetts source outage, retain only its verified current-release component with its original source dates.")
    run(parser.parse_args())
