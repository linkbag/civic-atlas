import functools
import hashlib
import json
import math
import os
import socket
import sqlite3
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import zipfile
from collections import Counter
from contextlib import closing
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import MagicMock, patch

import serve
from ops import install_jingwei
from pipeline import china_bridge as bridge
from pipeline.world_workstation import ChinaWorkspace


def fixture(path, approved=True):
    path.parent.mkdir(parents=True,exist_ok=True)
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""
          CREATE TABLE settings(name,value);
          CREATE TABLE observations(id,region,metric,category,unit,basis,period,value,status,source_url,source_title,publisher,hash,retrieved_at,evidence);
          CREATE TABLE sources(url,hash);
          CREATE TABLE rolling_sources(url);
          CREATE TABLE public_data_rights(source_url,mode,credit,terms,catalogue);
          CREATE TABLE briefs(body);
          INSERT INTO briefs VALUES ('PRIVATE-BRIEF-CANARY');
        """)
        if approved:
            db.execute("INSERT INTO settings VALUES ('public_distribution_version','1')")
        for i in (1,2):
            url=f"https://example.org/series/{i}"
            db.execute("INSERT INTO sources VALUES (?,?)",(url,'a'*64))
            db.execute("INSERT INTO public_data_rights VALUES (?,'facts_only','Agency','','')",(url,))
            for year,value in ((2020,None),(2021,0 if i==1 else 2)):
                db.execute("INSERT INTO observations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                           (i*10+year-2020,'北京','人口出生率','人口民生','‰','annual resident',str(year),value,
                            '原表留白' if value is None else '已采集',url,'City table','Agency','a'*64,'2026-01-01','PRIVATE-SOURCE-TEXT'))
        db.commit()


def archive(root,db):
    zip_path=root/"public-data.zip"
    with zipfile.ZipFile(zip_path,"w",zipfile.ZIP_DEFLATED) as f:
        f.write(db,"macro.sqlite3")
    return zip_path,bridge.sha(zip_path.read_bytes())


class ProjectionTests(unittest.TestCase):
    def test_public_release_integrity_and_all_observation_ids(self):
        snapshot = json.loads((bridge.OUTPUT/"index.json").read_bytes())
        self.assertEqual(snapshot["release"],bridge.REVIEWED_ZIP_SHA256)
        self.assertEqual(snapshot["distribution"],"public")
        index,refs,allids,counts = snapshot["metrics"],snapshot["sources"],set(),Counter()
        for region in snapshot["regions"]:
            raw = (bridge.OUTPUT/region["shard"]).read_bytes()
            self.assertEqual(hashlib.sha256(raw).hexdigest(),region["sha256"])
            shard=json.loads(raw)
            self.assertEqual(shard["region"],region["id"])
            self.assertTrue(region["nameEn"].isascii(),region["nameEn"])
            for mid,points in shard["series"].items():
                metric=index[mid]
                self.assertEqual(mid,"cn_"+bridge.sha(bridge.encode([metric[k] for k in ("name","category","unit","basis")]))[:16])
                for period,value,sid,status,oid,h,when,older in points:
                    self.assertIn(sid,refs)
                    self.assertNotIn(oid,allids)
                    allids.add(oid)
                    self.assertTrue(when and h and status)
                    self.assertTrue(value is None or math.isfinite(value))
                    counts["rows"]+=1
                    counts["numeric" if value is not None else "gaps"]+=1
        self.assertEqual(len(index),864)
        self.assertEqual(counts,Counter(rows=184366,numeric=161697,gaps=22669))
        self.assertEqual({k:snapshot["summary"][k] for k in counts},dict(counts))
        self.assertEqual(sum(r["target"] for r in snapshot["regions"]),79)
        self.assertEqual(sum(r["municipality"] for r in snapshot["regions"]),4)

    def test_reproducible_build_retains_conflicts_zero_and_raw_blanks(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);db=root/"test.sqlite";fixture(db);bundle,key=archive(root,db)
            out=root/"out"
            bridge.build(bundle,out,key)
            first=(out/"index.json").read_bytes()
            idx=json.loads(first);reg=idx["regions"][0]
            shard=(out/reg["shard"]).read_bytes()
            points=next(iter(json.loads(shard)["series"].values()))
            self.assertEqual([p[1] for p in points],[None,None,0,2])
            self.assertNotIn(b'PRIVATE',first+shard)
            (out/reg["shard"]).write_bytes(b'corrupt')
            bridge.build(bundle,out,key)
            self.assertEqual(first,(out/"index.json").read_bytes())
            self.assertEqual(shard,(out/reg["shard"]).read_bytes())
            with self.assertRaisesRegex(ValueError,"differs"):
                bridge.build(bundle,out,"f"*64)
            with closing(sqlite3.connect(db)) as conn:
                conn.execute("DELETE FROM public_data_rights WHERE source_url LIKE '%/2'");conn.commit()
            bundle,key=archive(root,db)
            with self.assertRaisesRegex(ValueError,"rights"):
                bridge.build(bundle,out,key)
            self.assertEqual(first,(out/"index.json").read_bytes())

    def test_local_database_wal_versions_and_isolation(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);db=root/"test.sqlite";fixture(db,approved=False);out=root/"private"
            bundle,key=archive(root,db)
            with self.assertRaisesRegex(ValueError,"reviewed"):
                bridge.build(bundle,root/"public",key)
            with self.assertRaisesRegex(ValueError,"outside dist"):
                bridge.sync_local(db,bridge.OUTPUT/"unsafe")
            with closing(sqlite3.connect(db)) as writer:
                writer.execute("PRAGMA journal_mode=WAL")
                writer.execute("UPDATE observations SET value=30 WHERE id=21")
                first=bridge.sync_local(db,out)
                self.assertEqual(bridge.sync_local(db,out)["release"],first["release"])
                writer.commit()
                second=bridge.sync_local(db,out)
            self.assertNotEqual(first["release"],second["release"])
            self.assertEqual(json.loads((out/"current.json").read_bytes())["release"],second["release"])
            self.assertEqual(second["distribution"],"private-local")
            for idx,last in ((first,2),(second,30)):
                content=(out/idx["release"]/idx["regions"][0]["shard"]).read_bytes()
                self.assertNotIn(b'PRIVATE-',content)
                self.assertEqual(next(iter(json.loads(content)["series"].values()))[-1][1],last)
            (out/second["release"]/idx["regions"][0]["shard"]).write_text('broken')
            self.assertEqual(bridge.sync_local(db,out)["release"],second["release"])
            restored=(out/second["release"]/second["regions"][0]["shard"]).read_bytes()
            self.assertEqual(bridge.sha(restored),second["regions"][0]["sha256"])


class ChinaConsoleTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base=Path(self.tmp.name)
        self.root=self.base/"jingwei"
        fixture(self.root/"data/macro.sqlite3")
        (self.root/"app.py").write_text("LOCAL_API_VERSION = 4\n")
        self.ws=ChinaWorkspace(self.root,self.base/"work",False)

    def test_console_probe_matches_configured_ledger_and_api_version(self):
        opener=MagicMock()
        def response(value):
            result=MagicMock()
            result.__enter__.return_value.read.return_value=json.dumps(value).encode()
            return result
        exact={"app":"cn-macro-observatory","instance":self.ws.identity,"api_version":4}
        opener.open.side_effect=[response({**exact,"instance":"other"}),response({**exact,"api_version":3}),
                                 response(exact),response({"enabled":True}),response(exact),response({}),
                                 response(exact),response({"enabled":False})]
        with patch("socket.socket.bind",side_effect=OSError),patch("socket.create_connection"), \
                patch("urllib.request.build_opener",return_value=opener),patch("subprocess.Popen") as proc:
            self.assertEqual(self.ws.console(),"http://127.0.0.1:8900")
            proc.assert_not_called()

    def test_manual_launch_preserves_enabled_console_and_uses_free_port(self):
        from http.server import BaseHTTPRequestHandler
        identity=self.ws.identity
        class Status(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path=="/api/status":
                    info={"app":"cn-macro-observatory","instance":identity,"api_version":4}
                elif self.path=="/api/copilot/status":
                    info={"enabled":self.server.enabled}
                else:
                    self.send_error(404)
                    return
                self.send_response(200);self.end_headers();self.wfile.write(json.dumps(info).encode())
            def log_message(self,*args):
                pass
        def listener(port,enabled):
            server=ThreadingHTTPServer(("127.0.0.1",port),Status)
            server.enabled=enabled
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            self.addCleanup(thread.join);self.addCleanup(server.server_close);self.addCleanup(server.shutdown)
            return server.server_port
        ai_port=listener(0,True)
        with socket.socket() as reserved:
            reserved.bind(("127.0.0.1",0));manual_port=reserved.getsockname()[1]
        self.ws.console_ports=[ai_port,manual_port]
        python=self.root/(".venv/Scripts/python.exe" if os.name=="nt" else ".venv/bin/python")
        python.parent.mkdir(parents=True);python.touch()
        def launch(args,**opts):
            self.assertEqual(args,[str(python),str(self.root/"app.py"),"serve","--port",str(manual_port)])
            self.assertEqual(opts["env"]["MACRO_AI_DISABLED"],"1")
            self.assertEqual(opts["env"]["MACRO_DATA_DIR"],str(self.ws.database.parent))
            self.assertEqual(listener(manual_port,False),manual_port)
            return MagicMock()
        with patch("subprocess.Popen",side_effect=launch) as spawn:
            self.assertEqual(self.ws.console(),f"http://127.0.0.1:{manual_port}")
            self.assertEqual(self.ws.console(),f"http://127.0.0.1:{manual_port}")
            spawn.assert_called_once()
        ai_ws=ChinaWorkspace(self.root,self.base/"work",True);ai_ws.console_ports=[ai_port,manual_port]
        self.assertEqual(ai_ws.console(),f"http://127.0.0.1:{ai_port}")

    def test_root_changes_do_not_disclose_previous_snapshot(self):
        other=ChinaWorkspace(self.base/"other",self.base/"work",False)
        no_root=ChinaWorkspace(None,self.base/"work",False)
        idx=bridge.sync_local(self.ws.database,self.ws.workspace)
        self.assertTrue(self.ws.index_url().endswith(idx["release"]+"/index.json"))
        self.assertFalse(other.index_url());self.assertFalse(no_root.index_url())
        self.assertNotEqual(self.ws.workspace,other.workspace)
        self.assertNotEqual(no_root.workspace,self.ws.workspace)
        (self.ws.workspace/"current.json").write_text('bad')
        self.assertIsNone(self.ws.index_url())

    def test_install_selects_existing_without_writing_ledger_or_fetching(self):
        work=self.base/"install-work"
        before=self.ws.database.read_bytes()
        with patch.dict(os.environ,{"JINGWEI_ROOT":str(self.root)}),patch.object(install_jingwei,"prepare") as prepare:
            self.assertEqual(install_jingwei.install(work),self.root)
            self.assertEqual(install_jingwei.install(work,self.root),self.root)
            prepare.assert_not_called()
        self.assertEqual(json.loads((work/"jingwei-settings.json").read_bytes()),{"root":str(self.root)})
        self.assertEqual(self.ws.database.read_bytes(),before)
        with self.assertRaisesRegex(ValueError,"selected installation"):
            install_jingwei.install(work,self.base/"missing")
        self.assertEqual(json.loads((work/"jingwei-settings.json").read_bytes()),{"root":str(self.root)})
        with patch.object(install_jingwei,"prepare",side_effect=OSError("failed bootstrap")):
            with self.assertRaisesRegex(OSError,"failed bootstrap"):
                install_jingwei.install(work,use_public=True)
        self.assertEqual(json.loads((work/"jingwei-settings.json").read_bytes()),{"root":str(self.root)})

    def test_sync_failure_retains_snapshot_and_releases_lock(self):
        bridge.sync_local(self.ws.database,self.ws.workspace)
        before=self.ws.index_url()
        finished=threading.Event()
        def fail(*args):
            finished.set()
            raise ValueError("source failure")
        with patch.object(bridge,"sync_local",side_effect=fail):
            self.ws.sync();self.assertTrue(finished.wait(2))
            self.assertTrue(self.ws.lock.acquire(timeout=2));self.ws.lock.release()
        self.assertEqual(self.ws.index_url(),before)
        self.assertIn("failed",self.ws.status()["error"])

    def test_http_reads_only_projected_records_and_sync_has_no_path_input(self):
        idx=bridge.sync_local(self.ws.database,self.ws.workspace)
        server=ThreadingHTTPServer(("127.0.0.1",0),functools.partial(serve.AtlasHandler,directory=str(serve.DIST)))
        server.china=self.ws;server.ai_enabled=False;server.private_id=None
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        self.addCleanup(thread.join);self.addCleanup(server.server_close);self.addCleanup(server.shutdown)
        target=f"http://127.0.0.1:{server.server_port}"
        def request(path,body=None,**headers):
            try:
                with urllib.request.urlopen(urllib.request.Request(target+path,data=body,headers={"Origin":target,**headers}),timeout=3) as r:
                    return r.status,r.read()
            except urllib.error.HTTPError as err:
                return err.code,err.read()
        status=json.loads(request('/api/china/status')[1])
        self.assertTrue(serve.matching_workstation(target+"/",False,None,self.ws.identity))
        self.assertFalse(serve.matching_workstation(target+"/",False,None,"wrong-ledger"))
        self.assertFalse(serve.matching_workstation(target+"/",False,None,None))
        self.assertEqual(json.loads(request(status["indexUrl"])[1])["release"],idx["release"])
        self.assertEqual(request(status["indexUrl"],**{"Sec-Fetch-Site":"cross-site"})[0],403)
        self.assertEqual(request('/api/china/sync',b'{}')[0],400)
        self.assertEqual(request('/api/china/console',b'',Origin='http://other.invalid')[0],403)
        self.assertEqual(request('/api/china/releases/'+idx["release"]+'/macro.sqlite3')[0],404)
        server.china=ChinaWorkspace(None,self.base/"work",False)
        self.assertEqual(request(status["indexUrl"])[0],404)
