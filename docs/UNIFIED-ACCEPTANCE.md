# Unified observatory acceptance audit

Verified December 4, 2026 on Windows with Python 3.13, Node and Chrome. The two datasets retain independent releases. The public U.S. release is `155b147c0ef722554f1f`. The reviewed Jingwei archive begins with `f456aab8dc1f`. [Combined data and release procedure](WORLD-DATA.md)

| Check | Observed result |
| --- | --- |
| U.S. release reconciliation | 410 geographies, 139 annual indicators, 174,170 numeric annual observations and 19,199 annual gaps. The separate monitor has 38,872 numeric observations and 436 gaps. The release retains 62,548 margins of error and 6,742 reported confidence intervals. |
| China source reconciliation | All 184,366 public source rows reconciled, including 22,669 explicit gaps. The 173 geography shards cover 519 indicator names and 864 unit and definition variants. The source index retains 1,146 source URLs. |
| Manual calculation in Chrome | California and Guangdong have four overlapping years for crude natural increase, 2021–24. In 2024 California recorded 2.847 per thousand. Guangdong recorded 3.69, with linked inputs of 8.89 births and 5.20 deaths per thousand. U.S. population-estimate intervals span July to July, whereas the Chinese values use calendar years. |
| Currency handling in Chrome | For 2024 the GDP-per-resident preset displayed approximately 102,813.8 USD in California and 110,711.2 CNY in Guangdong. The workspace produced separate axes and retained the two source currencies. Its displayed ratio uses the selected GDP and population series, which can differ from an agency's own per-capita series. |
| Lag and evidence | Guangdong's five-year rolling correlation through 2024 between prior-year registered marriages per resident and current-year births per thousand was 0.9846893. The calculation used five paired observations and preserved 15 underlying inputs. The 2025 birth-rate gap remained visible. |
| Conflicting observations | The source explorer preserves both agreeing 2025 Dongguan population reports and both conflicting 2023 Linyi reports. The Dongguan value is plotted once. The Linyi chart leaves that year blank and exposes both reports for review. |
| User data without AI | Imported a labeled four-row, two-region CSV through the manual workstation. A one-year change returned 5 and 2 square kilometres. The first year remained blank. The evidence included the prior and current source values, units, definition and supplied citation. Saved and reopened the indicator. |
| Geography and language | Searched for Shanghai in English with the Chinese UI. Its original source profile opened and the language switch retained the selected geography. Checked the mobile navigation drawer, locale switch, chart and result layout at a phone-sized viewport. |
| City-to-city alignment | The 2024 population series give 8,478,072 for New York City and 18,978,000 for Guangzhou. The crosswalk converts Guangzhou's reported 1,897.8 万人 to people. The comparison qualifies the ACS survey-year and Guangzhou year-end reference dates and the different municipal boundaries. |
| Local China acquisition | A live Henan collection into an isolated ledger returned 1,001 values from ten sources. The manual sync action on the working ledger produced a separate local snapshot with 191,051 observations and 1,150 source URLs. The unified manual server connected to the matching native Jingwei console with its model provider disabled. |
| Clean installation | Installed the pinned public Jingwei collectors in empty Windows and Ubuntu/WSL checkouts using Python 3.12. Each native database started with 184,366 source records, ran a live Henan refresh and synchronized through the unified server. A second installation pass preserved the completed run and local setting. The macOS setup path uses the same installer and remains untested. |
| Distance and area units | A Chrome test imported 10 route miles and 27,878,400 square feet, then calculated `to_km(user_rail) / to_km2(user_footprint)`. The downloaded density was approximately 6.21371 route km per km², with both original input units and observations. |
| Private formula copilot | Xiaomi MiMo returned a structured draft of `birth_rate - death_rate` in response to a natural-language request. The browser compiled the expression and calculated from the selected local evidence. The same formula worked on the keyless workstation. |
| Private research copilot | In a fresh temporary workspace, a live MiMo turn searched the Census catalog, identified Boston, collected the 2024 ACS median age of 33.8 years (90% margin ±0.3), saved the observation and created an evidence-backed brief. The source file's SHA-256 matched an independent download. A new keyless process reopened the saved measure, CSV and brief with two evidence receipts. |
| Downloads and saved indicators | Chrome downloaded the derived CSV. Its California 2022 GDP-per-resident row reconciled with the two released inputs. The downloaded file preserved UTF-8, quoted fields and spreadsheet-safe labels. Removing one saved formula preserved the second formula after a reload. |
| Edge cases and release isolation | Exercised empty inputs, missing calendar years, one shared or zero shared years, mixed currencies or bases, incompatible boundaries, zero denominators, constant correlation windows, excessively complex expressions, conflicting imported rows, storage failures and modified data shards. The public export verifies the approved file list, China index and hashes, U.S. release manifests and ZIP contents. |

## Reproduce

Run the Python regression suite with the project dependencies installed. The Node tests run against the included release and test fixtures. The shipping checks also run in the Pages workflow.

```sh
python -m unittest discover -s tests -q
node --test tests/*.test.mjs
node tests/research_locale.mjs
python ops/stamp_assets.py --check
python ops/audit_snapshot.py --release-dir dist/data
python ops/export_world.py --check
```

The chart compares reporting areas as defined in each source. A prefecture-level city can include extensive rural territory. Population dates, fiscal periods and housing definitions can also differ. Harmonized built-up urban area, international migration and transit coverage remain sparse. User-supplied sources can extend the studio when their definitions and boundaries are appropriate. A lagged association alone cannot estimate a causal effect. [Comparison rules](CROSS-COUNTRY.md) · [Bilingual formula guide](FORMULA-STUDIO.md)
