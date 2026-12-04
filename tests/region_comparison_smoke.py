"""Exercise regional comparison through the real browser. Optional isolated provider contract workstation."""
import argparse
import csv
import functools
import json
import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path
import sys
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import serve
from pipeline import model_providers as mp
from pipeline.private_copilot import Workbench


def compare(browser,url,width):
    ctx=browser.new_context(viewport={"width":width,"height":830},accept_downloads=True)
    page=ctx.new_page()
    errors=[]
    page.on("pageerror",lambda err:errors.append(str(err)))
    loc=page.locator
    page.goto(url+"/?lang=en#regions")
    expect(loc("#rc-values")).to_contain_text("8,584,629",timeout=30000)
    expect(loc("#world-mode")).to_have_value("regions")
    page.get_by_role("button",name="City and state",exact=True).click()
    expect(loc(".rc-qualifier")).to_contain_text("different administrative levels")
    page.get_by_role("button",name="Side by side",exact=True).click()
    expect(loc(".rc-panels .world-chart")).to_have_count(2)
    axes=loc(".rc-panels svg.world-chart").evaluate_all("els=>els.map(e=>Array.from(e.querySelectorAll('text')).map(t=>t.textContent))")
    assert axes[0]==axes[1]
    page.get_by_role("button",name="Two provinces",exact=True).click()
    expect(loc("#rc-values")).to_contain_text("Jiangsu")
    page.get_by_role("button",name="Four regions",exact=True).click()
    expect(loc("#rc-values button")).to_have_count(4)
    loc("#rc-metric").select_option("gdp")
    expect(loc('[data-layout="overlay"]')).to_be_disabled()
    expect(loc(".rc-panels article")).to_have_count(4)
    loc("#rc-scale").select_option("index")
    expect(loc('[data-layout="overlay"]')).to_be_enabled()
    expect(loc(".rc-qualifier")).to_contain_text("own currency")
    base=loc("#rc-base").input_value()
    loc("#rc-year").select_option(base)
    assert loc("#rc-values strong").all_text_contents()==["100"]*4
    loc('[data-layout="table"]').click()
    loc("#rc-common").check()
    with page.expect_download() as emitted:loc("#rc-export").click()
    with open(emitted.value.path(),encoding="utf-8-sig",newline="") as stream:
        rows=list(csv.DictReader(stream))
    assert len({r["region_id"] for r in rows})==4
    assert all(r["index_base_year"]==base and r["evidence_json"] for r in rows)
    assert {r["unit"] for r in rows}=={"USD","CNY"}
    page.get_by_role("button",name="Across countries",exact=True).click()
    expect(loc("#rc-values")).to_contain_text("Guangzhou")
    loc('[data-layout="table"]').click();loc("#rc-common").check()
    expect(loc(".rc-table tbody tr")).to_have_count(5)
    loc("#rc-year").select_option("2024")
    loc("#rc-values button").last.click()
    expect(loc("#rc-evidence")).to_contain_text("18,978,000")
    assert loc("#rc-evidence a[href^=http]").count()>0
    loc("#atlasLanguage").select_option("zh-CN")
    expect(loc("main h1")).to_have_text("地区比较")
    expect(loc("#rc-values")).to_contain_text("广州")
    saved=page.url
    page.reload();expect(loc(".rc-table tbody tr")).to_have_count(5)
    assert parse_qs(urlsplit(saved).fragment.split("?",1)[1])==parse_qs(urlsplit(page.url).fragment.split("?",1)[1])
    loc("#rc-find").fill("Seattle");loc("#rc-find").press("Enter")
    expect(loc("#rc-count")).to_have_text("3 / 8")
    loc("#copilot").click()
    expect(loc("#ac-scope")).to_contain_text("广州");loc("#ac-close").click()
    for q in ["Boston","Houston","Chicago","Pennsylvania","San Francisco"]:
        loc("#rc-find").fill(q);loc("#rc-find").press("Enter")
    expect(loc("#rc-count")).to_have_text("8 / 8")
    expect(loc("#rc-matches")).to_contain_text("八个地区")
    for _ in range(8):loc("#rc-chips button").last.click()
    expect(loc("#rc-results")).to_contain_text("请添加地区")
    assert page.evaluate("document.documentElement.scrollWidth")<=width
    ctx.close();assert not errors,errors
    print("Region comparison passed at",width,"CSS pixels")


