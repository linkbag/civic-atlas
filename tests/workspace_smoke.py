"""Chrome acceptance checks for the global panel and Studio; use --mimo with an isolated private database."""
import argparse
import re
import uuid
from urllib.parse import urlencode, urlsplit
from playwright.sync_api import expect, sync_playwright


def test_manual(browser, url, mobile=False):
    context=browser.new_context(viewport={"width":390 if mobile else 1280,"height":780 if mobile else 720})
    page=context.new_page()
    errors, models=[], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("request", lambda req: models.append(req.url) if "/private/turns" in req.url or "/copilot/select" in req.url else None)
    page.goto(url+"/?lang=en#lab")
    get=page.locator
    expect(get("#lab-save")).to_be_enabled()
    chart=get(".world-chart").first.bounding_box()
    assert chart and chart["y"]+40 < (780 if mobile else 720), chart
    width=page.evaluate("document.documentElement.scrollWidth")
    assert width<= (390 if mobile else 1280), width
    assert get("#lab-geo option").count()<=12
    get("#lab-ask").click()
    expect(get("#ac-scope")).to_contain_text("Guangdong")
    if mobile:
        expect(get("#atlas-assistant")).to_have_attribute("aria-modal","true")
        assert get("#shell").evaluate("el=>el.inert")
    get("#ac-mode").select_option("manual")
    get("#ac-question").fill("Calculate the current formula.")
    get("#ac-question").press("Control+Enter")
    expect(get(".ac-answer").last).to_contain_text("2.847")
    expect(get(".ac-answer").last).to_contain_text("3.69")
    expect(get(".ac-answer").last.get_by_role("link",name="Open calculation in Studio")).to_be_visible()
    get("#ac-question").fill("Draft remains here")
    get("#ac-question").press("Escape")
    expect(get("#lab-ask")).to_be_focused()
    get("#world-mode").select_option("china")
    expect(get("main h1")).to_have_text("China observatory")
    get("#copilot").click()
    expect(get("#ac-question")).to_have_value("Draft remains here")
    expect(get("#ac-scope")).to_have_text("China")
    get("#ac-question").fill("Compare population growth in California and Guangdong in 2022")
    get("#ac-send").click()
    expect(get(".ac-answer").last).to_contain_text("2022")
    expect(get(".ac-answer").last.get_by_role("link",name="Open calculation in Studio")).to_have_attribute("href",re.compile("from=2022.*to=2022"))
    get("#ac-close").click()
    page.get_by_role("link",name=re.compile("Guangdong ·")).click()
    get("#copilot").click()
    expect(get("#ac-scope")).to_contain_text("Guangdong")
    get("#ac-question").fill("birth rate in 2024")
    get("#ac-send").click()
    expect(get(".ac-answer").last).to_contain_text("8.89")
    get("#ac-question").fill("指标：zzzzmissingfixture")
    get("#ac-send").click()
    expect(get(".ac-answer").last).to_contain_text("No matching measures")
    get("#ac-close").click()
    get("#atlasLanguage").select_option("zh-CN")
    get("#copilot").click()
    expect(get("#ac-title")).to_have_text("图集助手")
    expect(get("#ac-scope")).to_contain_text("广东")
    get("#ac-close").click()
    get("#world-mode").select_option("lab")
    expect(get("#lab-highlights")).to_contain_text("广东")
    get("#atlasLanguage").select_option("en")
    if mobile:
        if not get("#lab-controls").evaluate("n=>n.open"):get("#lab-controls > summary").click()
    get('#lab-builder [data-do="text"]').click()
    get("#lab-expr").fill("population /")
    expect(get("#lab-stale")).to_contain_text("Previous result")
    expect(get("#lab-expr")).to_have_attribute("aria-invalid","true")
    expect(get("#lab-save")).to_be_disabled()
    expect(get("#lab-csv")).to_be_disabled()
    get("#lab-expr").fill("population")
    get("#lab-expr").press("Control+Enter")
    expect(get("#lab-stale")).to_be_hidden()
    expect(get("#lab-save")).to_be_enabled()
    get("#lab-geo-find").fill("Seattle")
    get("#lab-geo-find").press("Enter")
    expect(get("#lab-chips")).to_contain_text("Seattle")
    get("#lab-chips button").last.click()
    for _ in range(6):
        get("#lab-add").click()
    expect(get("#lab-chips button")).to_have_count(8)
    expect(get("#lab-add")).to_be_disabled()
    for _ in range(6):
        get("#lab-chips button").last.click()
    expect(get("#lab-chips button")).to_have_count(2)
    get('#lab-builder [data-do="build"]').click()
    get('#lab-builder [data-kind="measure"]').first.click()
    get("#lab-availability").select_option("all")
    get("#lab-var-find").fill("population")
    expect(get("#lab-options")).to_contain_text("2/2")
    get("#lab-var-find").fill("zxnosuchinput")
    expect(get("#lab-options [role=option]")).to_have_count(0)
    get("#lab-var-find").press("Escape")
    get("#lab-period > summary").click()
    get("#lab-from").fill("2024")
    get("#lab-to").fill("2020")
    get("#lab-run").click()
    expect(get("#lab-stale")).to_be_visible()
    expect(get("#lab-save")).to_be_disabled()
    get("#lab-to").fill("2024");get("#lab-run").click()
    expect(get("#lab-save")).to_be_enabled()
    get('[data-preview="table"]').click()
    expect(get("#lab-table")).to_be_visible()
    expect(get("#lab-trend")).to_be_hidden()
    get('[data-preview="chart"]').click()
    expect(get("#lab-trend")).to_be_visible()
    get("#lab-highlights button").first.click()
    expect(get("#lab-evidence")).to_contain_text("2024")
    expect(get("#lab-evidence a").first).to_have_attribute("href",re.compile("^https://"))
    get("#lab-import").click()
    assert get("#lab-custom details").evaluate("el=>el.open")
    get("#lab-library").click()
    assert get("#lab-shelf").evaluate("el=>el.open")
    assert not errors, errors
    assert not models,models
    print(("mobile" if mobile else "desktop"),"chart top",round(chart["y"]),"CSS px; navigation, bilingual evidence, imports, keyboard, invalid calculations and provenance passed.")
    context.close()


