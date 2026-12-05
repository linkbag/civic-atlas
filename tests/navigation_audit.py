"""Desktop and phone journeys through discovery, evidence, downloads, and recoverable failures."""
import argparse
import csv
import re
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright


def csv_rows(page, button, directory):
    with page.expect_download() as event:
        button.click()
    download=event.value
    assert download.failure() is None and download.suggested_filename.endswith(".csv")
    path=Path(directory)/download.suggested_filename
    download.save_as(path)
    with path.open(encoding="utf-8-sig",newline="") as handle:
        return list(csv.DictReader(handle))


def desktop(browser,url,directory):
    ctx=browser.new_context(viewport={"width":1440,"height":900},accept_downloads=True)
    page=ctx.new_page()
    errors=[];page.on("pageerror",lambda exc: errors.append(str(exc)))
    el=page.locator
    nav=lambda key: el('#sidebar [data-nav="'+key+'"]:visible').click()
    def lang(code):
        el("#atlasLanguage").select_option(code)
    def heading(name):
        expect(el("#main h1")).to_contain_text(name)

    page.goto(url+"/?lang=en#world")
    heading("Regional observatory")
    page.keyboard.press("Control+k")
    el("#globalq").fill("Guangdong")
    expect(el("#searchResults a").first).to_contain_text("Guangdong")
    el("#globalq").press("Enter")
    heading("Guangdong")
    el("#cn-query").fill("population")
    expect(el("#cn-indicator")).to_be_enabled()
    choice=el("#cn-indicator").input_value()
    lang("zh-CN")
    expect(el("#cn-query")).to_have_value("population")
    expect(el("#cn-indicator")).to_have_value(choice)
    cn_rows=csv_rows(page,el("#cn-csv"),directory)
    assert cn_rows and all(x["series_id"]==choice and x["source_url"].startswith("https://") for x in cn_rows)
    lang("en")
    el("#cn-query").fill("nothingmatches9981")
    expect(el("#cn-indicator")).to_be_disabled()
    expect(el("#cn-series")).to_contain_text("No matching series")
    el("#search").click()
    expect(el("#cn-find")).to_be_focused()
    el("#cn-level").select_option("city");el("#cn-find").fill("上海")
    expect(el(".world-region")).to_have_count(1)
    lang("zh-CN")
    expect(el("#cn-find")).to_have_value("上海")
    expect(el("#cn-level")).to_have_value("city")
    expect(el(".world-region")).to_have_count(1)
    lang("en");nav("china-sources")
    expect(el(".cn-source-list p")).to_have_count(30)
    el("#cn-more").click()
    expect(el(".cn-source-list p")).to_have_count(70)
    lang("zh-CN")
    expect(el(".cn-source-list p")).to_have_count(70)
    el("#main input").fill("上海");lang("en")
    expect(el("#main input")).to_have_value("上海")
    expect(el(".cn-source-list")).to_contain_text("上海")
    el("#main input").fill("nothingmatches9981")
    expect(el(".cn-source-list")).to_contain_text("No sources match")
    nav("overview");heading("National overview")
    national=csv_rows(page,el("#overviewExport"),directory)
    assert len(national)>100
    el("#rankMode").click()
    rank=el('.rankrow[data-state="state:42"]')
    expect(rank).to_be_visible()
    rank.click()
    expect(el("#spotSelect")).to_have_value("state:42")
    el("#mapMode").click()
    expect(el(".map-surface svg")).to_be_visible()
    el("#mapMetric").select_option("population")
    el("#mapYear").select_option("2022")
    el(".profile-link").click()
    heading("Pennsylvania")
    el("#profileMetric").select_option("population")
    expect(el("#profileCompare")).to_have_attribute("href",re.compile("population"))
    el("#geoSelect").select_option("place:5363000")
    heading("Seattle")
    el("#profileRows a").first.click()
    expect(el("#seriesCsv")).to_be_visible()
    assert csv_rows(page,el("#seriesCsv"),directory)
    nav("geographies");el("#dirState").select_option("CA");el("#filter").fill("San Francisco")
    expect(el("#matches .directory-row")).to_have_count(1)
    el("#matches a").click();heading("San Francisco")
    nav("indicators");el("#filter").fill("nothingmatches9981")
    expect(el("#matches a")).to_have_count(0)
    el("#filter").fill("Median gross rent")
    expect(el("#matches a").first).to_be_visible()
    el("#matches a").first.click()
    expect(el("#main h1")).to_contain_text("rent")
    nav("compare");el("#compB").select_option("state:53")
    expect(el("#compB")).to_have_value("state:53")
    el("#compYear").select_option("2022")
    rows=csv_rows(page,el("#compCsv"),directory)
    assert len(rows)>=2 and any("2022" in row.values() for row in rows)
    nav("coverage");el("#coverageState").select_option("WA");el("#coverageQuery").fill("Seattle")
    expect(el("#coverageTable tbody tr")).to_have_count(1)
    scoped=csv_rows(page,el("#coverageCsv"),directory)
    assert len(scoped)==1 and scoped[0]["geography_id"]=="place:5363000"
    el("#coverageStatus").select_option("missing")
    expect(el("#coverageTable")).to_contain_text("No geographies")
    nav("pulse")
    scope=el('[data-pulse="scope"]')
    scope.select_option("city");el('[data-pulse="filter"]').select_option("WA")
    el('[data-pulse="geo"]').select_option("place:5363000")
    expect(el(".pulse-head")).to_contain_text("Seattle")
    ranges=el('[data-pulse="period"] option')
    assert ranges.count()>12
    el('[data-pulse="period"]').select_option(index=4)
    more=el('[data-pulse="more"]');more.click()
    assert el("#main tbody tr").count()>12
    assert len(csv_rows(page,el('[data-pulse="csv"]'),directory))>12
    nav("sources")
    expect(el("#validation")).to_contain_text("Validation results")
    expect(el('#validation a[href$="acquisition.json"]')).to_be_visible()
    # An old completed job refers to a different release already superseded by the installed data.
    calls=[]
    def archived(route):
        calls.append(route.request.method)
        route.fulfill(json={"running":False,"last":{"status":"ok","release":"previous","finished":"2024-01-01T00:00:00Z"}})
    page.route("**/api/acquisition",archived)
    page.reload()
    expect(el("#refreshData")).to_be_enabled()
    expect(el("#loadNew")).to_have_count(0)
    assert calls==["GET"]
    page.unroute("**/api/acquisition")
    # Retry a temporary transport failure on a shard that this browser has not loaded.
    page.route("**/geo/state_02.json",lambda route:route.fulfill(status=503,body="Temporary unavailability"),times=1)
    page.goto(url+"/?lang=en#profile/state%3A02")
    expect(el("#routeRetry")).to_be_visible()
    el("#routeRetry").click();heading("Alaska")
    page.goto(url+"/?lang=en#unknown-view")
    expect(el("#routeRetry")).to_be_visible()
    el("#main").get_by_role("link",name="Return to overview").click()
    heading("National overview")
    assert not errors,errors
    ctx.close()
    print("Passed world search, China directory and evidence, six CSV types, U.S. map, rankings, profiles, directories, comparison, coverage, monitor, source receipts, stale acquisition and route recovery.")