@contextmanager
def fixture():
    providers=mp.Providers({pid:{model:mp.Client(pid,model,"default",lambda:"fixture") for model in models}
                           for pid,models in [("openai",["fixture-one","fixture-two"]),("anthropic",["fixture-claude"])]},"openai")
    seen=[]
    def transport(url,headers,body,label):
        model=body["model"];seen.append(model)
        claude=model=="fixture-claude"
        tools=body["tools"]
        form=(tools[0]["name"] if claude else tools[0]["function"]["name"])=="draft_indicator"
        results=any(b["type"]=="tool_result" for m in body["messages"] for b in m["content"]) if claude else any(m["role"]=="tool" for m in body["messages"])
        name="draft_indicator" if form else "inspect_workspace"
        args={"name":"Fixture residents","expression":"population","note":"Contract fixture."} if form else {}
        if claude:
            return {"content":[{"type":"text","text":"Workspace reviewed."} if results else dict(type="tool_use",id="c1",name=name,input=args)]}
        return {"choices":[{"message":{"content":"Workspace reviewed."} if results else {"tool_calls":[dict(id="c1",function=dict(name=name,arguments=json.dumps(args)))]}}]}
    with tempfile.TemporaryDirectory() as tmp,patch.object(mp,"post_json",side_effect=transport):
        server=serve.AtlasServer(("127.0.0.1",0),functools.partial(serve.AtlasHandler,directory=str(serve.DIST)))
        server.ai_enabled=True;server.bench=Workbench(tmp,serve.DIST/"data",providers);server.provider="openai"
        server.private_id="isolated-provider-contract"
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:yield f"http://127.0.0.1:{server.server_port}",seen
        finally:server.shutdown();thread.join();server.server_close()


def switch_providers(browser):
    with fixture() as (url,seen):
        ctx=browser.new_context();page=ctx.new_page();loc=page.locator
        page.goto(url+"/?lang=en#china")
        loc("#copilot").click()
        panel=loc("#atlas-assistant")
        p=panel.get_by_label("AI provider",exact=True);m=panel.get_by_label("Model",exact=True)
        expect(p).to_have_value("openai")
        assert p.locator("option:disabled").count()==12
        m.select_option("fixture-two")
        loc("#ac-question").fill("Review the current China workspace");loc("#ac-send").click()
        expect(loc("#ac-history .pr-turn").last).to_contain_text("Completed",timeout=20000)
        expect(loc("#ac-history .pr-turn").last).to_contain_text("fixture-two")
        p.select_option("anthropic");expect(m).to_have_value("fixture-claude")
        loc("#ac-question").fill("Review this selection");loc("#ac-send").click()
        expect(loc("#ac-history .pr-turn").nth(1)).to_contain_text("Completed",timeout=20000)
        expect(loc("#ac-history .pr-turn").nth(1)).to_contain_text("fixture-claude")
        loc("#ac-close").click();loc("#world-mode").select_option("lab")
        page.get_by_text("Draft an expression with AI",exact=True).click()
        expect(loc("#main").get_by_label("AI provider",exact=True)).to_have_value("anthropic")
        loc("#lab-prompt").fill("Draft population");loc("#lab-ai").click();expect(loc("#lab-name")).to_have_value("Fixture residents")
        page.goto(url+"/?lang=en#research")
        expect(loc(".pr-compose").get_by_label("AI provider",exact=True)).to_have_value("anthropic")
        expect(loc(".pr-history")).to_contain_text("fixture-two")
        assert seen==["fixture-two","fixture-two","fixture-claude","fixture-claude","fixture-claude"],seen
        ctx.close();print("Private browser provider switching, structured formula and durable receipts passed (simulated vendors).")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url",default="http://127.0.0.1:8878")
    parser.add_argument("--browser",choices=("chromium","firefox","webkit","chrome"),default="chromium")
    parser.add_argument("--private-fixture",action="store_true")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=getattr(pw,"chromium" if args.browser=="chrome" else args.browser).launch(
            **({"channel":"chrome"} if args.browser=="chrome" else {}))
        for width in (1280,390):compare(browser,args.url.rstrip("/"),width)
        if args.private_fixture:switch_providers(browser)
        browser.close()
