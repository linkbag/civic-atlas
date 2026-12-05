"""Opt-in browser audit using live DeepSeek, official Census data and an isolated temporary database."""
import argparse
import csv
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from project_copilot_smoke import workstation


def exercise(browser):
    with workstation(True) as (url,bench), TemporaryDirectory() as directory:
        page=browser.new_page(accept_downloads=True)
        errors=[];page.on("pageerror",lambda exc:errors.append(str(exc)))
        el=page.locator
        page.goto(url+"/?lang=en#lab")
        expect(el("#lab-save")).to_be_enabled()
        entry=el("#lab-prompt").locator("xpath=ancestor::details")
        entry.locator("summary").click()
        entry.locator("[data-model-vendor]").select_option("deepseek")
        el("#lab-prompt").fill("Name the indicator Audit residents; use exactly the single shared population variable.")
        el("#lab-ai").click()
        expect(el("#lab-expr")).to_have_value("population",timeout=120000)
        expect(el("#lab-highlights")).to_contain_text("California")
        expect(el(".fb-parts [data-kind=measure]")).to_contain_text("Resident population")
        page.goto(url+"/?lang=en#research")
        form=el(".pr-compose form");form.locator("[data-model-vendor]").select_option("deepseek")
        def send(question,mode):
            el("#pr-mode").select_option(mode)
            el("#private-question").fill(question)
            form.get_by_role("button",name="Send").click()
            card=el(".pr-history .pr-turn").filter(has=page.get_by_role("heading",name=question,exact=True)).last
            expect(card.locator(".pr-meta").first).to_contain_text("Completed",timeout=180000)
            record=bench.store.turn(card.get_attribute("data-turn"))
            assert record["status"]=="completed",record["error"]
            print(mode,[(s["name"],s["status"]) for s in record["steps"]],flush=True)
            return record
        record=send("Look up Census ACS table B08201, estimate B08201_002E for households with no vehicle available. Import just the 2024 ACS 1-year estimate and margin for Seattle city, Washington into this private atlas. Save the verified data.", "update")
        assert any(s["name"]=="save_observations" and s["status"]=="ok" for s in record["steps"])
        mids=list(bench.store.catalog()["metrics"])
        assert len(mids)==1
        mid=mids[0]
        page.get_by_role("link",name="Imported indicators",exact=True).click()
        expect(el(".pr-export")).to_be_visible()
        with page.expect_download() as event:
            el(".pr-export").click()
        output=Path(directory)/"private.csv";event.value.save_as(output)
        with output.open(encoding="utf-8-sig",newline="") as handle:
            rows=list(csv.DictReader(handle))
        assert len(rows)==1 and "2024" in rows[0].values()
        assert any("census.gov" in str(x) for x in rows[0].values())
        page.get_by_role("link",name="Conversation",exact=True).click()
        record=send("Review the 2024 estimate and margin of error in the saved Seattle series "+mid+". Write and SAVE a short sourced private brief about that observation titled Seattle vehicle availability. Cite the official observation.", "update")
        assert any(s["name"]=="save_brief" and s["status"]=="ok" for s in record["steps"])
        bid=bench.store.briefs()[0]["id"]
        one=bench.store.briefs(bid,1)
        record=send(f"Revise the existing private brief ID {bid}, currently version 1. Keep its title and add a short explanation of the margin of error. Read the existing brief, review the 2024 Seattle evidence again, then save version 2 of that same ID.", "update")
        assert any(s["name"]=="save_brief" and s["status"]=="ok" for s in record["steps"])
        two=bench.store.briefs(bid)
        assert two["latestVersion"]==2 and two["body"]!=one["body"] and two["evidence"]
        page.get_by_role("link",name="Saved briefs",exact=True).click()
        el(".pr-list a").first.click()
        expect(el(".pr-versions")).to_be_visible()
        el('.pr-versions a[href$="/1"]').click()
        expect(el(".pr-turn .pr-meta").first).to_contain_text("v1")
        page.reload();expect(el(".pr-turn h2")).to_have_text(one["title"])
        page.goto(url+"/?lang=en#world");el("#copilot").click()
        el("#atlas-assistant [data-model-vendor]").select_option("deepseek")
        el("#ac-access").select_option("research")
        q="Read the California and Seattle populations for each year 2018 through 2025 and compare their growth."
        el("#ac-question").fill(q);el("#ac-send").click()
        el("#ac-stop").click()
        cancelled=el("#ac-history .pr-turn").filter(has=page.get_by_role("heading",name=q,exact=True))
        expect(cancelled.locator(".pr-meta").first).to_contain_text("Stopped",timeout=30000)
        assert bench.store.turn(cancelled.get_attribute("data-turn"))["status"]=="cancelled"
        expect(el("#ac-new")).to_be_enabled()
        assert not errors,errors
        page.close()
        print("Verified live formula draft, exact Census import, CSV source, two durable versions of one research brief, the revision link after reload and cancellation of a live read-only turn.")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live",required=True,action="store_true",help="Use the locally configured private provider")
    parser.parse_args()
    with sync_playwright() as p:
        browser=p.chromium.launch()
        try: exercise(browser)
        finally: browser.close()
