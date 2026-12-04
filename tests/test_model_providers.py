"""Vendor contracts run without networking, a paid account or workstation credentials."""
import io
import json
import os
import tempfile
import unittest
import urllib.error
import uuid
from pathlib import Path
from unittest.mock import patch

from pipeline import model_providers as mp, release
from pipeline.private_copilot import Workbench
from pipeline.private_store import Conflict
from pipeline.world_workstation import draft


class ProviderTests(unittest.TestCase):
    def setUp(self):
        directory=tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root=Path(directory.name)
        self.cfg=self.root/"providers.json"
        self.keys={v.env:"fixture-"+k+"-value" for k,v in mp.VENDORS.items()}
        self.clean=patch.dict(os.environ,self.keys)
        self.clean.start()
        self.addCleanup(self.clean.stop)

    def registry(self,settings=None):
        if settings is not None:
            self.cfg.write_text(json.dumps(settings),"utf8")
        return mp.load_providers(self.cfg,self.root/"dist")

    def request(self,pid,thread=None):
        return dict(id=str(uuid.uuid4()),thread=thread or str(uuid.uuid4()),mode="research",locale="en",
                    question="Read the current selection.",provider=pid,model=mp.VENDORS[pid].model,route="default",
                    release=release.read(release.DATA/"current.json")["release"],workspace={"view":"world"})

    def test_all_fourteen_providers_execute_two_calls_and_return_actual_receipts(self):
        providers=self.registry()
        self.assertEqual(len(providers.clients),14)
        self.assertTrue(all(p["configured"] for p in providers.catalog()["providers"]))
        for pid,vendor in mp.VENDORS.items():
            with self.subTest(provider=pid):
                req=self.request(pid)
                bench=Workbench(self.root/pid,release.DATA,providers)
                bench.store.start(req)
                requests=[]
                def transport(url,headers,body,label):
                    self.assertEqual(url,vendor.endpoint)
                    self.assertIn(self.keys[vendor.env],str(headers))
                    self.assertEqual(body["model"],vendor.model)
                    requests.append(body)
                    tools=["inspect_workspace","list_saved_indicators"]
                    if pid=="anthropic":
                        self.assertIn("system",body)
                        self.assertIn("input_schema",body["tools"][0])
                        if len(requests)==1:
                            return dict(content=[dict(type="thinking",thinking="private-continuation",signature="signed")]+[
                                dict(type="tool_use",id="call"+str(i),name=n,input={}) for i,n in enumerate(tools)])
                        self.assertEqual(body["messages"][-2]["content"][0]["signature"],"signed")
                        self.assertEqual([b["tool_use_id"] for b in body["messages"][-1]["content"]],["call0","call1"])
                        return dict(content=[dict(type="text",text="Reviewed.")])
                    if len(requests)==1:
                        msg=dict(role="assistant",content=None,tool_calls=[dict(id="call"+str(i),type="function",
                                 function=dict(name=n,arguments="{}")) for i,n in enumerate(tools)])
                        if pid=="gemini":
                            msg["tool_calls"][0]["extra_content"]={"google":{"thought_signature":"private-continuation"}}
                        elif pid in ("muse","kimi","deepseek","stepfun","glm","hunyuan","minimax","ergo"):
                            msg["reasoning_content"]="private-continuation"
                    else:
                        msgs=body["messages"]
                        self.assertEqual([m["tool_call_id"] for m in msgs[-2:]],["call0","call1"])
                        if pid=="gemini":
                            self.assertEqual(msgs[-3]["tool_calls"][0]["extra_content"]["google"]["thought_signature"],"private-continuation")
                        if pid in ("muse","kimi","deepseek","stepfun","glm","hunyuan","minimax","ergo"):
                            self.assertEqual(msgs[-3]["reasoning_content"],"private-continuation")
                        msg=dict(content="Reviewed.")
                    return {"choices":[{"message":msg}]}
                with patch.object(mp,"post_json",side_effect=transport):
                    bench.run(req)
                result=bench.store.turn(req["id"])
                self.assertEqual(result["status"],"completed",result["error"])
                self.assertEqual([s["name"] for s in result["steps"]],["inspect_workspace","list_saved_indicators"])
                self.assertEqual(len(requests),2)
                self.assertNotIn("private-continuation",json.dumps(result))
                self.assertEqual((result["provider"],result["model"]),(pid,vendor.model))

    def test_every_provider_can_save_a_verified_cross_country_indicator(self):
        providers=self.registry()
        for pid,vendor in mp.VENDORS.items():
            with self.subTest(provider=pid):
                req={**self.request(pid),"mode":"update"}
                bench=Workbench(self.root/pid,release.DATA,providers)
                bench.store.start(req)
                replies=iter([("calculate_indicator",{"expression":"birth_rate - death_rate","regions":["US:state:06","CN:广东"],
                                                       "from":"2024","to":"2024"}),
                              ("save_indicator",{"name":"Natural increase","evidence":"E1"}),(None,{})])
                def transport(url,headers,body,label):
                    name,args=next(replies)
                    if pid=="anthropic":
                        return {"content":[dict(type="tool_use",id=name,name=name,input=args) if name else
                                           dict(type="text",text="Saved using [E1].")]}
                    return {"choices":[{"message":{"tool_calls":[dict(id=name,function=dict(name=name,arguments=json.dumps(args)))]}
                                         if name else {"content":"Saved using [E1]."}}]}
                with patch.object(mp,"post_json",side_effect=transport):
                    bench.run(req)
                result=bench.store.turn(req["id"])
                self.assertEqual(result["status"],"completed",result)
                self.assertEqual([r["status"] for r in result["steps"]],["ok","ok"])
                saved=bench.store.formulas()[0]
                self.assertEqual(saved["regions"],["US:state:06","CN:广东"])
                self.assertEqual(saved["turn"],req["id"])
                self.assertEqual(saved["version"],1)

    def test_private_history_cannot_cross_vendor_or_account_region_and_retries_pin_selection(self):
        providers=self.registry()
        bench=Workbench(self.root/"turns",release.DATA,providers)
        r=self.request("openai")
        for pid,route,text in [("gemini","default","foreign user text"),("openai","cn","different region"),("openai","default","my prior message")]:
            old={**self.request(pid,r["thread"]),"route":route,"question":text}
            bench.store.start(old);bench.store.finish(old["id"],"completed","done")
        bench.store.start(r)
        for alternate in [{"provider":"kimi"},{"model":"other"},{"route":"cn"}]:
            with self.assertRaises(Conflict):bench.store.start({**r,**alternate})
        with patch.object(mp,"post_json",side_effect=mp.ProviderError("test outage")) as http:
            bench.run(r)
        transcript=json.dumps(http.call_args.args[2]["messages"])
        self.assertNotIn("foreign user text",transcript)
        self.assertNotIn("different region",transcript)
        self.assertIn("my prior message",transcript)
        self.assertEqual(http.call_count,1)
        self.assertEqual(bench.store.turn(r["id"])["status"],"failed")

    def test_workstation_catalog_and_selection_never_expose_credentials_or_paths(self):
        key=self.root/"local-private-credential"
        key.write_text("fixture-only","utf8")
        providers=self.registry({"default":"openai","providers":{"openai":{"keyFile":str(key),"models":["test-one","test-two"]},
                                                                 "kimi":{"route":"cn"},"ergo":{"enabled":False}}})
        public=json.dumps(providers.catalog())
        for private in [str(key),key.name,"fixture-only","keyFile",*self.keys.values()]:
            self.assertNotIn(private,public)
        self.assertEqual(providers.select().model,"test-one")
        self.assertEqual(providers.select("openai","test-two").credential(),"fixture-only")
        self.assertEqual(providers.select("kimi").endpoint,"https://api.moonshot.cn/v1/chat/completions")
        for args in [("missing",),("openai","https://example.invalid"),("ergo",),([],)]:
            with self.assertRaises(mp.SelectionError):providers.select(*args)
        for cfg in [{"providers":{"mimo":{"url":"http://example.invalid"}}},{"default":"absent"},
                    {"providers":{"kimi":{"route":"https://example.invalid"}}},{"providers":{"mimo":{"keyFile":str(self.root/"dist"/"key")}}}]:
            with self.assertRaises(ValueError):self.registry(cfg)
        with patch.dict(os.environ,{},clear=True):
            self.assertEqual(self.registry({}).clients,{})

    def test_transport_refuses_redirects_truncated_results_and_oversized_responses(self):
        self.assertIsNone(mp.NoRedirect().redirect_request(None,None,307,"",{},"https://example.invalid"))
        with patch("urllib.request.build_opener") as op:
            error=urllib.error.HTTPError("https://example.invalid",401,"fixture-secret",{},None)
            op.return_value.open.side_effect=error
            with self.assertRaisesRegex(mp.ProviderError,"HTTP 401") as ctx:self.registry().select("gemini").reply([],[])
            self.assertNotIn("fixture-secret",str(ctx.exception))
            op.return_value.open.side_effect=None
            op.return_value.open.return_value=io.BytesIO(b" "* (mp.REPLY_LIMIT+1))
            with self.assertRaisesRegex(mp.ProviderError,"size limit"):self.registry().select("gemini").reply([],[])
        for data in [{}, {"choices":[]},{"choices":[{"finish_reason":"length","message":{"content":"partial"}}]}]:
            with patch.object(mp,"post_json",return_value=data),self.assertRaises(mp.ProviderError):
                self.registry().select("openai").reply([],[])

    def test_formula_drafts_validate_the_selected_providers_structured_output(self):
        req={"question":"Population","variables":[dict(id="population",name="Population",unit="people")]}
        for pid in mp.VENDORS:
            result={"name":"Residents","expression":"population","note":"Annual."}
            def shape():
                if pid=="anthropic":
                    return {"content":[dict(type="tool_use",id="f1",name="draft_indicator",input=result)]}
                return {"choices":[{"message":{"tool_calls":[dict(id="f1",function=dict(name="draft_indicator",arguments=json.dumps(result)))]}}]}
            with self.subTest(provider=pid):
                with patch.object(mp,"post_json",return_value=shape()):
                    self.assertEqual(draft(self.registry().select(pid),req),result)
                result["expression"]="unissued_variable"
                with patch.object(mp,"post_json",return_value=shape()),self.assertRaises(mp.ProviderError):
                    draft(self.registry().select(pid),req)
