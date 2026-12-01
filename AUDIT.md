# Civic Atlas expansion and audit

Audited on November 30, 2026 Pacific time. Release **8abd6c07d5ab3300ac35** was acquired using the workstation application. An offline acquisition from archived source responses reproduced the same release identifier. Its predecessor is **5f79a3238cebfcc91aaf**.

## Coverage

| Verified quantity | Prior edition | Expanded edition |
| --- | ---: | ---: |
| Geographies including the United States | 410 | 410 |
| Annual indicators | 82 | 139 |
| Annual observations with a numeric value | 107,651 | 174,170 |
| Annual source programs | 10 | 15 |
| Monthly and quarterly indicators | 3 | 4 |
| Monthly and quarterly observations with a numeric value | 7,905 | 38,676 |
| Cities with monthly labor histories | 0 | 337 |

The cohort contains the United States, 50 states, the District of Columbia and all 358 places with at least 100,000 residents in the 2025 ACS one-year nationwide place table. The audit compared the full list against the checksummed Census population file. Each observed value has a geography, indicator, source and reference period. The annual indexes retain 19,199 explicit missing slots and the monitor retains 436. All 66,519 added annual values and all 30,771 added monitor values were reconciled against the predecessor. None of its numeric observations changed or disappeared. [Coverage by geography](coverage-by-geography.csv)

| Geography | Annual indicators with values before | Now | One observation verified for 2025 |
| --- | ---: | ---: | --- |
| Pennsylvania | 70 | 80 | 25,709 housing units authorized |
| San Francisco, CA | 26 | 67 | $9,360,753,521 in city governmental-fund revenue |
| New York City, NY | 40 | 70 | 19,763 housing units authorized across five boroughs |
| Chicago, IL | 26 | 56 | 3,916 housing units authorized |
| Seattle, WA | 26 | 53 | 4,366 housing units authorized |
| Houston, TX | 26 | 53 | 11,878 housing units authorized |
| Los Angeles, CA | 26 | 67 | $11,448,118,610 in city governmental-fund revenue |
| Boston, MA | 26 | 63 | $268,526,788 in general-fund debt service |
| Philadelphia, PA | 26 | 39 | 3,366 housing units authorized |

The counts require at least one numeric value. A single count can represent one survey-year estimate or decades of history. Each of the eight named cities also has a monthly unemployment series.

## Source checks

