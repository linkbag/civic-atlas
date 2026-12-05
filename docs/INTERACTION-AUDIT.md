# End-to-end interaction audit

December 4, 2026. We exercised the public interface and isolated private workstations in English and Simplified Chinese. A human-style walkthrough covered navigation, calculation, project creation with a real model, and manual collection. Repeatable browser tests checked values, downloads, saved edits and recovery from failures.

## What we exercised

| Area | Verified outcome |
| --- | --- |
| Regional discovery | Global search, the U.S. map and rankings, Pennsylvania's profile, a city search for San Francisco, Seattle's indicator history, and Shanghai's Chinese-language search all opened the selected geography. Region and source filters and the source list's expanded page survived a language change. |
| Evidence and exports | Opened source records, changed years and inspected downloaded CSV contents for China's region series, the U.S. overview, indicator history, two-region comparison, coverage and the monthly/quarterly monitor. The Seattle coverage export contained exactly the selected geography. |
| Regional comparisons | Exercised U.S. and Chinese cities and states/provinces, mixed geographic levels, multiple regions, overlaid curves, panels, tables, base-year indexing, missing years, and exported evidence. Currency and definition checks retained distinct panels where required. |
| Formula Studio | Built GDP divided by built-up area using the searchable measure picker and arithmetic buttons. The selected data produced a documented gap. Replaced the denominator with population, ran the calculation again and checked both 2024 regional results against their original GDP and population observations in the CSV. Also exercised nested functions, numbers, parentheses, keyboard selection, undo/redo, text editing, empty searches and language switching. The guided workflow ran with AI disabled. |
| Projects and briefs | Created, edited, reloaded, exported and reimported projects. Sent results from Studio and comparisons to a project. Checked concurrent drafts, browser-only storage, read-only access, and source links in housing, permits and municipal finance briefs. |
| Private copilot | Xiaomi MiMo created a project with 2022 population and linked sources for California (39,029,342) and Guangdong (126,570,000). DeepSeek Flash read a project from the China workspace, wrote to the selected project, proposed a scoped edit, and exercised preview, apply, reload and undo. A second project with the same name retained its own records. |
| Private research tools | A live model drafted a formula, imported a Seattle 2024 Census household-vehicle estimate with its margin of error and source, exported a CSV, and saved two linked versions of a sourced brief. Cancelling a running turn produced a saved cancellation record. Local Ollama inference returned checked indicator identifiers and evidence links. On the published site, a WebGPU model loaded in the browser and selected the population indicator. Its California result linked to published observations. |
| Recovery and accessibility | Tested missing geography data, an unknown route, a temporary data-file failure followed by a successful retry, delayed conversation history, resubmission and cancelled requests. Browser tests exercised desktop and 320, 360 and 390 CSS-pixel phone navigation, keyboard focus, the mobile drawer and copilot dismissal in Chromium, Firefox and WebKit. |

## Live acquisition

The U.S. **Refresh from sources** button completed a full workstation refresh. An independent snapshot audit verified release `7c859f7808d1dd1ee43f`, covering 410 geographies, 139 annual indicators, 174,170 numeric annual observations and 19,199 explicit annual gaps. The monthly and quarterly monitor reached 39,198 numeric observations, with 326 additions, 45 revisions and zero removals. The source cache and release destination belonged to the audit workspace.

The **Synchronize local ledger** button imported 191,051 China rows from the installed workstation, including 167,423 numeric observations and 23,628 explicit gaps, with 1,150 sources. From the native manual collector, a separate fresh network retrieval of the Zhejiang source parsed 352 observations across 11 cities. Its receipt recorded one network request, zero cache hits, zero additions or revisions, and no issues. These checks used copies of the ledgers. The public downloads continue to carry the reviewed China snapshot of 184,366 observations and U.S. release `155b147c0ef722554f1f`.

## Repairs shipped

- Made formula operands searchable by name or alias, with the unit and coverage shown for each result. Exposed supported operators and functions as controls and corrected WebKit pointer selection.
- Preserved active Chinese directory filters, indicator choices and source pagination across language changes. Search now waits for the destination input to mount before focusing it.
- Repaired overlapping phone header controls and dismissal of the menu after selecting the current page.
- Compared the actual installed and available snapshot identities when displaying acquisition controls. An older success receipt could previously hide the refresh action.
- Handled an official Census directory returning a rejection page with HTTP 200. The collector can use a previously reviewed bulk filename for that year and still checks the downloaded archive and its data. Ambiguous listings require review. [Census 2021 government finance bulk directory](https://www2.census.gov/programs-surveys/gov-finances/tables/2021/)
- Added **Stop** to on-device model requests. Stopping keeps the matching published evidence visible and allows a follow-up question.
- Locked the private chat composer while prior history and an active turn restore. A fast follow-up can now be sent in order after reopening a conversation.

## Reproduce the checks

Install the application dependencies and Python Playwright, install the browser engines, and run `python serve.py --no-ai --port 8878`. Use a separate terminal for these commands.

```sh
python -m unittest discover -s tests -q
npm test
python ops/audit_snapshot.py --release-dir dist/data
python ops/export_world.py --check
python tests/navigation_audit.py --browser chromium
python tests/navigation_audit.py --browser firefox
python tests/navigation_audit.py --browser webkit
python tests/formula_builder_smoke.py
python tests/region_comparison_smoke.py --private-fixture
python tests/project_manual_smoke.py
python tests/project_copilot_smoke.py
```

With a configured private provider, `python tests/project_copilot_smoke.py --live` and `python tests/private_library_smoke.py --live` exercise actual model calls against temporary project storage. The local run passed 100 Python tests and 56 JavaScript tests, plus the bilingual research checks and the separate browser suites. Pages CI includes the model-independent Chromium journeys.

**Scope.** These checks cover each main workspace and representative success, failure and recovery paths. Live model calls used DeepSeek Flash, Xiaomi MiMo, local Ollama and browser WebGPU. Other vendor integrations received simulated API and selection checks. The individual live China collection covered Zhejiang. The audit did not repeat each of the other twelve native collectors, every upstream link, or Chrome's separate built-in model runtime.
