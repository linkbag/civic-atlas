"""Checks for city series identity and lossless recovery when BLS limits calls."""
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
import pulse


class ResponseCache(pulse.Cache):
    """A controlled BLS reply with real content digests and receipt files."""
    def __init__(self, root):
        super().__init__(root, False)
        self.limited = False
        self.calls = []

    def download(self, url, query):
        self.calls.append(query)
        if self.limited:
            response = {"status":"REQUEST_NOT_PROCESSED", "message":["Daily threshold reached."]}
        else:
            response = {"status":"REQUEST_SUCCEEDED", "Results":{"series":[
                {"seriesID":sid, "data":[{"year":"2026","period":"M09","value":str(i+3),
                    "footnotes":[{"text":"Preliminary."}]}]} for i,sid in enumerate(query["seriesid"])]}}
        raw = json.dumps(response).encode()
        sha = hashlib.sha256(raw).hexdigest()
        path = self.objects / sha
        path.write_bytes(raw)
        return path, {"sha256":sha, "bytes":len(raw), "retrievedAt":"2026-12-01T10:00:00+00:00",
                      "url":url, "request":query}


A = "LAUCT066700000000003"
B = "LAUCT536300000000003"


class CityMonitorTests(unittest.TestCase):
    def test_different_batch_and_year_preserve_latest_from_raw_receipts(self):
        with tempfile.TemporaryDirectory() as tmp:
            c = ResponseCache(Path(tmp))
            ids = {A:"place:0667000", B:"place:5363000"}
            q = {"limitReached":False, "deferred":0, "replayed":0}
            original, flags, _ = pulse.api_months(c,ids,2021,2026,q)
            self.assertEqual(q["deferred"],0)
            # A different cohort and a later query window no longer produce
            # the original request hash. A previously known month's value is
            # still restored for each matching series ID from its original bytes.
            altered = {B:ids[B], **{f"LAUCT{n:07}00000003":f"place:{n:07}" for n in range(25)}, A:ids[A]}
            c.limited = True
            c.calls.clear()
            q = {"limitReached":False, "deferred":0, "replayed":0}
            recovered, notes, receipts = pulse.api_months(c,altered,2022,2027,q)
            self.assertEqual(len(c.calls),1)
            self.assertEqual(q["deferred"],len(altered))
            self.assertEqual(q["replayed"],2)
            self.assertEqual(original,recovered)
            self.assertEqual(flags,notes)
            self.assertEqual(receipts[0]["request"]["seriesid"],[A,B])
            self.assertFalse(recovered.get("place:0000000"))

    def test_cold_cache_protects_verified_published_tail_and_lineage(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp)
            rid = "a"*20
            root = data/"releases"/rid
            root.mkdir(parents=True)
            series = {"geo":"place:0667000", "sourceSeriesId":A, "metric":pulse.CITY_MONTHLY,
                      "points":[["2025-10",None],["2026-08",4.2],["2026-09",4.1]],
                      "retainedReleases":[{"release":"b"*20,"sha256":"c"*64,"periods":[["2026-09","2026-09"]]}]}
            raw = json.dumps({"series":[series]}).encode()
            (root/"pulse.json").write_bytes(raw)
            digest = hashlib.sha256(raw).hexdigest()
            (root/"manifest.json").write_text(json.dumps({"sha256":{"pulse.json":digest}}))
            (data/"current.json").write_text(json.dumps({"release":rid}))
            prior = pulse.prior_monitor(data)
            gid = series["geo"]
            aug = pulse.serial_period(2026,8,12)
            values,notes = {gid:{aug:4.4}}, {gid:{}}
            retained = pulse.retain_published_cells(prior,{A:gid},{A},2026,values,notes)
            self.assertEqual(values[gid],{aug:4.4,aug+1:4.1})
            self.assertIsNone(values[gid].get(pulse.serial_period(2025,10,12)))
            self.assertEqual(retained[gid][("b"*20,"c"*64)],{aug+1})
            (root/"pulse.json").write_bytes(b'{}')
            with self.assertRaisesRegex(ValueError,"manifest"):
                pulse.prior_monitor(data)

    def test_canonical_city_join_excludes_metros_parts_and_wrong_states(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            path = tmp/"cohort.json"
            # The 51-state expected cohort is supplied by the shared parser.
            sample = {"place:0667000":{"id":"place:0667000", "type":"city","name":"San Francisco","state":"CA"},
                      "state:06":{"id":"state:06","type":"state","abbr":"CA","name":"California"}}
            file = tmp/"area.tsv"
            heading = "area_type_code\tarea_code\tarea_text\n"
            valid = "G\tCT0667000000000\tSan Francisco County/city, CA\n"
            file.write_text(heading + valid + "B\tMT0641860000000\tSan Francisco metropolitan area, CA\n"
                            + "I\tPT0667000000000\tSan Francisco city, county part, CA\n")
            with patch("permits.supplied_cohort",return_value=(sample,2025)):
                with patch.object(pulse.Cache,"download",return_value=(file,{"url":"test"})):
                    c=pulse.Cache(tmp/"cache",True)
                    _,g,ids,_,_,_ = pulse.city_reference(c,2025,path)
                    self.assertEqual(ids,{A:"place:0667000"})
                    self.assertEqual(list(g),["place:0667000"])
                    file.write_text(heading+valid+valid)
                    with self.assertRaisesRegex(ValueError,"Ambiguous"):
                        pulse.city_reference(c,2025,path)
                    file.write_text(heading+valid.replace(", CA",", TX"))
                    with self.assertRaisesRegex(ValueError,"Conflicting state"):
                        pulse.city_reference(c,2025,path)

    def test_quota_keeps_known_revisions_only_from_an_unchanged_or_older_bulk_baseline(self):
        gid = "place:0667000"
        month = pulse.serial_period(2025, 1, 12)
        series = {"geo": gid, "sourceSeriesId": A, "metric": pulse.CITY_MONTHLY,
                  "points": [["2025-01", 5.1], ["2025-02", None], ["2025-03", 3.2], ["2025-04", 3.9]],
                  "apiCoverage": [["2025-01", "2025-03"]]}
        base = {"url": pulse.BLS + "la.data.65.City", "sha256": "a" * 64,
                "lastModified": "Mon, 16 Nov 2026 19:04:05 GMT"}
        prior = ("b" * 20, "c" * 64, {"sources": [{"id": pulse.CITY_LAUS, "artifacts": [base]}], "series": [series]})
        for sha, stamp, keep in [(base["sha256"], base["lastModified"], True),
                                 ("d" * 64, "Tue, 17 Nov 2026 19:04:05 GMT", False),
                                 ("e" * 64, "Sun, 15 Nov 2026 19:04:05 GMT", True)]:
            with self.subTest(stamp=stamp):
                incoming = {gid: {month: 4.2, month+1: 5.0, month+2: None, month+3: 4.0}}
                receipt = {**base, "sha256": sha, "lastModified": stamp}
                groups = pulse.retain_published_cells(prior, {A: gid}, {A}, 2025, incoming, {gid: {}},
                                                      bulk_receipt=receipt, authoritative={gid: {month+2}})
                self.assertEqual(incoming[gid], {month: 5.1 if keep else 4.2, month+1: None if keep else 5.0,
                                                month+2: None, month+3: 4.0})
                self.assertEqual(groups.get(gid, {}).get(prior[:2], set()), {month, month+1} if keep else set())
