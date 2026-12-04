"""Run against a live local atlas with the optional Playwright and Ollama QA tools."""
import argparse
from playwright.sync_api import expect, sync_playwright


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:8878")
    args = p.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 860})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(args.url + "/#profile/state%3A06", wait_until="networkidle")
        page.locator("#copilot").click()
        page.locator("#ac-advanced").click()

        def ask(text):
            count = page.locator(".cp-turn").count()
            page.locator("#cp-input").fill(text)
            page.locator(".cp-form button").click()
            expect(page.locator(".cp-turn")).to_have_count(count + 1)
            return page.locator(".cp-turn").last

        comparison = ask("Compare median household income in California and Texas in 2025")
        content = comparison.inner_text()
        assert all(word in content for word in ["$102,159", "California", "Texas", "2025"])
        print("Passed 2025 common-year state comparison and Census income benchmark.")
        gap = ask("Were there gaps in 2020?")
        assert "experimental" in gap.inner_text()
        print("Passed follow-up preserving indicator and release gap.")
        fiscal = ask("Which fiscal indicators are available for New York City?")
        assert "New York" in fiscal.inner_text() and "debt" in fiscal.inner_text().lower()
        fiscal.locator("button.cp-model").click()
        expect(fiscal.locator(".cp-ai-title")).to_be_visible(timeout=120000)
        assert "Ollama" in fiscal.locator(".cp-ai-title").inner_text()
        assert fiscal.locator(".cp-ai-output .cp-links a").count() >= 2
        print("Passed local model inference with checked indicator IDs and source links.")
        page.locator("button.cp-close").click()
        expect(page.locator("#dialog")).not_to_be_visible()
        page.set_viewport_size({"width": 390, "height": 844})
        page.goto(args.url + "/#indicator/median_rent/place%3A0644000")
        expect(page.locator("h1")).to_contain_text("rent")
        page.locator("#copilot").click()
        page.locator("#ac-advanced").click()
        expect(page.locator("#dialog[open] .cp-head small")).to_contain_text("Los Angeles")
        rents = ask("How has rent changed?")
        box = page.locator("#dialog").bounding_box()
        assert box["width"] <= 390 and box["height"] <= 844
        assert rents.locator('a[href*="place%3A0644000"]').count() > 0
        assert not errors, errors
        print("Passed mobile place scope, dialog fit and JavaScript error checks.")
        browser.close()


if __name__ == "__main__":
    main()
