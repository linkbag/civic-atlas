"""Private research regressions using an offline Census fixture and the real release reader."""
import copy
import csv
import functools
import hashlib
import io
import json
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import uuid
from contextlib import redirect_stdout
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import serve
from pipeline import census, private_import, release
from pipeline.private_acs import CensusResearch, parse_shells, shell_url
from pipeline.private_copilot import MiMo, NoRedirect, ProviderError, ResearchTurn, Workbench
from pipeline.private_store import Conflict, Store

RID = release.read(release.DATA / "current.json")["release"]
BOSTON = "place:2507000"
SEATTLE = "place:5363000"
CODE = "B08201_002"
MID = "private_acs_b08201_002"
SHELL = """Unique ID|Table ID|Label|Indent|Universe|Title
B08201_001|B08201|Total:|0|Households|Vehicles available
B08201_002|B08201|No vehicle available|1|Households|Vehicles available
|B08201|1-person household:|1|Households|Vehicles available
B08201_008|B08201|No vehicle available|2|Households|Vehicles available
""".encode()
CELLS = b"GEO_ID|B08201_E002|B08201_M002\n0100000US|5000|98\n1600000US2507000|0|9\n"


def request(mode="update"):
    return dict(id=str(uuid.uuid4()), thread=str(uuid.uuid4()), mode=mode, locale="en",
                question="Review the available source evidence.", release=RID)


def cache_file(directory, url, content):
    sha = hashlib.sha256(content).hexdigest()
    (directory / sha).write_bytes(content)
    (directory / (hashlib.sha256(url.encode()).hexdigest()+".json")).write_text(json.dumps(
        dict(sha256=sha, url=url, retrievedAt="2026-06-01T12:00:00+00:00")), encoding="utf8")


def scripted_call(name, **args):
    return {"tool_calls":[{"id":"call_"+name, "type":"function", "function":{"name":name,"arguments":json.dumps(args)}}]}


class PrivateResearchTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.store = Store(self.root / "workspace")
        self.req = request()
        self.store.start(self.req)
        self.session = ResearchTurn(self.store, release.DATA, self.req)
        self.acs = self.session.census
        self.acs.bulk.offline = True
        self.acs.bulk.cache.mkdir()
        for year in (2024, 2025):
            cache_file(self.acs.bulk.cache, shell_url(year), SHELL)
            cache_file(self.acs.bulk.cache, census.acs_url(year, "B08201"), CELLS)

    def write(self, name, **args):
        step = self.store.step(self.req["id"], name, args)
        return self.session.execute(name, args, step)

    def collect(self, years=None):
        return self.session.collect_census(CODE, [BOSTON,SEATTLE], years or [2024,2025])

    def test_shell_hierarchy_exact_search_and_definition_guard(self):
        parsed = parse_shells(SHELL)
        self.assertEqual(parsed[CODE]["line"], "No vehicle available")
        self.assertEqual(parsed["B08201_008"]["line"], "1-person household / No vehicle available")
        self.assertEqual(self.acs.search(CODE,2025)["matches"][0]["variable"], CODE)
        self.assertEqual(parsed[CODE]["unit"], "households")
        with self.assertRaises(ValueError):
            parse_shells(SHELL.replace(b"|2|Households",b"|4|Households"))
        cache_file(self.acs.bulk.cache, shell_url(2024), SHELL.replace(b"|Households|",b"|Workers|"))
        with self.assertRaisesRegex(ValueError,"definition changed"):
            self.collect()

    def test_invalid_scope_and_corrupt_cache_are_rejected(self):
        for var, geos, years in ((CODE,[BOSTON],[2020]), (CODE,["place:0000000"],[2025]), ("B99999_001",[BOSTON],[2025]),
                                  (CODE,[BOSTON],[True]), (CODE,[BOSTON]*13,[2025])):
            with self.subTest(var=var,geos=geos,years=years), self.assertRaises(ValueError):
                self.acs.collect(var,geos,years)
        (self.acs.bulk.cache / hashlib.sha256(CELLS).hexdigest()).write_bytes(b"stale")
        with self.assertRaisesRegex(ValueError,"checksum mismatch"):
            self.collect()

    def test_nationwide_cohort_matches_the_release_and_previews_are_bounded(self):
        from pipeline.private_copilot import brief_tool_result
        found = self.session.collect_census(CODE,["all_geographies"],[2025])
        self.assertEqual({r["geo"] for r in found["rows"]},set(self.session.catalog["geographies"]))
        preview = brief_tool_result(found)
        self.assertTrue(preview["partialPreview"])
        self.assertEqual(preview["rowCount"],len(found["rows"]))
        self.assertLess(len(preview["rows"]),preview["rowCount"])
        self.assertEqual(preview["numericCount"],2)
        self.assertEqual(len(self.acs.collect(CODE,["all_states"],[2025])["rows"]),51)

    def test_manual_import_replays_cache_without_credentials(self):
        self.store.finish(self.req["id"],"completed")
        args = ["--private-dir",str(self.store.directory),"--offline","import",CODE,"--year","2025","--geography",BOSTON]
        with patch.object(MiMo,"_key",side_effect=AssertionError("Credential access in manual mode")), redirect_stdout(io.StringIO()) as out:
            private_import.main(args)
        self.assertEqual(json.loads(out.getvalue())["added"],1)
        self.assertEqual(self.store.metric(MID)[BOSTON],[[2025,0]])

    def test_official_zero_missing_moe_receipts_and_idempotent_import(self):
        found = self.collect()
        self.assertEqual(found["scope"],"official-acquisition")
        self.assertNotIn("release",found)
        values = {(r["geo"],r["year"]):r for r in found["rows"]}
        self.assertEqual((values[BOSTON,2025]["value"],values[BOSTON,2025]["moe"]), (0,9))
        self.assertIsNone(values[SEATTLE,2025]["value"])
        self.assertIn("absent",values[SEATTLE,2025]["gap"])
        self.assertEqual(values[BOSTON,2024]["sha256"],hashlib.sha256(CELLS).hexdigest())
        self.assertEqual(self.write("save_observations", candidate=found["candidate"])["added"],4)
        self.assertEqual(self.write("save_observations", candidate=found["candidate"])["unchanged"],4)
        self.assertEqual(self.store.catalog()["metrics"][MID]["geoCount"],2)
        self.assertEqual(self.store.metric(MID)[BOSTON], [[2024,0],[2025,0]])
        read = self.session.review_series(BOSTON,MID,["2025"])
        self.assertEqual((read["scope"],read["observations"][0]["moe"]),("private",9))
        self.assertNotIn("release",read)
        self.assertIn("2025",read["observations"][0]["sourceUrl"])
        exported = list(csv.DictReader(io.StringIO(self.store.metric_csv(MID).decode("utf-8-sig"))))
        self.assertEqual(len(exported),4)
        self.assertEqual(next(r["value"] for r in exported if r["geography_id"]==BOSTON),"0")
        gap = next(r for r in exported if r["geography_id"]==SEATTLE)
        self.assertEqual(gap["value"],"")
        self.assertIn("absent",gap["gap"])
        self.assertEqual(gap["file_sha256"],hashlib.sha256(CELLS).hexdigest())
        with self.store.db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM changes").fetchone()[0],4)

    def test_stale_value_to_gap_rolls_back_entire_import(self):
        first = self.collect()
        self.write("save_observations",candidate=first["candidate"])
        c = copy.deepcopy(first)
        c["rows"][0].update(value=7,moe=1)
        c["rows"][-2].update(value=None,moe=None,gap="Source missing")
        step = self.store.step(self.req["id"],"save_observations",{})
        with self.assertRaisesRegex(ValueError,"rolled back"):
            self.store.save_observations(c,self.req["id"],step)
        self.assertEqual(self.store.metric(MID)[BOSTON],[[2024,0],[2025,0]])

    def test_read_only_unknown_candidate_and_stale_release(self):
        with self.assertRaisesRegex(ValueError,"official source"):
            self.write("save_observations", candidate="invented")
        self.session.request = {**self.req,"mode":"research"}
        with self.assertRaisesRegex(ValueError,"read-only"):
            self.write("save_observations",candidate=self.collect()["candidate"])
        self.session.request = self.req
        with patch("pipeline.private_copilot.release.read",return_value={"release":"something-else"}):
            with self.assertRaises(Conflict):
                self.write("save_observations",candidate="x")
        with self.assertRaisesRegex(ValueError,"evidence IDs"):
            self.write("save_brief",title="Note",body="Source",evidence=["E99"])

    def test_brief_versions_preserve_evidence_and_stale_updates_fail(self):
        ev = self.collect()
        args = dict(title="Boston transport",body="Counts and 90% margins.",evidence=[ev["ref"]])
        created = self.write("save_brief", **args)
        with self.assertRaisesRegex(ValueError,"Read the current"):
            self.write("save_brief",brief_id=created["id"],version=1,**args)
        self.session.read_briefs(created["id"])
        updated = self.write("save_brief",**{**args,"body":"Reviewed counts."},brief_id=created["id"],version=1)
        self.assertEqual(updated["version"],2)
        self.assertEqual(self.store.briefs(created["id"],1)["body"],args["body"])
        self.assertEqual(self.store.briefs(created["id"])["body"],"Reviewed counts.")
        self.assertEqual(self.store.briefs(created["id"],1)["evidence"][0]["rows"],ev["rows"])
        with self.assertRaises(Conflict):
            self.write("save_brief",**args,brief_id=created["id"],version=1)

    def test_real_release_annual_and_subannual_evidence(self):
        fiscal = self.session.review_series(BOSTON,"ma_city_debt_service",["2025","1900"])
        self.assertEqual(fiscal["observations"][0]["value"],268526788)
        self.assertIn("islAmountType=Expenditures",fiscal["observations"][0]["sourceUrl"])
        self.assertIsNone(fiscal["observations"][1]["value"])
        self.assertEqual(fiscal["release"],RID)
        monthly = self.session.review_series("state:06","unemployment_sa_monthly",["2025-09"])
        self.assertEqual(monthly["frequency"],"Monthly")
        self.assertIsNotNone(monthly["observations"][0]["value"])
        self.assertIn(monthly["sourceSeriesId"],monthly["sourceUrl"])
        with self.assertRaises(ValueError):
            self.session.review_series(BOSTON,"population",["2025-00"])

    def test_read_only_shard_is_checked_against_pinned_manifest(self):
        path = self.root / "copy"
        folder = path / "releases" / RID
        (folder/"geo").mkdir(parents=True)
        shutil.copy(release.DATA/"current.json",path)
        for name in ("manifest.json","catalog.json","pulse.json"):
            shutil.copy(release.DATA/"releases"/RID/name,folder)
        (folder/"geo/place_2507000.json").write_text('{"population":{}}',encoding="utf8")
        other = ResearchTurn(self.store,path,self.req)
        with self.assertRaisesRegex(ValueError,"checksum"):
            other.review_series(BOSTON,"population")
        (folder/"catalog.json").write_text("{}",encoding="utf8")
        with self.assertRaisesRegex(ValueError,"checksum"):
            ResearchTurn(self.store,path,self.req)

    def test_duplicate_request_conflicting_request_and_interrupted_worker(self):
        self.assertFalse(self.store.start(self.req))
        with self.assertRaises(Conflict):
            self.store.start({**self.req,"question":"Different request."})
        with self.assertRaises(Conflict):
            self.store.start(request())
        step = self.store.step(self.req["id"],"save_observations",{})
        with self.store.db(write=True) as db:
            db.execute("UPDATE turns SET lease=0")
        self.assertTrue(self.store.start(request()))
        interrupted = self.store.turn(self.req["id"])
        self.assertEqual((interrupted["status"],interrupted["steps"][0]["status"]),("interrupted","failed"))
        with self.assertRaises(Conflict):
            self.store.save_observations(self.collect(),self.req["id"],step)


