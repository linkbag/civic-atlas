"""Exercise name-first formula editing on desktop and phone in a real browser."""
import argparse
import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright


def exercise(browser, url, mobile, folder):
    language = "zh-CN" if mobile else "en"
    width = 360 if mobile else 1280
    context = browser.new_context(viewport={"width": width, "height": 780}, accept_downloads=True)
    page = context.new_page()
    errors, model_requests = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("request", lambda r: model_requests.append(r.url) if "/api/private/" in r.url and r.method == "POST" else None)
    query = urlencode([("r", "US:state:06"), ("r", "CN:广东"), ("e", "birth_rate - death_rate"), ("from", "2024"), ("to", "2024")])
    page.goto(url.rstrip("/") + "/?lang=" + language + "#lab?" + query)
    get = page.locator
    editor = get("#lab-builder")
    action = lambda name: editor.locator('[data-do="' + name + '"]')
    expression = get("#lab-expr")
    search = get("#lab-var-find")
    options = get("#lab-options [role=option]")

    def op(key):
        editor.locator('[data-do=append][data-key="' + key + '"]').click()

    def choose(term, expected, keyboard=False):
        search.fill(term)
        expect(options.first).to_contain_text(expected)
        if keyboard:
            search.press("Enter")
        else:
            options.first.click()

    def new():
        get("#lab-new").click()
        expect(expression).to_have_value("")
        expect(search).to_be_focused()
        expect(get("#lab-run")).to_be_disabled()

    def run():
        get("#lab-run").click()
        expect(get("#lab-result")).to_have_attribute("aria-busy","false")

    expect(get("#lab-save")).to_be_enabled(timeout=30000)
    expect(expression).to_have_value("birth_rate - death_rate")
    expect(expression).to_be_hidden()
    new()
    expect(get("#lab-csv")).to_be_disabled()
    assert get("#lab-controls").evaluate("details=>details.open")
    choose("gross domestic product", "现价地区生产总值" if mobile else "GDP at current prices", keyboard=True)
    op("/")
    search.fill("城区面积" if mobile else "urban area")
    urban = "建成区面积" if mobile else "Built-up urban area"
    expect(options.first).to_contain_text(urban)
    expect(options.first).to_contain_text("km²")
    expect(options.first).to_contain_text("无年度数值" if mobile else "No annual values")
    get("#lab-availability").select_option("all")
    expect(options).to_have_count(0)
    action("all-data").click()
    expect(options.first).to_contain_text(urban)
    options.first.click()
    expect(expression).to_have_value("gdp / urban_area_km2")
    run()
    expect(get("#lab-status")).to_contain_text("没有数值" if mobile else "No numeric results")
    expect(get("#lab-save")).to_be_disabled()
    editor.locator('[data-kind=measure]').last.click()
    choose("population", "常住人口" if mobile else "Resident population")
    expect(expression).to_have_value("gdp / population")
    run()
    expect(get("#lab-save")).to_be_enabled()
    expect(get("#lab-highlights")).to_contain_text("USD")
    expect(get("#lab-highlights")).to_contain_text("CNY")
    output = Path(folder) / (language + ".csv")
    with page.expect_download() as event:
        get("#lab-csv").click()
    event.value.save_as(output)
    with output.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 2 and {r["region_id"] for r in rows} == {"US:state:06", "CN:广东"}
    for r in rows:
        inputs = {item["variable"]: item for item in json.loads(r["evidence_json"])}
        assert r["expression"] == "gdp / population" and r["year"] == "2024"
        assert all(v["sourceUrl"].startswith("https://") for v in inputs.values())
        assert float(r["value"]) == inputs["gdp"]["inputValue"] / inputs["population"]["inputValue"]
    editor.locator("[data-kind=operator]").click()
    editor.locator('[data-do=operator][data-key="*"]').click()
    expect(expression).to_have_value("gdp * population")
    action("undo").click()
    expect(expression).to_have_value("gdp / population")
    action("redo").click()
    expect(expression).to_have_value("gdp * population")

    # Open groups are guided through to the closing parenthesis.
    new()
    choose("residents", "常住人口" if mobile else "Resident population")
    op("*")
    action("open-group").click()
    action("number-instead").click()
    editor.locator('[data-do=numeric][data-key="1"]').click()
    expect(get("#lab-run")).to_be_disabled()
    op("+")
    action("number-instead").click()
    editor.locator('[data-do=numeric][data-key="3"]').click()
    action("close-group").click()
    expect(expression).to_have_value("population * (1 + 3)")
    run()
    expect(get("#lab-save")).to_be_enabled()
    op("-")
    expect(get("#lab-run")).to_be_disabled()
    action("text").click()
    expect(expression).to_be_focused()
    expect(get("#lab-run")).to_be_enabled()
    action("build").click()
    expect(get("#lab-run")).to_be_disabled()
    action("undo").click()
    expect(expression).to_have_value("population * (1 + 3)")
    # Changes of language retain raw text, selected regions and visual chips.
    get("#atlasLanguage").select_option("en" if mobile else "zh-CN")
    expect(expression).to_have_value("population * (1 + 3)")
    expect(editor.locator('[data-kind=measure]')).to_contain_text("Resident population" if mobile else "常住人口")
    get("#atlasLanguage").select_option(language)
    expect(editor.locator('[data-kind=measure]')).to_contain_text("常住人口" if mobile else "Resident population")

    new()
    original_count = options.count()
    assert original_count > 1
    action("more-results").click()
    assert options.count() > original_count
    expect(search).to_be_focused()
    search.press("Home")
    first = options.first.locator("strong").inner_text()
    search.press("ArrowDown")
    search.press("ArrowUp")
    search.press("Enter")
    expect(editor.locator("[data-kind=measure]")).to_contain_text(first)
    # No identifier entry for nested expressions or moving window controls.
    new()
    action("more").click()
    editor.locator('[data-key=rolling_corr]').click()
    choose("birth rate", "出生率" if mobile else "Crude birth rate")
    choose("death rate", "死亡率" if mobile else "Crude death rate")
    expect(expression).to_have_value("rolling_corr(birth_rate, death_rate, 5)")
    editor.locator("[data-kind=number]").click()
    editor.locator('[data-do=numeric][data-key="3"]').click()
    expect(expression).to_have_value("rolling_corr(birth_rate, death_rate, 3)")
    action("more").click()
    editor.locator('[data-key=moving_avg]').click()
    expect(expression).to_have_value("moving_avg(rolling_corr(birth_rate, death_rate, 3), 3)")
    action("text").click()
    expect(expression).to_be_visible()
    action("build").click()
    expect(editor.locator("[data-kind=function]")).to_have_count(2)
    editor.locator("[data-kind=measure]").first.click()
    search.fill("nothingmatches9287")
    expect(options).to_have_count(0)
    get("#atlasLanguage").select_option("en" if mobile else "zh-CN")
    expect(search).to_have_value("nothingmatches9287")
    expect(options).to_have_count(0)
    get("#atlasLanguage").select_option(language)
    search.press("Escape")
    expect(search).to_have_count(0)
    expect(editor.locator("[data-kind=measure]").first).to_be_focused()
    assert page.evaluate("document.documentElement.scrollWidth") <= width
    assert not errors, errors
    assert not model_requests, model_requests
    context.close()
    print(language, width, "px: starting, searching, coverage, GDP evidence, operators, nested functions, keyboard, history and language switch passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8878")
    parser.add_argument("--browser", choices=("chromium", "firefox", "webkit"), default="chromium")
    args = parser.parse_args()
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        browser = getattr(pw,args.browser).launch()
        try:
            for size in (False, True):
                exercise(browser, args.url, size, temp)
        finally:
            browser.close()