- **Housing supply.** Ten building-permit measures cover 2010–25 for the nation and every state jurisdiction. Exact city reporting boundaries support at least one year for 318 places, including 316 in 2025. The auditor reconciled 312 values to the separate 2025 state print workbook. National housing authorizations totaled 1,431,616 units. Estimated and reported-only figures retain separate definitions. A note on 2025 U.S. permit valuation records a discrepancy between the Census tabular data and its highlights publication. [Census annual permit files](https://www.census.gov/construction/bps/annual.html) · [Matching and verification](pipeline/PERMITS.md)
- **City labor markets.** The monitor matches 337 whole Census places by exact federal area identifier. It keeps city rates unadjusted and state rates seasonally adjusted. In this acquisition 11 cities reach October 2026, 298 reach September, and 28 reach February. The other 21 places have no eligible monthly series. The fetcher retains previously verified observations through federal API quota limits and preserves each observation's actual date. [BLS Local Area Unemployment Statistics](https://www.bls.gov/lau/) · [Retention and partner data](pipeline/PULSE.md)
- **Public health.** The 2025 CDC PLACES edition supplies 20 model-based measures. There are 6,742 numeric estimates with 95% confidence intervals and 418 explicit gaps. The audit compared 16 point/interval records across two independently published formats of the same CDC edition, including two matching absences. Philadelphia has three available measures. The year on screen is the underlying 2022 or 2023 survey year. [CDC PLACES source](https://data.cdc.gov/d/eav7-hnsx) · [CDC GIS-format source](https://data.cdc.gov/d/vgc8-iyc4) · [CDC methodology](https://www.cdc.gov/places/methodology/)
- **City finances.** Twenty-seven new measures cover 76 California, nine Massachusetts and five New York city governments. A total of 2,778 checks reconcile source accounts and debt components across 34 archived responses. There are 6,845 numeric observations and 770 explicit gaps. NYC IBO remains a separate city source. In Boston, FY2025 general-fund debt service was 5.746917% of general-fund revenue. The FY2026 source shows an unusable return for Boston, while usable returns exist for Cambridge, Springfield and Worcester. [Municipal definitions and reconciliations](pipeline/MUNICIPAL.md) · [California filings](https://data.ca.gov/dataset/cities-raw-data-for-fiscal-year-2024-25) · [Massachusetts Schedule A](https://www.mass.gov/lists/schedule-a-reports-revenues-expenditures-and-more) · [New York filings](https://wwe1.osc.state.ny.us/localgov/findata/financial-data-for-local-governments.cfm)

## Defects reproduced and corrected

| Finding | Change and verification |
| --- | --- |
| Searching “New York City” returned no geography | Added normalized aliases, state-qualified names and FIPS. “NYC” and “New York City” now open the correct place. Copilot asks which Springfield is intended and lists the three matching states. |
| The keyboard skip link routed to an error page | Enter now focuses the main content and preserves the selected route. Invalid or malformed bookmarks expose a recoverable error with a working overview link. |
| City-only indicators appeared in the state map | The map now derives choices from numeric state counts. DC's unavailable state-government debt remains blank, with 50 governments present in the ranking. |
| A geography's series count could conceal entirely missing data | Added numeric source counts, a coverage explorer, state filters, profile navigation and CSV. Table rows and exports distinguish missing observations and retain source identifiers. |
| Comparison always chose the latest common year | Added an observation-year selector, explicit identical-place feedback and accessible names for both selectors. A missing value on either side leaves the difference blank. |
| Unversioned browser modules could survive a UI update | Added content-derived module and stylesheet URLs. Retesting the new asset revision cleared the stale map choices. |
| An unchanged refresh could accept a damaged published shard | Every unchanged build verifies the manifest and file hashes. A reproducible shard is repaired only when its replacement matches the original checksum. Unverifiable damage fails the refresh. |
| The workstation could offer a second refresh during a scheduled or CLI run | Both launch paths now use the same OS writer lock. A separate lock-holder was tested with a temporary workspace. Duplicate starts returned a conflict and preserved the prior completion record. |

The first owner-session check immediately after deployment showed the page shell before the interface was available. A reload displayed the expanded snapshot. The startup document now provides a visible loading state, retry action and direct release link while its scripts load.

## Browser and data verification

The computer-use audit exercised the normal Chrome interface on desktop and at 320- and 390-pixel widths. It covered the named city and state profiles, exact and ambiguous searches, keyboard-only navigation, a malformed bookmark, map rankings, an empty Vermont city filter, 2020 ACS gaps, identical-place comparisons and city GDP with no common year. The 320-pixel interface had no page-level horizontal overflow in the checked routes.

Specific browser checks included New York borough permit totals, Denver's city coverage gap alongside available statewide values, Boston's available FY2025 and missing FY2026 accounts, and Seattle's October 2026 city-level unemployment. Philadelphia's missing CDC diabetes value remained blank. San Francisco displayed a 2023 estimate of 9.6% with a 95% interval of 8.4%–10.9%. The downloaded CSV contained the same values, the release ID, exact Census place ID and CDC source URL. The local Ollama evidence brief returned source-linked records. The source register's refresh action completed successfully.

All 29 regression tests passed. The independent verifier compared all 410 geography shards against all 139 annual indicator indexes, recomputed source counts and the semantic fingerprint, checked 62,548 reported ACS margins of error and 6,742 modeled confidence intervals, and verified the housing and labor crosswalks. To repeat from a populated checkout:

~~~powershell
py -3 -m unittest discover -s tests -v
py -3 ops/audit_snapshot.py --release-dir dist/data --csv coverage-by-geography.csv
py -3 pipeline/release.py --offline
py -3 ops/stamp_assets.py --check
~~~

## Remaining coverage priorities

| Gap | Next source work and acceptance condition |
| --- | --- |
| City fiscal actuals in Chicago, Houston, Seattle and Philadelphia | Add audited city statements or reconciled state filing series. Match each reporting unit, fiscal year, fund scope and debt-service denominator to a named official table before enabling peer comparisons. |
| Closed home sales outside NYC | Match assessor or recorder transactions to city boundaries. Publish the treatment of arms-length transfers, property classes, nominal prices and multi-parcel sales alongside counts and medians. Permits count authorizations and can answer a different housing question. |
| City GDP and metropolitan economies | Add a dedicated county/metro geography layer with official crosswalks. Preserve city, county and metro labels throughout charts and exports. |
| Labor publication lags and additional health editions | Refresh lagging official city series when BLS or its state partners publish them. Add CDC editions with explicit methods, boundaries and comparability rules. |
| Operations | The workstation can refresh on demand or via the supplied scheduler installer. The hosted static edition serves its last deployed snapshot. Future unattended publication needs an operator-selected cadence and deployment environment. |

The audit establishes the behavior of this release in Chrome and against the recorded source files. Source revisions, future agency schema changes, other browsers and future on-schedule execution require continued verification.

