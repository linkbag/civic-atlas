"""Exercise research briefs in Chromium against a running release or an isolated candidate."""
import argparse
from contextlib import contextmanager, nullcontext
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright


@contextmanager
def serve_candidate(path):
    root = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(root))
    from pipeline import release
    with TemporaryDirectory() as temp:
        web = Path(temp)
        for src in (root / "dist").iterdir():
            if src.is_file():
                shutil.copy(src, web)
        with patch.object(release, "DATA", web / "data"):
            (web / "data").mkdir()
            release.build(path)
        class Handler(SimpleHTTPRequestHandler):
            def log_message(self, *args):
                pass
        with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(web))) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                yield f"http://127.0.0.1:{server.server_port}"
            finally:
                server.shutdown()
                thread.join()


def check(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.goto(url + "/#briefs")
        content = page.locator(".brief-stack")
        expect(content).to_contain_text("California fiscal capacity")
        page.get_by_label("Fiscal year", exact=True).select_option("2022")
        expect(content).to_contain_text("The debt definition changed in FY 2022")
        page.get_by_role("button", name="Output & trade").click()
        expect(content).to_contain_text("implicit price deflator")
        page.get_by_role("button", name="NYC home sales").click()
        expect(content).to_contain_text("$200,000")
        page.get_by_role("button", name="Housing permits").click()
        page.get_by_label("Calendar year").select_option("2025")
        expect(content).to_contain_text("11,211")
        expect(content).to_contain_text("6,599")
        expect(content).to_contain_text("18.9 percentage points higher")
        expect(content.get_by_role("link", name="State annual file").first).to_have_attribute("href", "https://www2.census.gov/econ/bps/State/st2025a.txt")
        page.get_by_label("Census place").select_option("place:0820000")
        expect(content).to_contain_text("no verified permit-office series")
        expect(content).to_contain_text("Colorado statewide")
        expect(content.locator(".brief-tile strong").first).to_have_text("—")
        page.get_by_label("Census place").select_option("place:3651000")
        expect(content).to_contain_text("19,763")
        expect(content).to_contain_text("five distinct borough")
        page.get_by_role("button", name="City finances").click()
        page.get_by_label("Fiscal year").select_option("2025")
        expect(content).to_contain_text("$495,846,123")
        expect(content).to_contain_text("$4.33")
        expect(content).to_contain_text("FY 2022 and FY 2025")
        page.get_by_label("City government").select_option("place:3611000")
        expect(content).to_contain_text("$295,226,670")
        expect(content).to_contain_text("Debt to local revenue")
        expect(content.get_by_role("link", name="Revenue source")).to_have_attribute("href", "https://wwe1.osc.state.ny.us/localgov/findata/cities/levelone25.xlsx")
        if page.get_by_label("City government").locator('option[value="place:2507000"]').count():
            page.get_by_label("City government").select_option("place:2507000")
            expect(content).to_contain_text("$4,672,536,461")
            page.get_by_label("Fiscal year").select_option("2026")
            expect(content).to_contain_text("latest published revenue for this city is FY 2025")
            expect(content.locator(".brief-tile strong").first).to_have_text("—")
        page.get_by_label("City government").select_option("place:3651000")
        expect(content).to_contain_text("New York City Independent Budget Office")
        expect(content).to_contain_text("city tax collections")
        page.set_viewport_size({"width":390, "height":844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        browser.close()
        assert not errors, errors
        print("Research briefs passed existing topics, exact city/state permits, source links, missing city coverage, municipal account scopes, fiscal breaks, and mobile width.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidate", type=Path)
    parser.add_argument("--url", default="http://127.0.0.1:8878")
    args = parser.parse_args()
    with serve_candidate(args.candidate) if args.candidate else nullcontext(args.url) as base:
        check(base)