def test_device_stop(browser,url):
    """Interrupt a delayed model call and keep the deterministic calculation."""
    with browser.new_context() as context:
        page=context.new_page()
        pending=[]
        page.route("**/api/runtime",lambda route:route.fulfill(json={"aiEnabled":True}))
        page.route("**/api/copilot/status",lambda route:route.fulfill(json={"available":True,"provider":"ollama","model":"fixture"}))
        page.route("**/api/copilot/select",lambda route:pending.append(route))
        page.goto(url+"/?lang=en#lab")
        ui=page.locator
        ui("#lab-ask").click()
        ui("#ac-mode").select_option("device")
        ui("#ac-question").fill("Calculate the current formula for the selected regions.")
        with page.expect_request("**/api/copilot/select"):
            ui("#ac-send").click()
        ui("#ac-stop").click()
        history=ui("#ac-history")
        expect(history).to_contain_text("Model stopped. Showing the published evidence.")
        expect(history).to_contain_text("Guangdong")
        expect(history.locator("a[href^='https://']").first).to_be_visible()
        expect(ui("#ac-stop")).to_be_hidden()
        expect(ui("#ac-new")).to_be_enabled()
        ui("#ac-mode").select_option("manual")
        ui("#ac-question").fill("Population in California in 2022")
        ui("#ac-send").click()
        expect(history).to_contain_text("39,029,342")
        assert len(pending)==1
    print("Stopped a delayed device request, retained its source evidence and sent a new question.")


def test_delivery(browser,url):
    """Verify retry identity and explicit browser-import consent with a lost connection."""
    context=browser.new_context()
    page=context.new_page()
    requests=[]
    def unavailable(route):
        requests.append(route.request.post_data_json)
        route.fulfill(status=503,content_type="application/json",body='{"error":"Workstation temporarily unavailable"}')
    page.route("**/api/private/turns",unavailable)
    page.goto(url+"/?lang=en#lab?"+urlencode({"r":"US:state:06","e":"population","from":"2022","to":"2022"}))
    ui=page.locator
    expect(ui("#lab-save")).to_be_enabled()
    ui("#lab-import").click()
    form=ui("#lab-custom form")
    for key,value in {"id":"user_acceptance","name":"Example input","unit":"people","basis":"none","source":"QA source","definition":"Example residents",
                      "csv":"region,year,value\nUS:state:06,2022,37\nCN:广东,2022,259"}.items():
        form.locator('[name="'+key+'"]').fill(value)
    form.get_by_role("button",name="Import observations").click()
    expect(ui("#lab-custom [role=status]")).to_contain_text("Saved")
    ui('#lab-builder [data-do="text"]').click()
    ui("#lab-expr").fill("user_acceptance")
    ui("#lab-run").click()
    expect(ui("#lab-highlights")).to_contain_text("37")
    ui("#lab-ask").click()
    expect(ui("#ac-imports")).not_to_be_checked()
    ui("#ac-question").fill("Calculate the current formula")
    for _ in range(2):
        ui("#ac-send").click()
        expect(ui("#ac-status")).to_have_text("Workstation temporarily unavailable")
    assert requests[0]["id"]==requests[1]["id"] and requests[0]["imports"]==[]
    expect(ui("#ac-question")).to_have_value("Calculate the current formula")
    ui("#ac-imports").check();ui("#ac-send").click()
    expect(ui("#ac-status")).to_have_text("Workstation temporarily unavailable")
    assert requests[-1]["id"]!=requests[0]["id"] and len(requests[-1]["imports"])==1
    assert "US:state:06" in requests[-1]["imports"][0] and "CN:广东" not in requests[-1]["imports"][0]
    context.close()
    print("Private delivery retries reused the request ID and preserved the draft. Imported inputs required consent and contained only the selected geography.")


