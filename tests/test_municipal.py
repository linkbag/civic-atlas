"""Municipal fiscal reporting, missingness and legal-government matching."""
import json
import tempfile
import unittest
from argparse import Namespace
from collections import Counter, defaultdict
from datetime import date
from email.message import Message
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from openpyxl import Workbook

from pipeline import municipal as m


def workbook_bytes(book):
    stream = BytesIO()
    book.save(stream)
    book.close()
    return stream.getvalue()


class MunicipalTests(unittest.TestCase):
    def test_dls_export_diagnostics_and_retention_boundary(self):
        class Source:
            def __init__(self, result):
                self.result = result
            def get(self, url):
                if isinstance(self.result, BaseException):
                    raise self.result
                return self.result
        headers = Message()
        headers["Content-Type"] = "text/html; charset=utf-8"
        error = HTTPError(m.MA_FORM, 503, "Service unavailable", headers, None)
        with self.assertRaises(m.MassachusettsUnavailable) as result:
            m.dls_get(Source(error), m.MA_FORM)
        self.assertEqual(503, result.exception.diagnostic["httpStatus"])
        self.assertEqual("text/html", result.exception.diagnostic["contentType"])
        self.assertEqual("dls-gw.dor.state.ma.us", result.exception.diagnostic["host"])
        with self.assertRaisesRegex(m.MassachusettsUnavailable, "empty response") as empty:
            m.schedule_a_export(Source(b""), 2018, "Revenues")
        self.assertEqual("empty", empty.exception.diagnostic["responseFormat"])
        for html, expected in [(b'<html><body>Portal</body></html>', "HTML returned"),
                               (b'<iframe src="/_Incapsula_Resource?requestId=private-value">', "Imperva"),
                               (b'<html><script src="challenge.js"></script></html>', "browser challenge")]:
            with self.subTest(expected=expected), self.assertRaises(m.MassachusettsUnavailable) as detail:
                m.schedule_a_export(Source(html), 2025, "Revenues")
            self.assertIn(expected, detail.exception.diagnostic["classification"])
            self.assertNotIn("private-value", str(detail.exception))
        with self.assertRaisesRegex(ValueError,"unrecognized content") as unrecognized:
            m.schedule_a_export(Source(b"not a workbook"), 2025, "Expenditures")
        self.assertNotIsInstance(unrecognized.exception, m.MassachusettsUnavailable)
        with self.assertRaises(HTTPError):
            m.dls_get(Source(HTTPError(m.MA_FORM, 404, "missing", headers, None)), m.MA_FORM)

    def test_retention_only_after_opt_in_and_only_for_whole_ma_component(self):
        error = m.MassachusettsUnavailable(m.MA_FORM,"upstream service unavailable",status=503)
        def fail_after_partial(archive, cohort, units, values, reported, reconciliations):
            units["partial"] = {"state":"MA"}
            values["partial",2024] = {"ma_city_revenue":123}
            reported["partial",2024] = {}
            reconciliations["MA revenues components"] += 1
            raise error
        prior = {"sources":[{"id":m.MA,"retrievedAt":"2026-11-01T00:00:00Z"}],
                 "validation":{"snapshotContinuity":{"mode":"retained_normalized","originRelease":"original",
                    "evidenceRelease":"last","originalRetrievedAt":"2026-11-01T00:00:00Z","rawRevalidated":False}},
                 "acquisitions":[{"url":m.MA_FORM,"sha256":"original hash"}]}
        with tempfile.TemporaryDirectory() as folder:
            args = Namespace(cache=Path(folder), offline=False, retain_unavailable_ma=False)
            units,values,filings,checks = {},defaultdict(dict),{},Counter()
            with patch.object(m,"massachusetts",side_effect=fail_after_partial), patch("pipeline.ma_snapshot.load_ma_snapshot",return_value=prior) as loader:
                with self.assertRaises(m.MassachusettsUnavailable):
                    m.acquire_massachusetts(args,{},units,values,filings,checks)
                loader.assert_not_called()
                args.retain_unavailable_ma = True
                _,_,bundle,receipts = m.acquire_massachusetts(args,{},units,values,filings,checks)
                self.assertEqual({"original hash"}, {r["sha256"] for r in receipts})
                self.assertFalse(any([units,values,filings,checks]))
                self.assertEqual("original", bundle["sources"][0]["continuity"]["release"])
                self.assertFalse(bundle["sources"][0]["continuity"]["rawRevalidated"])
                self.assertEqual("2026-11-01T00:00:00Z",bundle["sources"][0]["retrievedAt"])
            with patch.object(m,"massachusetts",side_effect=ValueError("fiscal-year mismatch")), patch("pipeline.ma_snapshot.load_ma_snapshot") as loader:
                with self.assertRaisesRegex(ValueError,"fiscal-year mismatch"):
                    m.acquire_massachusetts(args,{},units,values,filings,checks)
                loader.assert_not_called()

    def test_schedule_a_selector_and_direct_discovery(self):
        class Source:
            def __init__(self, html):
                self.html = html
            def get(self, url):
                self.assert_url = url
                return self.html

        with patch.object(m, "FIRST", 2025):
            for html, path in [
                (b'<input name="islYear" value="2025"><input name="islYear" value="2026">', "report selector"),
                (b'<select id="islYear"><option value="2025">2025</option><option value="2026">2026</option></select>', "report selector"),
                (b'<html><title>Schedule A General Fund</title></html>', "direct fiscal-year exports"),
                (b'<select name="other"><option value="2025"><option value="2026"></select>', "direct fiscal-year exports"),
                (b'<input name="islYear" value="2026">', "direct fiscal-year exports"),
            ]:
                with self.subTest(path=path, html=html):
                    source = Source(html)
                    years, discovery = m.schedule_a_years(source, date(2026, 11, 30))
                    self.assertEqual(m.MA_FORM, source.assert_url)
                    self.assertEqual([2025, 2026], years)
                    self.assertEqual(path, discovery["method"])
            source = Source(b'<title>Schedule A General Fund</title>')
            self.assertEqual([2025], m.schedule_a_years(source, date(2026, 6, 30))[0])
            with self.assertRaisesRegex(ValueError, "access restriction"):
                m.schedule_a_years(Source(b'<title>403 Forbidden</title>'))

    def test_schedule_a_direct_files_gate_editions_on_filing_and_geography(self):
        class Source:
            offline = True
            receipts = {m.MA_FORM: {"retrievedAt": "2026-11-30T03:14:00+00:00"}}

            def __init__(self, corrupt=None):
                self.corrupt = corrupt
                self.calls = []

            def get(self, url):
                self.calls.append(url)
                if url == m.MA_FORM:
                    return b'<html><title>Schedule A General Fund</title></html>'
                q = parse_qs(urlsplit(url).query)
                year, kind = int(q["islYear"][0]), q["islAmountType"][0]
                if self.corrupt == "denied":
                    return b'<title>Request Rejected</title>'
                if self.corrupt == "unavailable":
                    raise OSError("Unavailable underlying workbook")
                if self.corrupt == "wrong year":
                    year -= 1
                book = Workbook(write_only=True)
                sheet = book.create_sheet("Schedule A")
                fields = m.MA_FIELDS[kind]
                sheet.append([("Wrong code" if self.corrupt == "column" else "DOR Code"), "Municipality", "Fiscal Year", *fields])
                for n in range(1, 352):
                    city = "Boston" if n == 35 else f"Town {n}"
                    if self.corrupt == "city" and kind == "Expenditures" and n == 35:
                        city = "Other city"
                    values = dict.fromkeys(fields, 0)
                    if year == 2025 and n == 35:
                        values[fields[0]] = values[fields[-1]] = 100
                    sheet.append([f"{n:03d}", city, year, *values.values()])
                return workbook_bytes(book)

        gid = "place:2507000"
        cohort = {gid: {"name": "Boston", "state": "MA"}}
        with patch.object(m, "FIRST", 2025):
            source = Source()
            crosswalk, records, filings = {}, defaultdict(dict), {}
            editions, discovery = m.massachusetts(source, cohort, crosswalk, records, filings, Counter())
            self.assertEqual([2025, 2025], [f["year"] for f in editions])
            self.assertEqual([2026], discovery["unfiledYears"])
            self.assertEqual(5, len(source.calls))
            self.assertEqual([2025], [year for _, year in records])
            self.assertEqual("035", crosswalk[gid]["code"])
            self.assertEqual(100, records[gid, 2025]["ma_city_revenue"])
            self.assertNotIn((gid, 2026), filings)
            for problem, exception, message in [("column", ValueError, "categories"), ("wrong year", ValueError, "fiscal year"),
                                                 ("city", ValueError, "mismatch"), ("denied", ValueError, "access restriction"),
                                                 ("unavailable", OSError, "Unavailable underlying workbook")]:
                with self.subTest(problem=problem), self.assertRaisesRegex(exception, message):
                    m.massachusetts(Source(problem), cohort, {}, defaultdict(dict), {}, Counter())

    def test_input_cohort_keeps_city_governments_only(self):
        places = [
            {"id": "place:0644000", "name": "Los Angeles", "state": "CA", "officialName": "Los Angeles city, California"},
            {"id": "place:0620802", "name": "East Los Angeles CDP", "state": "CA", "officialName": "East Los Angeles CDP, California"},
            {"id": "place:3651000", "name": "New York", "state": "NY", "officialName": "New York city, New York"},
        ]
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "census.json"
            for geographies in (places, {p["id"]: p for p in places}):
                file.write_text(json.dumps({"geographies": geographies, "sources": [{"id": "acs", "period": "2018–2025"}]}))
                year, cities = m.incorporated_cohort(None, file)
                self.assertEqual(2025, year)
                self.assertEqual(["place:0644000"], list(cities))

    def test_legal_unit_changes_raise(self):
        old = {"place:0644000": {"code": "1364", "entity": "Los Angeles", "type": "CIT"}}
        with self.assertRaisesRegex(ValueError, "identity"):
            m.register(old, "place:0644000", {"code": "1365", "entity": "Los Angeles", "type": "CIT"})

    def test_debt_schedule_excludes_enterprises_and_preserves_missing_principal(self):
        book = Workbook()
        sheet = book.active
        sheet.title = "31 CIX_LT_DEBT"
        sheet.append(("Entity ID", "Entity Name", "Fiscal Year", "Fund Type", "Debt Type", "Principal Payable, End of Fiscal Year"))
        sheet.append((1364, "Los Angeles", 2024, "Governmental", "Revenue Bonds", 55))
        sheet.append((1364, "Los Angeles", 2024, "Governmental", "Revenue Bonds", 25))
        sheet.append((1364, "Los Angeles", 2024, "Enterprise", "Revenue Bonds", 1000))
        sheet.append((1364, "Los Angeles", 2025, "Governmental", "Revenue Bonds", "NULL"))
        sheet.append((1364, "Los Angeles", 2025, "Governmental", "Other Agency Debt", 3))
        gid = "place:0644000"
        records = defaultdict(dict, {(gid, 2024): {"_revenue_bonds": 80}})
        checks = Counter()
        m.ca_debt_schedules(book, {1364: (gid, "Los Angeles")}, {"first": 2024, "last": 2025}, records, checks)
        self.assertEqual(80, records[gid, 2024]["ca_city_bond_principal"])
        self.assertIsNone(records[gid, 2025]["ca_city_bond_principal"])
        self.assertEqual(1, checks["CA instrument principal"])

    def test_ny_nonfiling_zero_debt_is_missing(self):
        book = Workbook()
        sheet = book.active
        sheet.title = "City"
        sheet.append(["Government Level One"])
        headers = ["Muni Code", "Entity Name", "County", "Fiscal Year End Date", "Months in Fiscal Period",
                   "Real Property Taxes and Assessments", "Total Revenues and Other Sources", "Proceeds of Debt",
                   "Other Sources", "Total Expenditures and Other Uses", "Other Uses", *m.NY_FIELDS.values()]
        sheet.append(headers)
        cells = dict(zip(headers, [None] * len(headers)))
        cells.update({"Muni Code": "140207000000", "Entity Name": "City of Buffalo", "County": "Erie",
                      "Fiscal Year End Date": "06/30/2025", "Real Property Taxes and Assessments": "Not Filed",
                      "Debt Outstanding": 0})
        sheet.append([cells[h] for h in headers])
        class MemorySource:
            def get(self, url):
                return workbook_bytes(book)
        gid = "place:3611000"
        filings, series, crosswalk = {}, defaultdict(dict), {}
        with patch.object(m, "ny_years", return_value=[2025]):
            m.new_york(MemorySource(), {gid: {"state": "NY", "name": "Buffalo"}}, crosswalk, series, filings, Counter())
        self.assertNotIn((gid, 2025), series)
        self.assertIn("not filed", filings[gid, 2025]["gap"])
        self.assertEqual("140207000000", crosswalk[gid]["code"])

    def test_components_and_ratio_missingness(self):
        self.assertEqual(0, m.amount(0))
        self.assertIsNone(m.amount("NULL"))
        self.assertIsNone(m.ratio(3, 0))
        self.assertEqual(25, m.ratio(3, 12))
        with self.assertRaisesRegex(ValueError, "Reconciliation"):
            m.reconcile(2, [3, 4], "revenue:X", Counter())

    def test_schedule_a_zero_return_and_other_financing(self):
        revenue = dict.fromkeys(m.MA_FIELDS["Revenues"], 0)
        spending = dict.fromkeys(m.MA_FIELDS["Expenditures"], 0)
        checks = Counter()
        self.assertIsNone(m.ma_values(revenue, spending, "Boston", 2026, checks))
        revenue.update({"Taxes": 10, "Transfers": 4, "Other Financing Sources": 2, "Total Revenues": 16})
        spending.update({"Debt Service": 2, "Public Safety": 7, "Total Expenditures": 9})
        values = m.ma_values(revenue, spending, "Boston", 2026, checks)
        self.assertEqual(10, values["ma_city_revenue"])
        self.assertEqual(20, values["ma_city_service_pct"])
        self.assertEqual(0, values["ma_city_federal_revenue"])
        self.assertEqual(2, sum(checks.values()))


if __name__ == "__main__":
    unittest.main()
