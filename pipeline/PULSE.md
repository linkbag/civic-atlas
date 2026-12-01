# Monthly city unemployment and the release monitor

The release monitor covers monthly unemployment and quarterly purchase-only home prices for all 50 states and DC. It also covers monthly resident unemployment for the Census places in the staged cohort with an exact BLS whole-city area. State unemployment uses seasonally adjusted LASST series. City unemployment uses unadjusted LAUCT series. A city comparison should normally use the same month one year earlier to reduce the effect of seasonal patterns. FHFA house-price data apply at the state level.

## Acquisition and replay

From the checkout, run the production orchestrator with `py -3 pipeline/release.py`. It stages the Census cohort before invoking the monitor. To build just the monitor, use the same staged Census bundle from the release in place of the example path below.

```powershell
py -3 pipeline/pulse.py --cohort .work/pilot-input/census.json --output .work/audit-bundles/pulse.json
py -3 pipeline/pulse.py --offline --cohort .work/pilot-input/census.json --output .work/pulse-replay.json
Get-FileHash .work/audit-bundles/pulse.json,.work/pulse-replay.json
py -3 -m unittest discover -s tests -p test_city_pulse.py
```

The adapter accepts a Census bundle, a catalog, a geography array or a geography map via `--cohort`. Without `--cohort`, it discovers the latest ACS one-year cohort of places with at least 100,000 residents. `--cohort-year` pins the standalone vintage. `--query-through-year` sets the BLS request end year. The offline default uses the year of the most recent completed acquisition. Supply the identical cohort when replaying a particular release.

Keep `.cache/economy` with the workspace. It contains immutable raw response blobs, checksummed receipts for successful city batches, and the last BLS query year. A fresh online lookup uses cached responses for identical BLS POST requests for 24 hours. Repeated starts during the same quota window reuse the cached result. The Census/BLS and Washington ESD reference files use HTTP freshness checks when available. The previously served monitor also provides manifest-verified recovery when a new machine has fewer cached inputs. A quota response on a state request uses the official seasonally adjusted state bulk table and verified state history, then defers all city API requests for that run. Census, FHFA and Washington ESD downloads can still complete.

## Geography, source priority and gaps

1. Match BLS `la.area` type G to a seven-digit state-plus-place FIPS code. The state postal abbreviation must match the Census record and the first two FIPS digits. Each matched BLS code must be unique. County/city labels published under exact whole-place codes are eligible. County, metro, division and partial-city series are excluded. Identically named places retain their own GEOIDs.
2. Read actual monthly rate observations from the BLS unadjusted city bulk table. In `LAUCT066700000000003`, for example, `0667000` identifies San Francisco and measure `03` identifies unemployment rate. Annual period M13 is excluded. Record source footnotes and explicit blanks. [BLS LAUS specifications](https://downloadt.bls.gov/pub/time.series/la/la.txt)
3. Submit at most 25 exact series IDs per key-free BLS API request for the current and preceding five years. Apply explicit API records including revised estimates or published missing values. The source ledger records every request's IDs, window and SHA-256 digest. A series' `apiCoverage` ranges identify its API-backed periods. [BLS Public Data API](https://www.bls.gov/developers/)
4. Stop requesting city batches when BLS returns its daily quota response. Recover earlier verified API records for affected series by exact series ID, even if the cohort or query window changed. If the raw cache is sparse, use the served monitor's SHA-256-verified release to recover previously published months absent from the incoming files. When the current and previous bulk files have identical SHA-256 hashes, or BLS dates the current bulk file earlier, preserve the verified API revision for an overlapping month, including an explicitly missing value. A newer bulk vintage and newly available API or Washington observations take priority. The series identifies the original release and exact retained periods. The release-level check still guards against unexpected removals.
5. Append newer Washington records from the federal–state LAUS partner. The Employment Security Department publishes unadjusted monthly counts and rates tagged by LAUS area code. Accept only its exact `CT` city records, check employment plus unemployment against labor force and reconcile each rate to unemployed divided by labor force. Retain the workbook's benchmark/revised/preliminary flag and version. A series' `partnerCoverage` ranges identify the added observations. [Washington ESD LAUS workbook directory](https://esd.wa.gov/jobs-and-training/labor-market-information/labor-force-and-unemployment/labor-force-laus)
6. The UI and CSV expose the selected municipality, FIPS identifier, adjustment, period, unit, source series and release notes. Use `#pulse/place%3A0667000/unemployment_nsa_city_monthly` to open the San Francisco series. Each city has its own latest acquired month. Historical gaps remain blank, including October 2025 wherever BLS records the federal shutdown interruption.

## Verified pilot

The 2025 cohort had 358 places with at least 100,000 residents. 337 matched a unique BLS city code. Matched places contributed 30,771 numeric monthly values from January 2019 onward with 385 explicit gaps. The state and city monitor together contains 38,676 observations and 436 gaps. The first quota-limited acquisition reached September 2026 for 298 cities, October 2026 for 11 and February 2026 for 28. Washington ESD supplied 72 recent observations. The remaining 21 cohort GEOIDs are listed in `validation.cityNoExactBlsMatch`. Duplicate place names and their distinct GEOIDs are listed in `validation.sameNamePlaces`.

The pilot's acquisition and offline replay had identical hashes. A separate recovery exercise changed the cohort, advanced the BLS query year, and supplied the actual observed quota response on the first new city batch. All 30,679 prior numeric observations for the 336 still-eligible cities survived that exercise. In another exercise, the quota applied to the first state request in a later query year. All 490 series and all 38,676 values survived, with one BLS API request attempted. The fixture tests also exercise cold-cache recovery from a previous manifest and rejection of an ambiguous city or incorrect state match.

如果 BLS 月度 API 达到配额，工具可从已校验的快照恢复此前公布的月份。对于同时出现在批量表与旧快照中的月份，工具会核对批量表的 SHA-256 和官方文件时间，保留比该批量表更新的 API 修订值及已公布的缺失记录。每个沿用区间均可追溯到原始快照。新发布的批量表以及本次获取的 API 或华盛顿州数据会优先采用。
