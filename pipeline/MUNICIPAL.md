# City government finance

The municipal adapter collects city-level fiscal-year reports from three state agencies. The pilot covers 76 California cities, nine Massachusetts cities and five New York cities outside New York City in the 2025 ACS cohort of places with at least 100,000 residents. The New York City Independent Budget Office series remains available under its own definitions.

| Publisher | City coverage | Data and scope |
| --- | --- | --- |
| California State Controller | 76 cities, including Los Angeles, San Diego, San Jose, San Francisco, Fresno and Sacramento. FY2018–25. | Financial Transactions Reports for the governmental funds. Measures include revenue, expenditures, year-end fund balance, taxes, state and federal receipts, debt service, interest and bond principal. Proprietary, internal service and fiduciary funds have separate returns. [Workbooks](https://data.ca.gov/dataset/cities-raw-data-for-fiscal-year-2024-25) and [reporting instructions](https://www.sco.ca.gov/Files-ARD-Local/LocRep/City_FTR_Instructions_24-25_V3.pdf). |
| Massachusetts Division of Local Services | Boston, Brockton, Cambridge, Lowell, Lynn, New Bedford, Quincy, Springfield and Worcester. FY2018–26, with partial FY2026 coverage. | General fund actuals in the municipal Schedule A return. Revenue removes transfers and other financing sources from published total inflows. Other indicators cover expenditures, taxes, state and federal receipts, debt service and its share of revenue. DLS updates the report as municipalities submit. [Schedule A reports](https://www.mass.gov/lists/schedule-a-reports-revenues-expenditures-and-more) and [instructions](https://www.mass.gov/doc/scheduleaguidelinepdf/download). |
| New York State Comptroller | Albany, Buffalo, Rochester, Syracuse and Yonkers. FY2018–25. | City Level One summaries of municipal Annual Financial Reports. Local revenue, state and federal aid reconcile to total revenue. The expenditure and debt measures cover the reporting city. The agency separately classifies school districts. Debt service divided by annual revenues and debt divided by local revenue have different numerators and denominators. [Download selector](https://wwe1.osc.state.ny.us/localgov/findata/financial-data-for-local-governments.cfm) and [source definitions](https://www.osc.ny.gov/local-government/data/local-government-financial-data-sources). |

## Geography and comparability

The crosswalk matches the official incorporated-place name within the state to the named government. The California entity register must identify a `CIT` in California. The financial rows must repeat the same SCO entity ID and name. Census lists San Buenaventura with its alternate name Ventura in parentheses. The controller uses its legal name San Buenaventura. New York records must name the City of the same place and supply a 12-digit municipality code. Massachusetts provides a three-digit Department of Revenue code and municipality name on both exports. Each code must remain stable across editions. Census-designated places have no corresponding incorporated city government in this dataset.

For example, Los Angeles city FIPS 0644000 matches SCO 1364 in Los Angeles County. San Francisco city FIPS 0667000 matches SCO 1492 in San Francisco County. Its consolidated government provides city and county functions. Buffalo city FIPS 3611000 matches OSC 140207000000 in Erie County. Boston city FIPS 2507000 matches Massachusetts DOR 035. [San Francisco Controller](https://www.sf.gov/departments--controllers-office)

Fiscal years follow the government’s own closing date. The acquisition records retain the fiscal year end, government identifier and source name. New York also reports the number of months covered. Massachusetts closes on June 30. Reported amounts are nominal dollars. Comparisons within a publisher still depend on how cities deliver services, issue debt and include component units. The three state reporting systems use distinct metric IDs.

The federal Census government finance survey publishes individual-government files as inputs to its aggregate estimates. The federal disclaimer cautions that individual-unit trends have not been validated. This adapter instead uses each state publisher's municipal reporting series. [Census finance data and individual-unit file documentation](https://www.census.gov/programs-surveys/gov-finances/data/datasets.html)

## Debt and gaps

California's general obligation bond column is one category of borrowing. A second measure sums year-end principal across all governmental entries on the long-term debt form, including revenue bonds, pension obligation bonds and certificates of participation. Loans and notes, leases and construction financing have other forms. Proprietary-fund debt is excluded. An absent schedule or a missing principal on any constituent record leaves its aggregate blank. An explicit reported zero remains zero. The adapter reconciles instrument sums to the corresponding reported liability class where both sides are complete. Fiscal year 2022 changed the lease-principal categories on the debt service form. Fiscal year 2025 added combined principal and interest lines for leases and subscription financing.

Each California filing reports whether its data came from audited financial statements. In the pilot, 503 city-years answer yes and 105 answer no. The per-observation flags expose the latter, any unspecified audit basis and any explicit exclusion of a city's blended component units. The state publishes locally filed data. The reported audit basis describes the financial statements used to prepare the filing.

For Massachusetts, an entirely zero or blank pair of revenue and spending schedules for a large city supplies no usable general fund return. Those observations are blank and carry a reason. Reported zero categories are retained on otherwise populated financial returns. Thus Boston FY2026 can display a gap while Worcester displays actuals for that same year. Massachusetts describes Schedule A as a non-audited municipal filing. [Massachusetts DLS](https://www.mass.gov/info-details/municipal-debt)

New York sometimes displays a zero debt balance on rows explicitly marked as a missing annual return. All financial measures for such rows are blank, even when the debt column contains a placeholder zero. Non-twelve-month returns are also marked unavailable. California's literal NULL cells remain blank, including for cities where a bond class has no reported balance. No adapter fills a missing principal, denominator or year by inference.

## Acquisition and verification

Run from the application root with the Python environment from `requirements.txt`. The full release can pass its fresh Census cohort with `--cohort PATH`. Standalone runs discover the latest ACS one-year cohort directly. Cache and output locations are configurable. Preserve the private input cache to replay checksummed raw files.

```powershell
python pipeline/municipal.py --output .work/audit-bundles/municipal.json
python pipeline/municipal.py --offline --output .work/municipal-replay.json
python -m unittest discover -s tests -p test_municipal.py -v
```

For matched replay use the same cohort input on both runs. The California catalog discovers single- and multiyear workbooks. New York publishes the year list in its official download selector. Massachusetts publishes the available years in the Schedule A report and provides Excel exports of all 351 municipalities. Online runs check sources for revisions. SHA-256 receipts and source files remain in `.work/municipal-archive`. The bundle carries source URLs, fiscal-year editions, a place-to-government crosswalk, filing metadata, per-year series and gap reasons.

Publication checks reconcile California summary revenues and spending to their detailed forms, the balance before financing to revenue less spending, and reported bond classes to the instrument schedules. New York checks revenues against local, state and federal components and checks total sources and uses against separate financing entries. Massachusetts checks each general fund total against its reported components. Independent tests cover jurisdiction selection, government identity changes, missing debt principal, enterprise exclusions, nonfiling zeros, financing adjustments and ratio denominators.

The November 30, 2026 pilot contains 27 indicators, 944 city series, 6,845 reported or derived values, and 770 explicit gaps. All 2,778 monetary reconciliations passed. FY2026 general fund figures were available for Cambridge, Springfield and Worcester. The other six Massachusetts pilot cities had all-zero schedules on this retrieval. A replay of the 34 archived source responses with the same supplied Census cohort produced an identical SHA-256 hash.
