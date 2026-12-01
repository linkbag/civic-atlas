"""Municipal fiscal reporting, missingness and legal-government matching."""
import json
import tempfile
import unittest
from collections import Counter, defaultdict
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from openpyxl import Workbook

from pipeline import municipal as m


def workbook_bytes(book):
    stream = BytesIO()
    book.save(stream)
    book.close()
    return stream.getvalue()


class MunicipalTests(unittest.TestCase):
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
