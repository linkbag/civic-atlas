"""Exercise a real browser, project HTTP API and SQLite. --live uses an explicitly configured provider."""
import argparse
import functools
import json
import sys
import tempfile
import threading
import uuid
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import serve
from pipeline import model_providers as mp
from pipeline.private_copilot import Workbench
from pipeline.projects import Projects


def fixture_reply(url,headers,body,label):
    prompt=next(json.loads(m["content"]) for m in reversed(body["messages"]) if m["role"]=="user" and '"currentView"' in m["content"])
    evidence=[json.loads(m["content"]) for m in body["messages"] if m["role"]=="tool"]
    read=next((e for e in evidence if e.get("kind")=="project"),None)
    calc=next((e for e in evidence if e.get("kind")=="analysis"),None)
    if prompt.get("targetProject") is None:
        if calc:
            fn,args="create_project",{"title":"Pacific regions","add":[{"label":"Population","evidence":calc["ref"]}]}
        else:
            fn,args="calculate_indicator",{"expression":"population","regions":["US:state:06","CN:广东"],"from":"2022","to":"2022"}
    elif not read:
        fn,args="read_project",{}
    elif prompt["mode"]=="research":
        return {"choices":[{"message":{"content":"Saved notes include "+read["notes"]+" [E1]."}}]}
    elif prompt["mode"]=="review":
        fn,args="propose_project_edit",{"question":"How do the two cities compare?"}
    elif not calc:
        fn,args="calculate_indicator",{"expression":"population","regions":["US:place:0667000","US:place:5363000"],"from":"2024","to":"2024"}
    else:
        fn,args="edit_project",{"add":[{"label":"2024 population","evidence":calc["ref"]}]}
    return {"choices":[{"message":{"tool_calls":[{"id":"native-"+str(len(evidence)),"type":"function","function":{"name":fn,"arguments":json.dumps(args)}}]}}]}


@contextmanager
def workstation(live):
    with tempfile.TemporaryDirectory() as tmp:
        if live:
            cfg=ROOT/".work/providers.json"
            providers=mp.load_providers(cfg,serve.DIST,legacy=mp.config_json(ROOT/".work/mimo-settings.json") if (ROOT/".work/mimo-settings.json").exists() else {})
            providers.select("deepseek","deepseek-flash")
        else:
            client=mp.Client("deepseek","deepseek-flash","default",lambda:"fixture")
            providers=mp.Providers({"deepseek":{"deepseek-flash":client}},"deepseek")
        server=serve.AtlasServer(("127.0.0.1",0),functools.partial(serve.AtlasHandler,directory=str(serve.DIST)))
        bench=Workbench(tmp,serve.DIST/"data",providers)
        server.bench=server.project_bench=bench
        server.ai_enabled=True
        server.private_id="isolated-project-tests"
        server.provider="deepseek"
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            if live:
                yield "http://127.0.0.1:"+str(server.server_port),bench
            else:
                with patch.object(mp,"post_json",side_effect=fixture_reply):
                    yield "http://127.0.0.1:"+str(server.server_port),bench
        finally:
            server.shutdown();server.server_close();thread.join()


