"""Move a real browser-created project into a keyless workstation and exercise conflicting edits."""
import functools
import http.server
import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from project_copilot_smoke import serve, Workbench, Projects


@contextmanager
def hosts(tmp):
    static=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(serve.DIST)))
    local=serve.AtlasServer(("127.0.0.1",0),functools.partial(serve.AtlasHandler,directory=str(serve.DIST)))
    local.project_bench=Workbench(tmp,serve.DIST/"data",None)
    local.ai_enabled=False;local.bench=None;local.private_id=None;local.provider=None
    threads=[]
    for host in (local,static):
        thread=threading.Thread(target=host.serve_forever,daemon=True);thread.start();threads.append(thread)
    try:yield ["http://127.0.0.1:"+str(s.server_port) for s in (static,local)],local
    finally:
        for host,thread in zip((local,static),threads):
            host.shutdown();host.server_close();thread.join()


def exercise(browser,tmp):
    with hosts(tmp) as ((static,local),host):
        ctx=browser.new_context(viewport={"width":390,"height":844},locale="en-US",accept_downloads=True)
        page=ctx.new_page();errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(static+"/?lang=en#projects");page.locator("#pj-new").fill("Public recipe")
        page.get_by_role("button",name="Create project").click();expect(page.locator("#pj-title")).to_have_value("Public recipe")
        page.locator("#pj-notes").fill("人口研究 · retained across origins");page.locator("#pj-save").click()
        expect(page.locator(".proj-status")).to_contain_text("saved")
        public_doc=page.url
        page.goto(static+"/?lang=en#lab");page.locator("#lab-project").click()
        expect(page.locator("#pb-label")).to_be_visible()
        page.locator("#pb-label").fill("Study population")
        editor=page.locator("#pb-builder")
        editor.get_by_role("button",name="Functions").click()
        editor.get_by_role("button",name="Clear formula").click()
        expect(page.locator("#pb-save")).to_be_disabled()
        editor.get_by_role("combobox",name="Choose measure").fill("residents")
        editor.get_by_role("option",name="Resident population Shared measure",exact=False).click()
        expect(page.locator("#pb-expr")).to_have_value("population")
        page.locator("#pb-from").fill("2022");page.locator("#pb-to").fill("2022");page.locator("#pb-save").click()
        expect(page.locator(".proj-card")).to_contain_text("Study population")
        page.reload();expect(page.locator(".proj-card")).to_contain_text("California")
        page.goto(static+"/?lang=en#regions");page.locator("#rc-project").click()
        expect(page.locator("#pb-label")).to_be_visible();page.locator("#pb-cancel").click()
        assert page.evaluate("document.documentElement.scrollWidth")<=390
        page.locator("#pj-private-guide").click()
        with page.expect_download() as event:
            page.get_by_role("button",name="Download project recipe").click()
        path=Path(tmp)/"study.atlas-project.json";event.value.save_as(path)
        page.goto(local+"/?lang=en#projects")
        page.locator("#pj-import").set_input_files(path);page.get_by_role("button",name="Import as new project").click()
        expect(page.locator(".proj-card")).to_contain_text("Study population")
        pid=page.url.split("#projects/")[-1];target=page.url
        repo=Projects(host.project_bench.store)
        expect(page.locator("#pj-notes")).to_have_value("人口研究 · retained across origins")
        assert repo.get(pid)["cards"][0]["analysis"]["sources"]
        assert page.locator("#pj-update").count()==0
        other=ctx.new_page();other.goto(target);expect(other.locator("#pj-title")).to_be_visible()
        other.locator("#pj-notes").fill("保留中的草稿");page.locator("#pj-question").fill("Changed in the first tab")
        page.locator("#pj-save").click();expect(page.locator(".proj-status")).to_contain_text("saved")
        other.locator("#pj-save").click();expect(other.locator(".proj-status")).to_contain_text("changed")
        other.reload();expect(other.locator("#pj-notes")).to_have_value("保留中的草稿")
        expect(other.locator("#pj-save")).to_be_disabled()
        other.locator("#pj-reload").click();expect(other.locator("#pj-question")).to_have_value("Changed in the first tab")
        assert repo.get(pid)["notes"]=="人口研究 · retained across origins"
        host.project_readonly=True
        other.reload();expect(other.locator("#pj-notes")).to_have_attribute("readonly","")
        assert other.locator("#pj-save").count()==0
        res=other.request.post(local+"/api/projects/"+pid+"/edit",data={})
        assert res.status==403 and repo.get(pid)["version"]==2
        page.goto(public_doc);expect(page.locator("#pj-question")).to_have_value("")
        expect(page.locator(".proj-card")).to_contain_text("Study population")
        ctx.close();assert not errors,errors
        print("Passed mobile static projects, Studio and comparison handoff, portable import, no-AI persistence, concurrent draft recovery and read-only access.")


if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser();parser.add_argument("--browser",choices=("chromium","firefox","webkit"),default="chromium")
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
        browser=getattr(p,args.browser).launch()
        try:exercise(browser,tmp)
        finally:browser.close()
