# Finance and vital statistics

Run `python pipeline/finance.py` from the project directory using the project's Python environment. The adapter requires Python 3.10 or later and openpyxl. It accepts `--output PATH`, `--cache PATH`, and `--offline`. Its default output is `dist/data/finance.json`. The release builder supplies a staging path during a full refresh.

## State governments

The adapter reads the annual Census public-use archive directory and selects the state-government subtotal, level 2, from the fixed-width state summary. Each amount is in thousands of nominal dollars. The adapter multiplies by 1,000 once. The national row describes the combined finances of the 50 state governments. DC has no state-government subtotal. Municipal, county, school district and other local governments are separate sectors. [Census finance data](https://www.census.gov/programs-surveys/gov-finances/data/datasets.html)

| Output | Census items included |
| --- | --- |
| Own-source general revenue | General charges A01–A89, taxes T, miscellaneous general revenue U |
| Federal transfers | All B items |
| Intergovernmental revenue | B and D items at state-government level |
| General revenue | Own-source general revenue plus intergovernmental revenue |
| Direct general expenditure | General-function E, F and G items below 90, assistance and subsidies J, and general interest I89 |
| Interest | All I items, including interest on utility debt |
| Year-end debt | Long-term debt 49U, short-term debt 64V, and legacy 44T where published |

The FY2022 redesign excluded conduit debt, revised capital spending classifications and changed the treatment of social insurance contributions. The affected metrics carry a classification break. Debt to own-source revenue is a stock divided by one year's flow. Interest to own-source revenue measures one part of servicing costs. State fiscal calendars and public responsibilities differ. Pension obligations, available cash, legal restrictions and debt maturities require additional sources for a solvency assessment. [Census classification changes](https://www2.census.gov/programs-surveys/gov-finances/tables/2022/Summary%20of%20Content%20Changes%20for%20State%20and%20Local%20Government%20Finance%20Surveys.pdf)

The adapter checks every state's coverage, the 50-state sum of each item against the published national total, and the nesting of taxes, own-source revenue and government transfers. It also reconciles eight aggregates for each state and the national total against the separate FY2017, FY2019 and FY2021 Table 1 workbooks. Those 1,224 comparisons matched exactly in the pilot. FY2022 and FY2023 use subsequent revised public-use releases. The same fiscal year can have different values in an earlier workbook. Receipts identify the exact files. [Census annual files](https://www2.census.gov/programs-surveys/gov-finances/tables/)

## New York City

The NYC Independent Budget Office publishes complete historical workbooks for citywide revenues, agency expenditures, outstanding debt and adjusted debt service. The adapter discovers the workbooks from IBO's Data Center, reads the full-dollar revenue and expenditure sheets, and converts its million-dollar debt figures to dollars. It uses citywide spending after the deduction of interfund agreements. The service ratio uses the IBO total for originally scheduled principal and interest divided by city tax collections in the same fiscal year. Water authority debt is reported separately. State Census classifications and the IBO city budget have different scopes. [IBO Data Center](https://www.ibo.nyc.gov/content/data-center)

## Vital statistics

The NCHS map files supply final registered births, general fertility rates and infant mortality rates. Calendar-year birth and fertility figures are checked against FastStats for every state and DC at the overlapping vintage. FastStats supplies all-cause resident deaths and crude and age-adjusted mortality per 100,000. National counts add all 51 jurisdictions. Published state rates retain their own denominators. Missing map editions and values flagged unreliable remain blank. The FastStats page rotates to the newest edition, so a validated, content-addressed copy is indexed under its calendar year for later refreshes. [Births and fertility](https://www.cdc.gov/nchs/state-stats/births/fertility-rate.html) · [Infant mortality](https://www.cdc.gov/nchs/state-stats/deaths/infant-mortality.html) · [FastStats state table](https://www.cdc.gov/nchs/fastats/state-and-territorial-data.htm)

Census population-estimate components describe population change between successive July 1 estimates. NCHS registration series use calendar years. The application keeps these series distinct so their counts, intervals and denominators can be traced to the source.

## Refresh and replay

Online runs use conditional HTTP requests where the publisher supplies validators, retry transient failures, and store SHA-256-addressed source files under `.work/finance-archive`. Offline runs read and verify those archived bytes. Each completed bundle includes public URLs, retrieval times, file sizes and checksums. A failed download, schema change or failed reconciliation leaves the previous adapter output in place. Copy the source archive along with an installation when migrating a recurring refresh to another machine, particularly to preserve older FastStats editions.