def mobile(browser,url,width):
    ctx=browser.new_context(viewport={"width":width,"height":780},has_touch=True)
    page=ctx.new_page();el=page.locator
    page.goto(url+"/?lang=en#world")
    expect(el("#main h1")).to_contain_text("Regional observatory")
    menu=el("#mobileMenu")
    menu.click();expect(menu).to_have_attribute("aria-expanded","true")
    el('#sidebar nav [aria-current="page"]').click()
    expect(menu).to_have_attribute("aria-expanded","false")
    expect(el("#sidebar")).to_have_attribute("inert","")
    menu.click();el('#sidebar nav [data-nav="china-regions"]').click()
    expect(el("#cn-find")).to_be_visible()
    expect(menu).to_have_attribute("aria-expanded","false")
    el("#cn-find").fill("广州");el(".world-region").first.click()
    expect(el("#cn-csv")).to_be_visible()
    el("#search").click()
    expect(el("#cn-find")).to_be_focused()
    menu.click();page.keyboard.press("Escape")
    expect(menu).to_be_focused()
    for workspace,selector in [("us","#rankMode"),("regions","#rc-chips"),("projects","#pj-new"),("lab","#lab-new")]:
        el("#world-mode").select_option(workspace)
        expect(el(selector)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth")<=width, (workspace,width)
    el("#copilot").click()
    expect(el("#atlas-assistant")).to_have_attribute("aria-modal","true")
    page.keyboard.press("Escape")
    expect(el("#copilot")).to_be_focused()
    ctx.close()
    print(f"Passed {width}px navigation, same-page links, keyboard focus, mobile workspace widths and assistant dismissal.")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url",default="http://127.0.0.1:8878")
    parser.add_argument("--browser",choices=["chromium","firefox","webkit"],default="chromium")
    args=parser.parse_args()
    with sync_playwright() as pw, TemporaryDirectory() as temp:
        browser=getattr(pw,args.browser).launch()
        try:
            desktop(browser,args.url.rstrip("/"),temp)
            for width in (320,360,390):
                mobile(browser,args.url.rstrip("/"),width)
        finally:
            browser.close()