def test_live(browser,url):
    context=browser.new_context(viewport={"width":1440,"height":900})
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    ui=page.locator
    name="Regional vital rates "+uuid.uuid4().hex[:7]
    page.goto(url+"/?lang=en#lab?"+urlencode([("r","US:state:06"),("r","CN:广东"),("e","birth_rate - death_rate"),("from","2024"),("to","2024")]))
    expect(ui("#lab-save")).to_be_enabled()
    ui("#lab-ask").click()
    expect(ui("#ac-mode")).to_have_value("private")
    ui("#ac-access").select_option("update")
    ui("#ac-question").fill("Inspect this Studio selection, calculate the displayed expression for the selected year, and save it in my private indicator library as "+name+". Report both regional results and units with evidence.")
    ui("#ac-send").click()
    expect(ui("#ac-mode")).to_be_disabled()
    page.get_by_role("link",name="China observatory",exact=True).click()
    expect(ui("#ac-scope")).to_have_text("China")
    future=ui("#ac-history .pr-turn").last
    expect(future.locator(".pr-meta").first).to_contain_text("Completed",timeout=220000)
    expect(future).to_contain_text("2.847")
    expect(future).to_contain_text("3.69")
    expect(future).to_contain_text("Save private indicator")
    receipt=page.request.get(url+"/api/private/formulas").json()
    saved=next(row for row in receipt if row["name"]==name)
    assert saved["version"]==1 and saved["expression"]=="birth_rate - death_rate"
    assert set(saved["regions"])=={"US:state:06","CN:广东"} and saved["from"]==saved["to"]=="2024"
    ui("#ac-close").click()
    page.get_by_role("link",name=re.compile("Guangdong ·")).click()
    ui("#copilot").click()
    expect(ui("#ac-scope")).to_contain_text("Guangdong")
    ui("#ac-access").select_option("research")
    ui("#ac-question").fill("For this China province, read the 2024 birth rate and death rate from the source series, cite the evidence and answer in Chinese.")
    ui("#ac-send").click()
    expect(ui("#ac-history .pr-turn")).to_have_count(2)
    last=ui("#ac-history .pr-turn").last
    expect(last.locator(".pr-meta").first).to_contain_text("Completed",timeout=220000)
    expect(last).to_contain_text("8.89")
    expect(last).to_contain_text("5.2")
    ui("#ac-close").click()
    ui("#world-mode").select_option("lab")
    ui("#lab-library").click()
    ui("#lab-private-saved").get_by_role("link",name=re.compile(name)).click()
    expect(ui("#lab-name")).to_have_value(name)
    expect(ui("#lab-highlights")).to_contain_text("2.847")
    page.reload()
    ui("#copilot").click()
    expect(ui("#ac-history .pr-turn")).to_have_count(2)
    assert not errors,errors
    print("Live private MiMo cross-workspace save and China follow-up passed, verified SQLite-backed recipe",name)
    context.close()


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url",default="http://127.0.0.1:8878")
    p.add_argument("--mimo",action="store_true")
    p.add_argument("--chromium",action="store_true",help="Use Playwright Chromium instead of installed Chrome")
    args=p.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=None if args.chromium else "chrome",headless=True)
        if args.mimo:
            test_delivery(browser,args.url.rstrip("/"))
            test_live(browser,args.url.rstrip("/"))
        else:
            for mobile in (False,True):test_manual(browser,args.url.rstrip("/"),mobile)
            if urlsplit(args.url).hostname in ("127.0.0.1","localhost","::1"):
                test_device_stop(browser,args.url.rstrip("/"))
        browser.close()
