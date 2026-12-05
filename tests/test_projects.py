import json
import tempfile
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pipeline import project_actions
from pipeline.private_copilot import Workbench
from pipeline.private_store import Conflict
from pipeline.projects import Projects, project_binding

ROOT = Path(__file__).resolve().parents[1]
def uid():
    return str(uuid.uuid4())


class Script:
    model = "fixture"
    def __init__(self):
        self.rounds=[]
        self.messages=[]
        self.catalogs=[]

    def reply(self,messages,tools,require_tool=False):
        self.messages.append(json.dumps(messages,ensure_ascii=False))
        self.catalogs.append({t["function"]["name"] for t in tools})
        action=self.rounds.pop(0)
        if callable(action):
            action=action()
        if isinstance(action,str):
            return {"content":action}
        name,args=action
        return {"tool_calls":[{"id":uid(),"function":{"name":name,"arguments":json.dumps(args)}}]}


class ProjectTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.script=Script()
        self.bench=Workbench(self.temp.name,ROOT/"dist/data",self.script)
        self.repo=Projects(self.bench.store)
        self.pid=uid()
        self.repo.change(self.pid,uid(),0,{"title":"Cohort","notes":"keep this note"}, {},create=True)
        self.release=json.loads((ROOT/"dist/data/current.json").read_text())["release"]

    def request(self,mode="update",pid=None,version=1,thread=None):
        return {"id":uid(),"thread":thread or uid(),"question":"Work on the selected project","mode":mode,
                "locale":"en","release":self.release,"provider":"mimo","model":"fixture","route":"default",
                "project":{"id":pid or self.pid,"version":version},"workspace":{"view":"world"},"imports":[]}

    def turn(self,req,*replies):
        self.script.rounds=list(replies)
        self.bench.store.start(req)
        self.bench.run(req)
        return self.bench.store.turn(req["id"])

    def test_create_edit_replays_and_rejects_reused_action(self):
        pid,cid=uid(),uid()
        doc={"title":"Project","question":"Question"}
        first=self.repo.change(pid,cid,0,doc,{},create=True)
        self.assertEqual(first,self.repo.change(pid,cid,0,doc,{},create=True))
        self.assertEqual(len(self.repo.get(pid)["changes"]),1)
        with self.assertRaises(Conflict):
            self.repo.change(pid,cid,0,{**doc,"question":"Different"}, {},create=True)
        op=uid()
        self.repo.change(pid,op,1,{"notes":"edit"}, {})
        self.repo.change(pid,op,1,{"notes":"edit"}, {})
        self.assertEqual(self.repo.get(pid)["version"],2)
        with self.assertRaises(Conflict):
            self.repo.change(pid,uid(),1,{"notes":"another"}, {})

    def test_apply_in_two_windows_commits_once_then_undo(self):
        proposal=self.repo.change(self.pid,uid(),1,{"question":"新问题"}, {},review=True)
        self.assertEqual(self.repo.get(self.pid)["question"],"")
        with ThreadPoolExecutor(2) as pool:
            responses=list(pool.map(lambda _:self.repo.transition(self.pid,proposal["change"],"apply"),range(2)))
        self.assertEqual(responses[0],responses[1])
        doc=self.repo.get(self.pid)
        self.assertEqual((doc["version"],doc["question"],doc["notes"]),(2,"新问题","keep this note"))
        self.repo.transition(self.pid,proposal["change"],"undo")
        self.repo.transition(self.pid,proposal["change"],"undo")
        self.assertEqual((self.repo.get(self.pid)["version"],self.repo.get(self.pid)["question"]),(3,""))

    def test_stale_proposal_discard_and_undo_preserve_human_change(self):
        proposal=self.repo.change(self.pid,uid(),1,{"title":"AI"}, {},review=True)
        human=self.repo.change(self.pid,uid(),1,{"title":"Human"}, {})
        self.repo.change(self.pid,uid(),2,{"notes":"Human revision"}, {})
        with self.assertRaises(Conflict):
            self.repo.transition(self.pid,proposal["change"],"apply")
        with self.assertRaises(Conflict):
            self.repo.transition(self.pid,human["change"],"undo")
        self.repo.transition(self.pid,proposal["change"],"discard")
        self.assertEqual(self.repo.transition(self.pid,proposal["change"],"discard")["status"],"discarded")
        self.assertEqual((self.repo.get(self.pid)["title"],self.repo.get(self.pid)["version"]),("Human",3))
        other=uid();self.repo.change(other,uid(),0,{"title":"Human"},{},create=True)
        with self.assertRaises(KeyError):
            self.repo.transition(other,proposal["change"],"apply")

    def test_unbacked_data_and_invalid_fields_are_rejected_atomically(self):
        for patch in ({"title":" "},{"unknown":6},{"notes":"x"*9001},{"remove":[uid()]},
                      {"add":[{"label":"Made up","observations":[]} ]},{"add":[{"label":"No evidence","evidence":"E27"}]}):
            with self.subTest(patch=list(patch)),self.assertRaises(ValueError):
                self.repo.change(self.pid,uid(),1,patch,{})
        self.assertEqual(len(self.repo.get(self.pid)["changes"]),1)
        for value in ({"id":self.pid,"version":True},{"id":"invalid","version":1},{"id":self.pid,"version":0}):
            with self.assertRaises(ValueError):
                project_binding(value)

    def test_read_only_cannot_write_and_isolates_same_name_and_history(self):
        tid=uid()
        other=uid();self.repo.change(other,uid(),0,{"title":"Cohort","notes":"different-only-451"},{},create=True)
        foreign=self.request("research",other,thread=tid);foreign["question"]="different-only-451"
        self.turn(foreign,("read_project",{}),"Read.")
        self.script.messages.clear()
        r=self.turn(self.request("research",thread=tid),("edit_project",{"notes":"wrong"}),("read_project",{}),"Read the selected record.")
        self.assertNotIn("edit_project",self.script.catalogs[-1])
        self.assertNotIn("list_saved_indicators",self.script.catalogs[-1])
        self.assertFalse(any("different-only-451" in m for m in self.script.messages))
        self.assertIn("keep this note",self.script.messages[-1])
        self.assertEqual(r["steps"][0]["status"],"failed")
        self.assertEqual(self.repo.get(self.pid)["version"],1)
        self.assertEqual(self.repo.get(other)["version"],1)

    def test_stale_model_edit_refuses_and_cancel_blocks_late_tool(self):
        req=self.request()
        def race():
            self.repo.change(self.pid,uid(),1,{"notes":"new human version"},{})
            return ("edit_project",{"notes":"would overwrite"})
        run=self.turn(req,("read_project",{}),race,"Saved.","Saved.")
        self.assertEqual(run["status"],"incomplete")
        self.assertEqual(self.repo.get(self.pid)["notes"],"new human version")
        req=self.request(version=2)
        def cancel():
            self.bench.store.cancel(req["id"])
            return ("edit_project",{"notes":"late"})
        r=self.turn(req,("read_project",{}),cancel)
        self.assertEqual(r["status"],"cancelled")
        self.assertEqual(self.repo.get(self.pid)["version"],2)

    def test_direct_edit_native_receipt_and_turn_retry(self):
        req=self.request()
        r=self.turn(req,("read_project",{}),("edit_project",{"notes":"updated"}))
        self.assertEqual(r["status"],"completed")
        self.assertEqual(r["steps"][-1]["result"]["version"],2)
        self.assertFalse(self.bench.store.start(req))
        with self.assertRaises(Conflict):
            self.bench.store.start({**req,"project":{"id":self.pid,"version":2}})
        self.assertEqual(len(self.repo.get(self.pid)["changes"]),2)
        req=self.request(version=1)
        with self.assertRaises(Conflict):
            self.bench.store.start(req)

    def test_general_copilot_creates_target_and_scoped_run_cannot_create_other(self):
        req=self.request()
        del req["project"]
        r=self.turn(req,("create_project",{"title":"New study","question":"Which year?"}))
        key=r["steps"][-1]["result"]["project"]
        self.assertEqual(self.repo.get(key)["question"],"Which year?")
        run=self.turn(self.request(),("create_project",{"title":"other"}),("read_project",{}),"Saved","Saved")
        self.assertEqual(run["steps"][0]["status"],"failed")
        self.assertEqual(len(self.repo.list()),2)

    def test_validated_manual_calculation_and_revision_guard(self):
        recipe={"label":"Population","expression":"population","regions":["US:state:06","CN:广东"],"from":"2022","to":"2022"}
        payload={"id":uid(),"version":1,"patch":{},"release":self.release,"calculations":[recipe]}
        received=project_actions.manual(self.bench,self.pid,payload,False)
        self.assertEqual(received,project_actions.manual(self.bench,self.pid,payload,False))
        card=self.repo.get(self.pid)["cards"][0];a=card["analysis"]
        self.assertEqual(set(a["regions"]),set(recipe["regions"]))
        self.assertTrue(a["sources"])
        self.assertTrue(all(r["sourceUrl"].startswith("https://") or r["sourceUrl"].startswith("http://") for r in a["observations"] if r["value"] is not None))
        self.assertEqual(self.repo.get(self.pid)["changes"][0]["diff"]["added"][0]["id"],card["id"])
        self.repo.change(self.pid,uid(),2,{"rename":[{"id":card["id"],"label":"People"}]}, {})
        self.assertEqual(self.repo.get(self.pid)["cards"][0]["analysis"],a)
        bad={**payload,"id":uid(),"version":3,"calculations":[{**recipe,"observations":[66]}]}
        with self.assertRaises(ValueError):
            project_actions.manual(self.bench,self.pid,bad,False)
        self.assertEqual(self.repo.get(self.pid)["version"],3)
