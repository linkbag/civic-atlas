# Residential permit authorizations

The Census Building Permits Survey measures new privately owned residential structures authorized in areas that require permits. One apartment building can authorize multiple homes. Valuation measures the estimated construction value recorded on the permit, in current dollars. Sales, housing starts, completed homes and transaction prices have separate definitions. [Survey definitions](https://www.census.gov/construction/bps/definitions.html)

The pilot includes all final calendar years from 2010–2025. It covers the United States, 50 states, DC, and 318 major Census places with at least one verified year. In 2025, 316 of the 358 eligible places have a verified match. Across the ten indicators there are 52,932 observed values and 6,268 explicit gaps in the series included in the release.

## Acquisition and geography

- The adapter discovers completed final annual files by year. It reads the state and U.S. totals directly. State valuation fields are in thousands of dollars and place-office fields are in dollars. New regional or combined file layouts must pass checks on headers and annual periods. [State files](https://www2.census.gov/econ/bps/State/) · [Permit office files](https://www2.census.gov/econ/bps/Place/)
- The place cohort is independently derived from the latest ACS 1-year B01003 with a population threshold of 100,000. A permit office must match the state and place FIPS, the place name or supported naming variation, and the documented reporting area. For New York City the five county codes and borough names must form the exact expected set before aggregation. One missing or duplicated borough invalidates the whole city-year. Each year retains office identifiers and reported months in the acquisition audit.
- A county office that also issues permits for a city can include other jurisdictions. A flagged office is admitted only where the annual official footnote confirms compatible coverage, e.g., an entire municipality spanning two counties. Unresolved areas, unnamed matches and unavailable historical footnotes leave gaps. The archive's annual explanatory workbooks begin in 2018. Earlier flagged records can consequently have gaps even if a numeric office row exists. In 2025, 31 eligible places lacked an exact match and 11 had broader or unverified coverage. [Annual geographic coverage footnotes](https://www.census.gov/construction/bps/annual.html)
- The reported-only columns omit imputed activity. The main estimates include Census imputation. The reported-unit share is reported-only units divided by the estimate. Zero units give an undefined share. Months reported are tracked separately. The underlying survey universe changed in 2014 and began annual updates in 2023. Local boundaries and the 2025 monthly imputation methodology change can also affect historical comparisons. [Census methodology](https://www.census.gov/construction/bps/methodology.html)

## Pilot verification

The adapter verifies that 51 state jurisdictions sum to national buildings, units and reported-only units in every acquired year. The independently distributed latest annual Census workbook reconciled 312 state and U.S. benchmark values including structure mix and valuation. The release highlights confirm the 2025 U.S. count of 1,431,616 units, Texas at 210,217, California at 103,856, Phoenix at 10,395, Philadelphia at 3,366 and Seattle at 4,366. [2025 annual workbook](https://www.census.gov/construction/bps/xls/stateannual_202599.xls) · [2025 Census highlights](https://www.census.gov/construction/bps/pdf/annual_highlights.pdf)

The national 2025 valuation is $379,050,517,000 in both tabular sources. The highlights PDF states $378.99 billion. The published observation uses the reconciled table value and carries a discrepancy note. Washington, DC provides a separate place-versus-state unit check. Its state and place series both report 1,591 authorized homes in 2025, with $288,582,000 in the state table and $288,582,160 at permit-office precision. [State annual source](https://www2.census.gov/econ/bps/State/st2025a.txt) · [Southern place annual source](https://www2.census.gov/econ/bps/Place/South%20Region/so2025a.txt)

For a standalone candidate acquisition and replay, run the following from the project root after installing the project's Python requirements. The URL receipts and SHA-256 digests are in the candidate bundle and the raw files are retained in the adapter cache. Release builds pass `--cohort PATH_TO_FRESH_CENSUS_JSON` to freeze the geography set for the run. A geography array or ID-keyed map is also accepted. The validation block includes a digest of the normalized cohort.

```powershell
py -3.13 pipeline/permits.py --output .work/audit-bundles/permits.json
py -3.13 pipeline/permits.py --offline --output .work/permits-replay.json
py -3.13 -m unittest discover -s tests -p test_permits.py
```
