"""Verify an actual Formula Studio download and saved-indicator actions in Chrome."""
import argparse
import csv
import json
from math import isclose
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright


def check(url,chromium=False):
    name = '=DÉCALER("Québec, région")'
    second = "Indicateur <em>privé</em>"
    expression = "gdp / population"
    query = urlencode({"r": "US:state:06", "e": expression, "from": 2022, "to": 2022})
    with sync_playwright() as pw, TemporaryDirectory() as temp:
        browser = pw.chromium.launch(channel=None if chromium else "chrome", headless=True)
        context = browser.new_context(accept_downloads=True)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url.rstrip("/") + "/?lang=en#lab?" + query)
        expect(page.locator("#lab-save")).to_be_enabled()
        page.locator("#lab-name").fill(name)
        page.locator("#lab-save").click()
        expect(page.locator("#lab-result h2")).to_have_text(name)
        with page.expect_download(timeout=15000) as event:
            page.locator("#lab-csv").click()
        download = event.value
        assert download.suggested_filename == "civic-atlas-derived.csv"
        assert download.failure() is None
        output = Path(temp) / download.suggested_filename
        download.save_as(output)
        with output.open(encoding="utf-8-sig", newline="") as handle:
            rows = list(csv.DictReader(handle))
        assert len(rows) == 1
        row = rows[0]
        assert row["region_id"] == "US:state:06" and row["year"] == "2022"
        assert row["indicator"] == "'" + name and row["expression"] == expression
        assert row["source_scope"] == "published" and row["releases"]
        evidence = {p["variable"]: p for p in json.loads(row["evidence_json"])}
        assert all(p["year"] == 2022 and p["release"] == row["releases"] for p in evidence.values())
        assert all(p["sourceUrl"].startswith("https://") for p in evidence.values())
        assert float(row["value"]) == evidence["gdp"]["inputValue"] / evidence["population"]["inputValue"]
        page.locator("#lab-name").fill(second)
        page.locator("#lab-save").click()
        disclosure = page.locator("details").filter(has=page.locator("#lab-saved"))
        disclosure.locator("summary").click()
        saved = page.locator("#lab-saved")
        expect(saved.locator("[data-recipe]")).to_have_count(2)
        expect(saved.locator("em")).to_have_count(0)
        remove = saved.get_by_role("button", name="Remove saved indicator " + name, exact=True)
        page.once("dialog", lambda dialog: dialog.dismiss())
        remove.click()
        expect(saved.locator("[data-recipe]")).to_have_count(2)
        page.once("dialog", lambda dialog: dialog.accept())
        remove.click()
        expect(saved.locator("[data-recipe]")).to_have_count(1)
        expect(saved.locator("[data-recipe]")).to_contain_text(second)
        page.reload()
        expect(page.locator("#lab-save")).to_be_enabled()
        disclosure.locator("summary").click()
        expect(saved.locator("[data-recipe]")).to_have_count(1)
        saved.locator("[data-recipe]").click()
        expect(page.locator("#lab-result h2")).to_have_text(second)
        custom = page.locator("#lab-custom")
        custom.locator("summary").click()
        for variable, unit, value in [("user_rail", "miles", 10), ("user_footprint", "ft²", 5280**2)]:
            for key, text in {"id":variable,"name":variable,"unit":unit,"basis":"none",
                              "definition":"Matched 2022 transit footprint","source":"Browser QA fixture",
                              "csv":f"region,year,value\nUS:state:06,2022,{value}"}.items():
                custom.locator(f'[name="{key}"]').fill(text)
            custom.get_by_role("button", name="Import observations").click()
            expect(custom.locator('[role="status"]')).to_contain_text("Saved " + variable)
        page.locator('#lab-builder [data-do="text"]').click()
        page.locator("#lab-expr").fill("to_km(user_rail) / to_km2(user_footprint)")
        page.locator("#lab-run").click()
        expect(page.locator("#lab-save")).to_be_enabled()
        with page.expect_download() as event:
            page.locator("#lab-csv").click()
        event.value.save_as(output)
        with output.open(encoding="utf-8-sig", newline="") as handle:
            density = next(csv.DictReader(handle))
        assert density["unit"] == "1 / km"
        assert isclose(float(density["value"]), 10 / 1.609344)
        assert density["source_scope"] == "user_import" and not density["releases"]
        inputs = json.loads(density["evidence_json"])
        assert [(p["inputUnit"],p["inputValue"]) for p in inputs] == [("miles",10),("ft²",5280**2)]
        assert not errors, errors
        context.close()
        browser.close()
    print("Chrome verified the derived CSV, exact sourced calculation, Unicode and formula escaping, "
          "scoped removal, persistence and a US-unit rail footprint converted from two CSV imports.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8878")
    parser.add_argument("--chromium",action="store_true",help="Run with Playwright Chromium")
    args=parser.parse_args()
    check(args.url,args.chromium)