def exercise(browser,live):
    with workstation(live) as (url,bench):
        repo=Projects(bench.store)
        twin=str(uuid.uuid4());repo.change(twin,str(uuid.uuid4()),0,{"title":"Pacific comparison","notes":"Other unrelated project"}, {},create=True)
        ctx=browser.new_context(viewport={"width":1440,"height":1000},locale="en-US")
        page=ctx.new_page();errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.set_default_timeout(15000)
        page.goto(url+"/?lang=en#projects")
        page.locator("#pj-new").fill("Pacific comparison");page.get_by_role("button",name="Create project").click()
        expect(page.locator("#pj-notes")).to_be_visible()
        pid=page.url.split("#projects/")[-1]
        marker="Review sample "+uuid.uuid4().hex[:10]
        page.locator("#pj-notes").fill(marker);page.locator("#pj-save").click()
        expect(page.locator("#pj-save")).to_be_disabled()
        expect(page.locator(".proj-status")).to_contain_text("saved")
        page.locator("#pj-update").click()
        page.locator("#atlas-assistant [data-model-vendor]").select_option("deepseek")
        expect(page.locator("#atlas-assistant [data-model-id]")).to_have_value("deepseek-flash")
        expect(page.locator("#ac-access")).to_have_value("update")
        expect(page.locator("#ac-prompts")).to_contain_text("Add a city comparison")
        expect(page.locator("#ac-send-label")).to_have_text("Update project")
        def send(question,expected):
            page.locator("#ac-question").fill(question);page.locator("#ac-send").click()
            turn=page.locator("#ac-history .pr-turn").filter(has=page.get_by_role("heading",name=question,exact=True)).last
            try:
                expect(turn.locator(".pr-meta").first).to_contain_text("Completed",timeout=180000 if live else 25000)
                expect(turn).to_contain_text(expected,timeout=12000)
                expect(page.locator("#ac-new")).to_be_enabled(timeout=20000)
            except AssertionError:
                with bench.store.db() as db:
                    last=db.execute("SELECT id FROM turns ORDER BY rowid DESC LIMIT 1").fetchone()
                if last:
                    r=bench.store.turn(last[0]);print("Turn",r["status"],r["error"],[(s["name"],s["status"],s["result"].get("error")) for s in r["steps"]],flush=True)
                raise
            return turn
        send("Read the selected project and add one indicator named 2024 population comparing the population of San Francisco city, California and Seattle city, Washington for 2024. Use the population formula, one indicator covering both cities. Leave title, notes and research question unchanged.","Project saved at revision")
        after=repo.get(pid);assert after["version"]==3 and len(after["cards"])==1 and after["notes"]==marker
        analysis=after["cards"][0]["analysis"]
        rows={r["region"]:r for r in analysis["observations"] if r["period"]=="2024"}
        assert set(rows)=={"US:place:0667000","US:place:5363000"} and all(r["value"]>0 and r["sourceUrl"].startswith("https://") for r in rows.values()),rows
        print("Numeric results",[(r["place"],r["value"]) for r in rows.values()],flush=True)
        page.locator("#ac-close").click();page.reload()
        expect(page.locator(".proj-card")).to_contain_text("Seattle")
        page.locator("#world-mode").select_option("china")
        pending=[]
        page.route("**/api/private/history?*", lambda route: pending.append(route))
        with page.expect_request(lambda req: "/api/private/history?" in req.url):
            page.locator("#copilot").click()
        expect(page.locator("#ac-history")).to_have_attribute("aria-busy","true")
        page.locator("#ac-question").fill("Read my saved project")
        expect(page.locator("#ac-send")).to_be_disabled()
        assert len(pending)==1
        pending[0].continue_()
        page.unroute("**/api/private/history?*")
        expect(page.locator("#ac-history")).to_have_attribute("aria-busy","false")
        expect(page.locator("#ac-history")).to_contain_text("Project saved at revision")
        expect(page.locator("#ac-project")).to_have_value(pid)
        page.locator("#ac-access").select_option("research")
        prior=repo.get(pid)
        send("Read the selected project's saved notes and quote the exact text.",marker)
        assert repo.get(pid)==prior
        page.locator("#ac-access").select_option("review")
        projected=send('Propose changing only the saved research question to the exact sentence "How do the two cities compare?" Leave the title, notes and indicators untouched.',"Review project proposal")
        assert repo.get(pid)["question"]=="" and repo.get(pid)["version"]==3
        projected.get_by_role("link",name="Review project proposal").click()
        page.locator("#ac-close").click()
        expect(page.locator('[data-act="apply"]')).to_be_enabled()
        preview=page.locator('.proj-change[open]').filter(has=page.locator('[data-act="apply"]'))
        expect(preview).to_contain_text("How do the two cities compare?")
        page.locator('[data-act="apply"]').click()
        expect(page.locator("#pj-question")).to_have_value("How do the two cities compare?")
        page.reload();expect(page.locator("#pj-question")).to_have_value("How do the two cities compare?")
        undo=page.locator('[data-act="undo"]');undo.locator("xpath=ancestor::details/summary").click();undo.click()
        expect(page.locator("#pj-question")).to_have_value("")
        final=repo.get(pid);assert final["version"]==5 and final["notes"]==marker and final["cards"]==after["cards"]
        assert repo.get(twin)["version"]==1 and repo.get(twin)["notes"]=="Other unrelated project"
        page.locator("#atlasLanguage").select_option("zh-CN");expect(page.locator("#pj-propose")).to_have_text("建议更改")
        page.locator("#atlasLanguage").select_option("en")
        page.get_by_role("link",name="All projects").click()
        page.locator("#pj-ai-new").click()
        expect(page.locator("#ac-project")).to_have_value("new")
        expect(page.locator("#ac-prompts")).to_contain_text("Start a U.S.–China comparison")
        expect(page.locator("#ac-send-label")).to_have_text("Create project")
        page.get_by_role("button",name="Start a U.S.–China comparison").click()
        expect(page.locator("#ac-question")).to_have_value("Create a project called Pacific regions. Add 2022 population for California and Guangdong with sources.")
        expect(page.locator("#ac-access")).to_have_value("update")
        created=send('Create a new research project titled "Pacific regions". Populate it with one indicator for 2022 population comparing California state in the U.S. and Guangdong province in China. Use the atlas data and attach the calculation.',"Open saved project")
        expect(page.locator("#ac-project")).not_to_have_value("new")
        expect(page.locator("#ac-access")).to_have_value("review")
        created.get_by_role("link",name="Open saved project",exact=True).last.click()
        page.locator("#ac-close").click()
        expect(page.locator("#main h1")).to_have_text("Pacific regions")
        newpid=page.url.split("#projects/")[-1]
        new=repo.get(newpid)
        assert set(new["cards"][0]["analysis"]["regions"])=={"US:state:06","CN:广东"} and new["version"]==1
        assert all(r["value"] is not None for r in new["cards"][0]["analysis"]["observations"])
        ctx.close();assert not errors,errors
        print(("Live DeepSeek Flash" if live else "Provider fixture")+" passed native project write, scoped read from China, preview, apply, reload, undo, twin isolation and creation of a populated U.S.–China project.",flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live",action="store_true")
    parser.add_argument("--browser",choices=("chromium","firefox","webkit"),default="chromium")
    args=parser.parse_args()
    with sync_playwright() as p:
        browser=getattr(p,args.browser).launch()
        try:exercise(browser,args.live)
        finally:browser.close()
