"""Regression checks for active release integrity, revisions and failed refresh isolation."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from pipeline import release

class ReleaseTests(unittest.TestCase):
    def test_manifest_and_both_indexes(self):
        pointer=release.read(release.DATA/"current.json")
        folder=release.DATA/"releases"/pointer["release"]
        manifest=release.read(folder/"manifest.json")
        for name,digest in manifest["sha256"].items():
            self.assertEqual(release.digest((folder/name).read_bytes()),digest,name)
        catalog=release.read(folder/"catalog.json")
        totals={"observations":0,"series":0,"explicitGaps":0}
        columns={mid:release.read(folder/"metric"/(mid+".json")) for mid in catalog["metrics"]}
        for gid in catalog["geographies"]:
            rows=release.read(folder/"geo"/(gid.replace(":","_")+".json"))
            totals["series"]+=len(rows)
            for mid,series in rows.items():
                pts=series["points"]
                self.assertEqual(pts,columns[mid][gid])
                totals["observations"]+=sum(v is not None for _,v in pts)
                totals["explicitGaps"]+=sum(v is None for _,v in pts)
                if "moe" in series:
                    self.assertEqual(len(pts),len(series["moe"]))
        self.assertEqual(totals,{k:pointer[k] for k in totals})
        self.assertIsNone(dict(columns["population"]["US"])[2020])
        self.assertNotIn("place:3651000",columns["gdp"])
        self.assertNotIn("state:11",columns["state_debt"])
        self.assertIn("place:3651000",columns["nyc_ibo_debt"])
        pulse=release.read(folder/"pulse.json")
        observed,summary=release.monitor_index(pulse,catalog)
        self.assertTrue(observed)
        self.assertEqual(summary,{k:pointer[k] for k in summary})
        if pulse["validation"]["latestMonth"]>="2025-10":
            example=next(s for s in pulse["series"] if s["metric"]=="unemployment_sa_monthly")
            self.assertIsNone(dict(example["points"])["2025-10"])

    def test_failure_preserves_pointer(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            target=directory/"data"
            target.mkdir()
            marker=b'{"release":"last-good"}'
            (target/"current.json").write_bytes(marker)
            with patch.object(release,"DATA",target):
                with self.assertRaises(FileNotFoundError):
                    release.build(directory/"missing-adapter")
            self.assertEqual((target/"current.json").read_bytes(),marker)

    def test_semantic_digest_ignores_retrieval_time(self):
        from ops.audit_snapshot import semantic
        first={"retrievedAt":"yesterday","continuity":{"release":"original","attemptedAt":"yesterday"},"artifacts":[{"sha256":"abc","etag":"123"}]}
        second={"retrievedAt":"today","continuity":{"release":"original","attemptedAt":"today"},"artifacts":[{"sha256":"abc","etag":"456"}]}
        self.assertEqual(release.semantic_metadata(first),release.semantic_metadata(second))
        self.assertEqual(semantic(first), release.semantic_metadata(second))

    def test_removed_observation_requires_review_and_retains_history(self):
        geo="state:06"
        initial=[[2023,10],[2024,12]]
        def fixture(points):
            count=sum(v is not None for _,v in points)
            catalog={"metrics":{"test":{}},"geographies":{geo:{}},"summary":{"observations":count}}
            return catalog,{geo:{"test":{"points":points}}},{"test":{geo:points}},{}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            release.dump(root/"pulse.json",{})
            with patch.object(release,"DATA",root/"data"),patch.object(release,"monitor_index",return_value=({},{})):
                with patch.object(release,"collect",return_value=fixture(initial)):
                    first=release.build(root)
                with patch.object(release,"collect",return_value=fixture([[2023,None],[2024,13]])):
                    with self.assertRaisesRegex(ValueError,"would be removed"):
                        release.build(root)
                    self.assertEqual(release.read(root/"data/current.json")["release"],first["release"])
                    next_release=release.build(root,accept_loss=True)
                    self.assertEqual(next_release["changes"],{"added":0,"revised":1,"removed":1})
                with patch.object(release,"collect",return_value=fixture(initial)):
                    restored=release.build(root)
                    self.assertEqual(restored["previous"],next_release["release"])
                    self.assertNotEqual(first["release"],restored["release"])

if __name__=="__main__":
    unittest.main()

