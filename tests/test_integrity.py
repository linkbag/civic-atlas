"""Protect the last verified snapshot on no-op refresh and malformed source input."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from pipeline import release


class IntegrityTests(unittest.TestCase):
    def test_noop_repairs_shard_but_refuses_unverifiable_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp)
            release.dump(base/"pulse.json",{})
            data=base/"data"
            gid="state:06"
            points=[[2025,0]]
            def fixture(_):
                return ({"metrics":{"test":{}},"geographies":{gid:{}},"summary":{"observations":1}},
                        {gid:{"test":{"points":points}}},{"test":{gid:points}},{})
            with patch.object(release,"DATA",data),patch.object(release,"collect",side_effect=fixture),patch.object(release,"monitor_index",return_value=({},{})):
                first=release.build(base)
                folder=data/"releases"/first["release"]
                path=folder/"geo/state_06.json"
                original=path.read_bytes()
                path.write_bytes(b"broken")
                self.assertEqual(release.build(base),first)
                self.assertEqual(path.read_bytes(),original)
                (folder/"revisions.json").write_bytes(b"broken")
                with self.assertRaisesRegex(ValueError,"integrity check"):
                    release.build(base)
                self.assertEqual(first,release.read(data/"current.json"))

    def test_source_rejects_invalid_annual_types_and_intervals(self):
        base_series={"geo":"US","metric":"example"}
        cases=[{"points":[[2024.7,1]]},{"points":[[2024,True]]},{"points":[[2024,1],[2024,2]]},
               {"points":[[2024,1]],"moe":[]},{"points":[[2024,1]],"ci95":[[2,3]]}]
        with tempfile.TemporaryDirectory() as tmp,patch.object(release,"ADAPTERS",("example",)):
            folder=Path(tmp)
            for extra in cases:
                with self.subTest(extra=extra):
                    release.dump(folder/"example.json",{"sources":[{"id":"table","url":"https://www.census.gov/"}],
                        "geographies":[{"id":"US"}],"metrics":[{"id":"example","source":"table","name":"Observation",
                        "unit":"people","description":"Source estimate","category":"Population"}],"series":[{**base_series,**extra}]})
                    with self.assertRaisesRegex(ValueError,"Invalid|Non-numeric|Misaligned"):
                        release.collect(folder)

    def test_period_must_match_its_declared_frequency(self):
        bundle={"metrics":[{"id":"test","frequency":"Monthly"}],"series":[{"geo":"US","metric":"test","points":[["2025-Q2",4]]}]}
        with self.assertRaisesRegex(ValueError,"subannual period"):
            release.monitor_index(bundle,{"geographies":{"US":{}}})

