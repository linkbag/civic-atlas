"""Annual BLS recovery must respect exact series, reference periods and lineage."""
import json
import sys
import tempfile
import unittest
from collections import defaultdict
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))
import economy
import release


class AnnualQuotaTests(unittest.TestCase):
    def test_quota_reads_published_cps_averages_with_correct_units(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(economy, "START", 2025):
            root=Path(tmp)
            quota=root/"response"
            quota.write_text(json.dumps({"status":"REQUEST_NOT_PROCESSED","message":["daily threshold exceeded"]}))
            table=root/"ln.data.1.AllData"
            header="series_id\tyear\tperiod\tvalue\tfootnote_codes\n"
            records=[f"{sid}\t2025\tM13\t{100 if economy.LABOR[k][2]=='people' else 5.4}\t\n"
                     for sid,k in economy.CPS.items()]
            table.write_text(header+"LNU01000000\t2025\tM01\t7\t\n"+"".join(records))
            class Cache:
                def download(self,url,body=None):
                    return (quota if body else table), {"url":url}
            values=defaultdict(dict)
            files,limited=economy.read_cps(Cache(),values,2025)
            self.assertEqual(files,[{"url":economy.CPS_BULK}])
            self.assertEqual(limited,{"url":economy.BLS_API})
            self.assertEqual(values["US","labor_force"],{2025:100000})
            self.assertEqual(values["US","unemployment_rate"],{2025:5.4})
            table.write_text(header+"".join(records[:-1]))
            with self.assertRaisesRegex(ValueError,"Incomplete national CPS"):
                economy.read_cps(Cache(),defaultdict(dict),2025)

    def test_retention_preserves_original_source_and_does_not_overwrite_new_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            rid="0"*20
            region="place:0667000"
            folder=root/"releases"/rid
            oldcode="atlas_retained_"+"1"*20
            source={economy.BLS_ID:{"footnotes":{oldcode:"Original release."}}}
            mids=("employed","unemployed","labor_force")
            catalog={"geographies":{region:{}}, "metrics":{m:{"source":economy.BLS_ID} for m in mids}, "sources":source}
            shard={m:{"points":[[2025,i+2]]} for i,m in enumerate(mids)}
            shard["employed"]["flags"]={oldcode:[2025]}
            files={"catalog.json":catalog,"geo/place_0667000.json":shard}
            for name,content in files.items():
                release.dump(folder/name,content)
            pointer={"release":rid}
            release.dump(root/"current.json",pointer)
            release.dump(folder/"manifest.json",{**pointer,"sha256":{n:release.digest(release.encode(v)) for n,v in files.items()}})
            values=defaultdict(dict)
            flags=defaultdict(lambda:defaultdict(set))
            notes={}
            values[region,"unemployed"][2025]=99
            wanted={(region,m) for m in mids}
            self.assertEqual(economy.retain_city_year(root,wanted,2025,values,flags,notes),2)
            self.assertEqual(values[region,"unemployed"][2025],99)
            self.assertEqual(flags[region,"employed"][2025],{oldcode})
            self.assertEqual(flags[region,"labor_force"][2025],{"atlas_retained_"+rid})
            self.assertEqual(economy.retain_city_year(root,wanted,2026,values,flags,notes),0)
            (folder/"geo/place_0667000.json").write_text("{}")
            with self.assertRaisesRegex(ValueError,"integrity"):
                economy.retain_city_year(root,wanted,2025,values,flags,notes)
