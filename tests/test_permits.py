import unittest
from pipeline import permits


class PermitTests(unittest.TestCase):
    def test_units_buildings_value_and_missing_denominator(self):
        raw = ["1", "1", "300", "1", "2", "500", "0", "0", "0", "1", "10", "2000"]
        rep = ["1", "1", "300"] + ["0"] * 9
        row = ["202599", "06", "4", "9", "California"] + raw + rep
        value = permits.measurements([row], state=True)
        self.assertEqual(value["residential_buildings_authorized"], 3)
        self.assertEqual(value["new_housing_units_authorized"], 13)
        self.assertEqual(value["reported_authorized_units"], 1)
        self.assertEqual(value["residential_permit_valuation"], 2800000)
        row[5:29] = ["0"] * 24
        self.assertIsNone(permits.measurements([row], True)["reported_authorized_unit_share"])

    def test_additional_area_rejected_even_when_a_city_straddles_counties(self):
        valid = "The main portion of Dallas city located in Dallas County issues the permits for the other portions in Collin and Denton Counties."
        self.assertTrue(permits.scoped_note(valid))
        self.assertFalse(permits.scoped_note(valid + " Permit system also covers an unincorporated area."))
        self.assertFalse(permits.scoped_note("Permit system covers a county."))

    def test_all_five_nyc_boroughs_required(self):
        rows = []
        for county, name in permits.BOROUGHS:
            row = [""] * 41
            row[1], row[3], row[16] = "36", county, name
            rows.append(row)
        self.assertIsNone(permits.geography_match({"id": permits.NYC}, rows, {})[0])
        self.assertIsNotNone(permits.geography_match({"id": permits.NYC}, rows[:-1], {})[0])


if __name__ == "__main__":
    unittest.main()