class AgentBoundaryTests(unittest.TestCase):
    def simulate(self, mode, replies):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        class Scripted:
            def reply(self, messages, tools, require_tool=False):
                next_reply = next(replies)
                if isinstance(next_reply,Exception):
                    raise next_reply
                return next_reply(messages) if callable(next_reply) else next_reply
        bench = Workbench(Path(tmp.name),release.DATA,Scripted())
        req = request(mode)
        bench.store.start(req)
        bench.run(req)
        return bench.store, bench.store.turn(req["id"])

    def test_worker_rejects_fabricated_numeric_writes_and_unsourced_claims(self):
        store, turn = self.simulate("update",iter([
            scripted_call("save_observations",candidate="invented",value=999999),
            {"content":"Everything was saved."},{"content":"Everything was saved."}]))
        self.assertEqual(turn["status"],"incomplete")
        self.assertNotIn("Everything was saved",turn["answer"])
        self.assertEqual(turn["steps"][0]["status"],"failed")
        self.assertFalse(store.catalog()["metrics"])
        store, turn = self.simulate("research",iter([scripted_call("save_brief",title="X",body="Y",evidence=["E1"]),
                                         {"content":"Created."},{"content":"Created."}]))
        self.assertFalse(store.briefs())
        self.assertEqual(turn["status"],"incomplete")

    def test_provider_failure_after_write_preserves_receipt(self):
        store, turn = self.simulate("update",iter([
            scripted_call("review_series",geography_id=BOSTON,indicator_id="ma_city_debt_service",periods=["2025"]),
            scripted_call("save_brief",title="Boston FY2025",body="See the fiscal year record.",evidence=["E1"]),
            ProviderError("Provider unavailable.")]))
        self.assertEqual(turn["status"],"failed")
        self.assertEqual([s["status"] for s in turn["steps"]],["ok","ok"])
        self.assertEqual(store.briefs()[0]["version"],1)

    def test_unissued_citations_are_corrected_or_withheld(self):
        source = scripted_call("search_sources",query="BLS")
        wrong = {"content":"The source is verified [E998]."}
        _, turn = self.simulate("research",iter([source,wrong,{"content":"BLS publishes LAUS [E1]."}]))
        self.assertEqual(turn["status"],"completed")
        self.assertEqual(turn["steps"][0]["result"]["ref"],"E1")
        _, turn = self.simulate("research",iter([source,wrong,wrong]))
        self.assertEqual(turn["status"],"incomplete")
        self.assertNotIn("E998",turn["answer"])

    def test_provider_errors_do_not_echo_key_and_redirects_are_refused(self):
        import urllib.error
        with tempfile.TemporaryDirectory() as tmp:
            keyfile=Path(tmp)/"credential"
            test_key="sk-"+"fixture"*7
            keyfile.write_text(test_key,encoding="utf8")
            client=MiMo(keyfile)
            with patch("urllib.request.build_opener") as op:
                op.return_value.open.side_effect=urllib.error.HTTPError("https://example.invalid",401,test_key,{},None)
                with self.assertRaisesRegex(ProviderError,"HTTP 401") as e:
                    client.reply([],[],True)
                self.assertNotIn(test_key,str(e.exception))
            self.assertIsNone(NoRedirect().redirect_request(None,None,302,"",{},"https://example.invalid"))


class PrivateHttpTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        handler = functools.partial(serve.AtlasHandler,directory=str(serve.DIST))
        self.server = ThreadingHTTPServer(("127.0.0.1",0),handler)
        self.server.bench = Workbench(Path(directory.name),release.DATA,None)
        self.server.private_id = "test-workspace"
        self.server.ai_enabled = False
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        thread = threading.Thread(target=self.server.serve_forever,daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def fetch(self, path, body=None, origin=None):
        req = urllib.request.Request(self.origin+path,data=body,headers={"Origin":origin or self.origin,"Content-Type":"application/json"})
        try:
            with urllib.request.urlopen(req,timeout=3) as r:
                return r.status,json.load(r)
        except urllib.error.HTTPError as e:
            return e.code,json.load(e)

    def test_private_no_key_viewer_and_ordinary_manual_mode(self):
        self.assertEqual(self.fetch("/api/private/catalog"),(200,{"metrics":{},"coverage":{},"revision":0}))
        self.assertTrue(self.fetch("/api/copilot/status")[1]["disabled"])
        self.assertEqual(self.fetch("/api/private/turns",b"{}")[0],403)
        self.server.bench = None
        self.assertEqual(self.fetch("/api/private/catalog")[0],403)

    def test_write_origin_release_and_status_are_validated_before_model_use(self):
        from unittest.mock import Mock
        self.server.ai_enabled = True
        self.server.bench.client = Mock(model="mimo-test")
        self.server.provider = "mimo"
        self.assertEqual(self.fetch("/api/private/turns",b"{}","http://example.invalid")[0],403)
        bad = {**request(),"release":"old-release"}
        self.assertEqual(self.fetch("/api/private/turns",json.dumps(bad).encode())[0],409)
        self.assertEqual(self.fetch("/api/copilot/status"),(200,{"available":True,"provider":"mimo","model":"mimo-test"}))
        self.server.bench.client.reply.assert_not_called()
