"""Exercise real published shards and the same calculator used by the UI."""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

from pipeline import atlas_agent, release
from pipeline.world_workstation import ChinaWorkspace
from pipeline.private_copilot import ResearchTurn, brief_tool_result
from pipeline.private_store import Conflict, Store

class AtlasToolsTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Store(Path(temp.name))
        self.request = {"id":str(uuid.uuid4()),"thread":str(uuid.uuid4()),"release":release.read(release.DATA/"current.json")["release"],
                        "mode":"update","locale":"en","question":"Calculate the current indicator.",
                        "workspace":atlas_agent.context({"workspace":{"view":"studio","regions":["US:state:06","CN:广东"],"expression":"birth_rate - death_rate"}})}
        self.store.start(self.request)
        self.session = ResearchTurn(self.store,release.DATA,self.request)
        self.session.china = None

    def call(self,tool,**args):
        step = self.store.step(self.request["id"],tool,args)
        return self.session.execute(tool,args,step)

    def test_two_country_evidence_and_saved_library(self):
        formula = self.request["workspace"]
        initial = self.call("inspect_workspace")
        self.assertEqual(initial["expression"],formula["expression"])
        result = self.call("calculate_indicator",expression=formula["expression"],regions=formula["regions"],**{"from":"2024","to":"2024"})
        ca,gd = result["observations"]
        self.assertAlmostEqual(ca["value"],2.847)
        self.assertAlmostEqual(gd["value"],3.69)
        self.assertEqual(result["latestCommon"],2024)
        self.assertTrue(all(o["unit"]=="per 1,000" and o["sourceUrl"].startswith("https://") and o["inputCount"]==2 for o in (ca,gd)))
        self.assertEqual(result["releases"]["US"],self.request["release"])
        receipt = self.call("save_indicator",name="Two regions",evidence=result["ref"])
        self.assertEqual(brief_tool_result(receipt)["evidence"],result["ref"])
        self.assertEqual(Store(self.store.directory).formulas()[0]["expression"],formula["expression"])
        with self.assertRaises(Conflict):
            self.call("save_indicator",name="Two regions",evidence=result["ref"])
        self.call("list_saved_indicators")
        self.assertEqual(self.call("save_indicator",name="Two regions",evidence=result["ref"],version=1)["version"],2)
        self.assertEqual(self.call("list_saved_indicators")["indicators"][0]["version"],2)

    def test_search_both_scripts_raw_values_and_missing_period(self):
        for text,gid in (("San Francisco","US:place:0667000"),("广东","CN:广东")):
            matches=self.call("catalog_search",kind="regions",query=text)["matches"]
            self.assertIn(gid,[g["id"] for g in matches])
        r=self.call("read_atlas_series",region_id="CN:广东",indicator_id="birth_rate",periods=["2024","1850"])
        self.assertEqual(r["observations"][0]["value"],8.89)
        self.assertIsNone(r["observations"][1]["value"])
        self.assertTrue(r["observations"][1]["gap"])
        self.assertTrue(r["observations"][0]["sourceUrl"])

    def test_mixed_currencies_and_infinite_arithmetic(self):
        args=dict(regions=["US:state:06","CN:广东"],**{"from":"2022","to":"2022"})
        r=self.call("calculate_indicator",expression="gdp / population",**args)
        self.assertEqual(len({o["unit"] for o in r["observations"]}),2)
        zero=self.call("calculate_indicator",expression="population / (population - population)",**args)
        self.assertTrue(all(x["value"] is None and x["gap"] for x in zero["observations"]))
        with self.assertRaises(ValueError):
            self.call("save_indicator",name="Blank",evidence=zero["ref"])

    def test_verified_user_input_and_missing_consent(self):
        header="format,id,name,name_zh,unit,basis,region,year,value,definition,source,source_url,reason"
        row="civic-atlas-input-v1,user_trips,Measured trips,,people,none,US:state:06,2022,91,Count of trips,QA origin,,"
        self.session.request["imports"]=[header+"\n"+row]
        r=self.call("calculate_indicator",expression="user_trips",regions=["US:state:06"])
        self.assertEqual(r["observations"][0]["value"],91)
        self.assertTrue(r["observations"][0]["inputs"][0]["userProvided"])
        self.session.request["imports"]=[]
        with self.assertRaises(ValueError):
            self.call("calculate_indicator",expression="user_trips",regions=["US:state:06"])

    def test_duplicate_context_changed_release_bad_inputs_and_missing_runtime(self):
        self.assertFalse(self.store.start(self.request))
        with self.assertRaises(Conflict):
            self.store.start({**self.request,"workspace":{"view":"china"}})
        self.session.request["workspace"]["chinaRelease"]="0"*64
        with self.assertRaisesRegex(ValueError,"China release changed"):
            self.call("catalog_search",kind="regions",query="Seattle")
        with self.assertRaises(ValueError):
            atlas_agent.context({"workspace":{"regions":"not a list"}})
        with self.assertRaises(ValueError):
            atlas_agent.validate_imports({"imports":["x"*120001]})
        with patch("pipeline.atlas_agent.shutil.which",return_value=None),self.assertRaisesRegex(ValueError,"Node.js"):
            self.call("catalog_search",kind="regions",query="Seattle")

    def test_read_only_and_unverified_writes(self):
        with self.assertRaises(ValueError):
            self.call("save_indicator",name="Draft",evidence="E401")
        self.session.request["mode"]="research"
        with self.assertRaisesRegex(ValueError,"read-only"):
            self.call("sync_china")

class CollectorProtocolTests(unittest.TestCase):
    def test_start_only_a_named_collector_and_read_live_status(self):
        requests=[]
        class Console(BaseHTTPRequestHandler):
            def log_message(self,*args):
                pass
            def reply(self,data):
                self.send_response(200);self.end_headers();self.wfile.write(json.dumps(data).encode())
            def do_GET(self):
                requests.append(("GET",self.path,None))
                self.reply({"app":"cn-macro-observatory","adapters":["regional","transport"],"active":[],"running":False})
            def do_POST(self):
                body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                requests.append(("POST",self.path,body))
                self.reply({"started":True,"running":True})
        with HTTPServer(("127.0.0.1",0),Console) as server, tempfile.TemporaryDirectory() as tmp:
            worker=Thread(target=server.serve_forever,daemon=True);worker.start()
            try:
                china=ChinaWorkspace(None,tmp,False)
                with patch.object(china,"console",return_value=f"http://127.0.0.1:{server.server_port}"):
                    self.assertIn("transport",china.collection()["adapters"])
                    with self.assertRaises(ValueError):
                        china.collection("unknown")
                    self.assertTrue(china.collection("transport")["started"])
                self.assertEqual([r for r in requests if r[0]=="POST"],[("POST","/api/refresh",{"adapter":"transport"})])
            finally:
                server.shutdown();worker.join()
