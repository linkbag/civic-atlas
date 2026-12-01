# Census acquisition and pilot checks

Run these adapters from the project root with Python 3.10 or newer. Both use free public bulk downloads and the Python standard library.

```powershell
py -3.13 pipeline/census.py
py -3.13 pipeline/trade.py
```

The standalone commands write candidate bundles in `dist/data`. The normal release process stages and validates all adapters before selecting the site's snapshot. Each adapter accepts `--output`, `--cache` and `--offline`. A verified raw file is stored under its SHA-256 digest. Receipts retain source URLs, sizes, HTTP cache validators and original download times. A failed network request or a changed schema leaves the prior bundle intact.

## Coverage

| Dataset | Pilot scope | Interpretation |
| --- | --- | --- |
| ACS 1-year detailed tables | U.S., all states and DC, and 358 Census places with at least 100,000 residents in the 2025 ACS. Annual releases from 2018 through 2025. | Census place boundaries, survey-period estimates and survey-year dollars. The same latest-year cohort is followed backward. Population controls and boundaries may change. |
| PEP Vintage 2025 | U.S. and 51 state jurisdictions, 2021–2025 | Each observation covers a 12-month interval ending July 1. The partial 2020 interval is excluded. Data are estimates of demographic change, and newer vintages can revise prior years. |
| State merchandise trade | U.S. and 51 state jurisdictions, 2020–2025 | Full calendar years from the December FT900 supplement, in current dollars. Exports use origin of movement and imports use state of destination. National totals include territories and unallocated shipments. |

ACS collection discovers the latest official release, selects a cohort using table B01003, and joins records on the full Census geography identifier. The annual survey estimates are deliberately separated from decennial counts. All standard ACS 2020 observations are blank because the Census Bureau published experimental tables that year. Raw negative sentinel values never enter the published series. An open-ended median interval produces an explicit gap. [ACS summary file](https://www.census.gov/programs-surveys/acs/data/summary-file.html) · [2020 comparison guidance](https://www.census.gov/programs-surveys/acs/guidance/comparing-acs-data/2020.html) · [Estimate annotations](https://www.census.gov/data/developers/data-sets/acs-1year/notes-on-acs-estimate-and-annotation-values.html)

Direct survey estimates retain their published 90% margin of error. Derived percentages use Census subset-proportion approximations. The adapter combines disjoint numerator cells using a root-sum-of-squares approximation, uses the published denominator and retains a blank margin when a required margin is unavailable or inapplicable. It preserves the underlying time-series gap. [Census statistical testing instructions](https://www2.census.gov/programs-surveys/acs/tech_docs/statistical_testing/2024_Instructions_for_Stat_Testing_ACS.pdf)

The trade adapter discovers completed December spreadsheets and checks their year, flow, units and annual columns. Every state total reconciles to its applicable commodity components. Archived December estimates can differ from subsequent annual revisions. Adding history before 2020 requires a reader for the older XLS publication format. [State trade exhibits](https://www.census.gov/foreign-trade/statistics/state/index.html) · [Census trade definitions](https://www.census.gov/foreign-trade/guide/sec2.html)

## Validation against published results

- The U.S. 2025 ACS median household income was $84,780 with a $215 margin of error. Both values match the table presented on data.census.gov. [Table B19013](https://data.census.gov/table/ACSDT1Y2025.B19013)
- California's 2025 estimated uninsured rate was 6.08%, with a 0.09 percentage point approximate margin. At the precision of the Census brief these become 6.1% and 0.1 percentage point, matching its published table. [Health Insurance Coverage by State](https://www2.census.gov/library/publications/2026/demo/acsbr-027.pdf)
- California's archived December 2025 exhibits report $188,403.7 million in annual merchandise exports and $488,218.7 million in imports. The stored dollar values reproduce both rounded PDF totals. [Export exhibit](https://www.census.gov/foreign-trade/statistics/state/origin_movement/exh2s_2512.pdf) · [Import exhibit](https://www.census.gov/foreign-trade/statistics/state/destination_state/exh2as_2512.pdf)
- The adapter verifies births less deaths equals natural change, and domestic plus international migration equals total migration, for every state and U.S. year. [PEP source file](https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/state/totals/NST-EST2025-ALLDATA.csv)

During the pilot, the detailed commuting and education tables had missing values for hundreds of place-years. Equivalent collapsed Census tables substantially increased coverage. The final Census bundle contains 65,139 observed values and 9,101 explicit gaps, including 9,020 standard ACS 2020 gaps. The trade bundle adds 2,184 observed values. An offline replay of the retained raw files reproduced the counts.
