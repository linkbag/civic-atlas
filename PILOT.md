# U.S. pilot findings

**November 30, 2026, Pacific time.** The verified release contains 107,651 annual observations across 82 indicators, plus 7,905 monthly and quarterly observations across three monitoring measures. The annual catalog covers the United States, 50 states, DC and 358 Census places. Each indicator has its own geography and publication period. The archived release retains 11,743 annual gaps and 51 subannual gaps.

## Three reproducible readings

**California's fiscal position.** In FY2024 California reported $166.391 billion of state-government debt. Debt outstanding was 49.334% of one year's own-source general revenue. Interest expense absorbed 1.597% of that revenue. Federal transfers accounted for 28.004% of general revenue. The first ratio measures the stock of debt relative to a flow. The interest ratio measures one year's carrying cost. A repayment assessment would also need principal maturities, restricted funds, reserves and pension obligations. The debt definition changed in FY2022. Open Research briefs → Fiscal capacity to select a peer and fiscal year. [Census government finance data](https://www.census.gov/programs-surveys/gov-finances/data/datasets.html)

**New York City's housing market.** NYC Finance counted 19,388 qualifying one- to three-family home sales in 2025, up from 18,691 in 2024, a 3.7% increase. The one-family median rose from $748,000 to $785,000, or 4.9%. The two measures describe different populations. The published summary excludes sales below $200,000, and the median can change with the mix of homes sold. The files do not identify citywide new versus existing sales. Open Research briefs → NYC housing to inspect the class-specific series. [NYC Department of Finance annual reports](https://www.nyc.gov/site/finance/property/property-annualized-sales-update.page)

**New York City's budget.** City IBO data show $103.649 billion in debt outstanding in FY2024. Adjusted debt service was $7.991 billion, or 10.773% of $74.177 billion in city tax revenue. This city ratio uses a different numerator and denominator from the state interest ratios above. Open New York's place profile and filter to Public finance for the published definitions and workbooks. [NYC Independent Budget Office Data Center](https://www.ibo.nyc.gov/content/data-center)

## Verification and improvements

| Check | Result |
| --- | --- |
| Fiscal reconstruction | 1,224 cells matched separate published Census tables across eight aggregates and three fiscal years. Independent checks reconciled all 50 states to the national state-government totals across eight fiscal years. |
| Employment | 5,898 workforce identities and 5,898 unemployment rates reconciled to the component data within source rounding precision. Whole-place identifiers matched 337 of 358 Census places. |
| Housing | NYC qualifying counts reconciled to the five boroughs for each included year and home class. The latest FHFA four-quarter price change matched the published state summary for all 51 jurisdictions within rounding tolerance. |
| Source revisions | A newer IBO workbook extended the municipal series through FY2024. The annual release transition recorded 245 revised values and 32 additions. Older snapshots and the revision file remain available. |
| Missing periods | The standard ACS 2020 annual gap and BLS October 2025 monthly gap are visible in the interface and CSV. The 2025 BLS annual unemployment rate uses 11 months. |
| Reproducibility | A live acquisition from the local application succeeded. All six acquisition adapters replayed from their local caches, selecting the same release. Hash and geography/indicator index checks passed for the complete active snapshot. |
| Failure handling | Regression tests cover an incomplete acquisition, rejecting an observation removal, deliberate acceptance of a reviewed source change, and restoration while retaining the preceding release. |
| Interface and AI | Desktop and narrow-screen browser checks covered search, map and rank controls, profiles, same-year comparisons, missing city GDP, precision in exports and source links. Actual local Ollama and browser WebGPU inference selected valid evidence. The browser inference test used a local static server. |

## Next data acquisition priorities

1. Expand municipal financial statements beyond New York City. Reconcile audited actuals, budget basis, debt coverage, debt service, maturities and reserves for each city before enabling fiscal peer comparisons.
2. Extend transaction-based housing coverage to additional major cities. Record local definitions for deeds, dollar exclusions, property type, new construction and multi-property sales so comparisons are interpretable.
3. Add separately identified counties and metropolitan areas. This would allow GDP and labor-market context for a city profile while preserving the source geography.
4. Track source changes with each refresh. Review revised values, new missing periods, changing place boundaries and changes to survey populations before interpreting a jump as an economic event.

