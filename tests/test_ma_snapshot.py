"""Verified Massachusetts-only reuse of normalized data from an immutable release."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from pipeline.ma_snapshot import FORM, METRIC_IDS, SOURCE, load_ma_snapshot


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def sha(value):
    return hashlib.sha256(value).hexdigest()


GID = "place:2507000"
GEO = dict(id=GID, name="Boston", type="city", state="MA", officialName="Boston city, Massachusetts",
           placeKind="Incorporated place or consolidated balance")
TIME = "2026-12-01T01:50:14+00:00"


def fixture():
    years = [2025,2026]
    files = [dict(year=y,table=k,url=FORM+f"&islYear={y}&islAmountType={k}&rdReportFormat=NativeExcel&rdExportTableID=xtGenFund")
             for y in years for k in ("Revenues","Expenditures")]
    urls = [FORM, *(f["url"] for f in files)]
    receipts = [dict(url=url,bytes=100,sha256=sha(url.encode()),retrievedAt=TIME) for url in urls]
    source = dict(id=SOURCE, url="https://www.mass.gov/lists/schedule-a-reports-revenues-expenditures-and-more",
                  files=files,retrievedAt=TIME)
    metrics = {mid:dict(id=mid,source=SOURCE,description=mid,geoCount=1,scopeCounts={"city":1},firstYear=2025,lastYear=2025)
               for mid in sorted(METRIC_IDS)}
    normalized = {mid:dict(points=[[2025,100 if mid in ("ma_city_revenue","ma_city_spending") else 3],[2026,None]],
                           missingReasons={"2026":"Schedule A return unavailable in the archived edition"}) for mid in metrics}
    audit = dict(validation=dict(acsCohortYear=2025, releaseYears={"MA":years,"CA":years}, cityCounts={"MA":1,"CA":1},
                                 reconciliations={"MA revenues components":1,"MA expenditures components":1,"CA revenue form":1}),
                 filings={GID:{"2025":{"fiscalYearEnd":"2025-06-30"},
                              "2026":{"fiscalYearEnd":"2026-06-30","gap":"No usable Schedule A return"}}},
                 crosswalk={GID:dict(entity="Boston",code="035",type="Municipality",state="MA",censusName=GEO["officialName"])},
                 acquisitions=[*receipts,dict(url="https://example.org/california")])
    return {"catalog.json":dict(geographies={GID:GEO}, metrics={**metrics,"other":dict(id="other",source="other-source")},
                                sources={SOURCE:source}), "acquisition.json":{"municipal":audit},
            "geo/place_2507000.json":{**normalized,"other":dict(points=[[2025,0]])},
            **{"metric/"+mid+".json":{GID:record["points"]} for mid,record in normalized.items()}}


def serialize(base, records):
    data = {name:encoded(obj) for name,obj in records.items()}
    hashes = {name:sha(raw) for name,raw in sorted(data.items())}
    rid = sha(encoded([None,hashes]))[:20]
    folder = base/"releases"/rid
    for name,raw in data.items():
        path = folder/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(raw)
    pointer = dict(addressVersion=1,release=rid,previous=None)
    (base/"current.json").write_bytes(encoded(pointer))
    (folder/"manifest.json").write_bytes(encoded(dict(**pointer,sha256=hashes)))
    return folder


class MassachusettsSnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)

    def test_preserves_only_original_massachusetts_values_and_receipts(self):
        payload = fixture()
        folder = serialize(self.base,payload)
        for location,geographies in ((folder,[GEO]),(self.base/"current.json",{GID:GEO})):
            bundle = load_ma_snapshot(location,geographies)
            self.assertEqual(bundle["sources"][0]["retrievedAt"],TIME)
            self.assertEqual(len(bundle["series"]),7)
            self.assertEqual(len(bundle["acquisitions"]),5)
            self.assertEqual(bundle["series"][0]["points"][1],[2026,None])
            self.assertIn("2026",bundle["series"][0]["missingReasons"])
            self.assertEqual({r["geo"] for r in bundle["series"]},{GID})
            self.assertEqual({m["source"] for m in bundle["metrics"]},{SOURCE})
            self.assertNotIn("geoCount",bundle["metrics"][0])
            self.assertFalse(bundle["validation"]["snapshotContinuity"]["rawRevalidated"])
            self.assertEqual(bundle["validation"]["reconciliations"],{"MA revenues components":1,"MA expenditures components":1})

    def test_hashes_and_reverse_index_are_independently_checked(self):
        data = fixture()
        folder = serialize(self.base,data)
        p = folder/"metric/ma_city_revenue.json"
        p.write_bytes(p.read_bytes()+b" ")
        with self.assertRaisesRegex(ValueError,"checksum mismatch"):
            load_ma_snapshot(self.base,[GEO])
        data["metric/ma_city_revenue.json"] = {GID:[[2025,101],[2026,None]]}
        serialize(self.base,data)
        with self.assertRaisesRegex(ValueError,"indexes disagree"):
            load_ma_snapshot(self.base,[GEO])

    def test_rejects_missing_receipt_or_incomplete_prior_validation(self):
        data = fixture()
        internal = data["acquisition.json"]["municipal"]
        removed = internal["acquisitions"].pop(1)
        serialize(self.base,data)
        with self.assertRaisesRegex(ValueError,"retrieval receipt"):
            load_ma_snapshot(self.base,[GEO])
        internal["acquisitions"].append(removed)
        internal["validation"]["reconciliations"]["MA expenditures components"] = 0
        serialize(self.base,data)
        with self.assertRaisesRegex(ValueError,"monetary reconciliations"):
            load_ma_snapshot(self.base,[GEO])

    def test_rejects_changed_geography_or_definitions(self):
        data = fixture()
        serialize(self.base,data)
        other = dict(GEO,id="place:2582000",name="Worcester",officialName="Worcester city, Massachusetts")
        with self.assertRaisesRegex(ValueError,"fresh Census cohort"):
            load_ma_snapshot(self.base,[GEO,other])
        with self.assertRaisesRegex(ValueError,"current indicator definitions"):
            load_ma_snapshot(self.base,[GEO],expected_metrics=[])

    def test_preserves_original_evidence_after_second_fallback(self):
        data = fixture()
        initial = "1" * 20
        data["acquisition.json"]["municipal"]["validation"]["snapshotContinuity"] = dict(originRelease=initial)
        folder = serialize(self.base,data)
        proof = load_ma_snapshot(self.base,[GEO])["validation"]["snapshotContinuity"]
        self.assertEqual(proof["originRelease"],initial)
        self.assertEqual(proof["evidenceRelease"],folder.name)


if __name__ == "__main__":
    unittest.main()
