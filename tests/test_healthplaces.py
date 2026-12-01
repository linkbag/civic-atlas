import unittest
from types import SimpleNamespace
from unittest.mock import patch

from pipeline import healthplaces as cdc


LA = {"id": "place:0644000", "state": "CA", "name": "Los Angeles"}
UNCOVERED = {"id": "place:0699999", "state": "CA", "name": "Test place"}


def long_row(mid, value="35.5", low="33.4", high="37.2"):
    return dict(locationid="0644000", stateabbr="CA", measureid=mid,
                measure=mid.title(), year=str(cdc.MEASURES[mid]), data_value_unit="%",
                data_value=value, low_confidence_limit=low, high_confidence_limit=high)


def gis_row():
    return dict(placefips="0644000", obesity_adjprev="35.5", obesity_adj95ci="(33.4, 37.2)",
                diabetes_adjprev="35.5", diabetes_adj95ci="(33.4, 37.2)")


def build(long_rows, gis=None, cohort=(LA, UNCOVERED), definitions=None):
    def fixture(bulk, table, query):
        if table == cdc.GIS:
            return [gis_row()] if gis is None else gis
        if "$group" in query:
            return [] if definitions is None else definitions
        return long_rows

    with patch.object(cdc, "rows", side_effect=fixture):
        return cdc.build(cohort, SimpleNamespace(receipts={}))


class HealthPlacesTests(unittest.TestCase):
    def test_whole_place_gap_blank_observation_zero_and_exact_geography_scope(self):
        rows = [long_row(mid) for mid in cdc.MEASURES]
        for row in rows:
            if row["measureid"] == "DENTAL":
                row.update(data_value=" ", low_confidence_limit="", high_confidence_limit="")
            if row["measureid"] == "SLEEP":
                row.update(data_value="0", low_confidence_limit="0", high_confidence_limit="0.5")
        result = build(rows, cohort=[LA, UNCOVERED, {"id": "US"}, {"id": "state:06"}])
        self.assertEqual([g["id"] for g in result["geographies"]], [LA["id"], UNCOVERED["id"]])
        self.assertEqual(result["validation"]["cohortPlaces"], 2)
        self.assertEqual(result["validation"]["matchedPlaces"], 1)
        self.assertEqual(result["validation"]["unmatched"], ["0699999"])
        self.assertEqual(result["validation"]["gisBenchmarks"], 2)
        self.assertEqual(result["validation"]["numeric"], len(cdc.MEASURES) - 1)
        gaps = [s for s in result["series"] if s["geo"] == UNCOVERED["id"]]
        self.assertEqual(len(gaps), len(cdc.MEASURES))
        for series in gaps:
            year, value = series["points"][0]
            self.assertIsNone(value)
            self.assertEqual(series["ci95"], [[None, None]])
            self.assertIn("exact Census place FIPS", series["missingReasons"][str(year)])
        observed = {s["metric"]: s for s in result["series"] if s["geo"] == LA["id"]}
        self.assertEqual(observed["places_sleep"]["points"], [[2022, 0]])
        self.assertEqual(observed["places_sleep"]["ci95"], [[0, 0.5]])
        self.assertNotIn("missingReasons", observed["places_sleep"])
        self.assertEqual(observed["places_dental"]["points"], [[2022, None]])
        self.assertIn("place and measure", observed["places_dental"]["missingReasons"]["2022"])

    def test_no_rows_anywhere_in_small_cohort_uses_release_definitions(self):
        definitions = [long_row(mid) for mid in cdc.MEASURES]
        result = build([], cohort=[UNCOVERED], definitions=definitions)
        self.assertEqual(result["validation"]["matchedPlaces"], 0)
        self.assertEqual(result["validation"]["numeric"], 0)
        self.assertEqual(result["validation"]["gisBenchmarks"], 0)
        self.assertEqual(len(result["series"]), len(cdc.MEASURES))
        with self.assertRaisesRegex(ValueError, "measure set changed"):
            build([], cohort=[UNCOVERED], definitions=definitions[1:])

    def test_range_order_and_complete_intervals(self):
        for value, low, high in [
                ("11", "-1", "12"), ("90", "89", "101"), ("50", "51", "52"),
                ("50", "48", "49"), ("50", "", "52"), ("", "49", "52"), ("nan", "0", "100")]:
            with self.subTest(value=value, low=low, high=high):
                with self.assertRaisesRegex(ValueError, "Invalid PLACES bounds"):
                    build([long_row("DENTAL", value, low, high)])

    def test_exact_seven_digit_fips_state_year_and_units(self):
        for update in [dict(locationid="644000"), dict(locationid="0644001"),
                       dict(stateabbr="LA"), dict(year="2023"), dict(data_value_unit="people")]:
            with self.subTest(update=update):
                with self.assertRaises(ValueError):
                    build([long_row("DENTAL") | update])
        for cohort in [[LA, LA], [dict(id="place:644000", state="CA")]]:
            with self.subTest(cohort=cohort):
                with self.assertRaisesRegex(ValueError, "cohort place FIPS"):
                    build([], cohort=cohort)

    def test_independent_gis_point_interval_presence_and_geography(self):
        rows = [long_row(mid) for mid in cdc.MEASURES]
        for update in [dict(diabetes_adjprev="35.6"), dict(obesity_adj95ci="(33.5, 37.2)"),
                       dict(diabetes_adjprev="", diabetes_adj95ci="")]:
            with self.subTest(update=update):
                with self.assertRaisesRegex(ValueError, "GIS benchmark disagrees"):
                    build(rows, gis=[gis_row() | update])
        for records in [[], [gis_row(), gis_row()], [gis_row() | dict(placefips="0644001")]]:
            with self.subTest(records=records):
                with self.assertRaisesRegex(ValueError, "place in CDC GIS benchmark"):
                    build(rows, gis=records)
        for row in rows:
            if row["measureid"] == "DIABETES":
                row.update(data_value="", low_confidence_limit="", high_confidence_limit="")
        result = build(rows, gis=[gis_row() | dict(diabetes_adjprev="", diabetes_adj95ci="")])
        self.assertEqual(result["validation"]["gisMissingBenchmarks"], 1)


if __name__ == "__main__":
    unittest.main()
