# Civic Atlas

## Pilot design

The initial release covers the United States, all fifty states, the District of Columbia, and Census places with at least 100,000 residents in the latest annual ACS file. The population cutoff is a reproducible U.S. substitute for city tiers. The geography key includes a kind and a federal identifier. Consolidated city balances and Census-designated places retain their published identity. State and place versions of Washington, DC are separate records.

| Question | Acquisition and interpretation |
| --- | --- |
| Who lives here and how are households doing? | Census bulk estimates, annual ACS releases and population estimates. Retain release years, survey universes, uncertainty and the standard ACS 2020 gap. |
| How is the local economy changing? | BEA regional accounts and BLS labor estimates. Separate real output, nominal money, resident labor force and place of production. |
| What is happening to homes? | Distinguish reported rents and home values, repeat-sales price indexes, and transaction records. Pilot actual sales using NYC Finance's citywide annual class-specific sales summary. |
| What resources does a government have to meet its obligations? | Census government finances. Use the same government sector and fiscal year for numerator and denominator. Interpret debt and interest in the context of general revenue, transfers and expenditures. |
| Can a reader check a conclusion? | Provide an indicator definition, units, year, history, attributable source, downloadable records and validation results. |

## System design

Independent Python adapters handle source-specific acquisition and definitions. Each emits a self-describing bundle. The release builder checks IDs, references, scales, uniqueness and observation domains, and writes an immutable snapshot with a cryptographic manifest. A single pointer selects a fully written release. Earlier local releases support audit and rollback. A failed refresh leaves the serving pointer intact. A refresh log captures outcomes. The browser reads the released snapshot. It has no write access to observations.

The public-facing application is static and works without provider credentials. The browser computes common-year comparisons, ranks and source-linked evidence from the same observations used by the charts. The optional language model receives a bounded evidence packet. It cannot change source data. The local server can run inference through Ollama, while the hosted application can use supported on-device browser inference.

## Pilot acceptance and expansion

1. Retrieve official releases and reconcile a sample to source tables, with automatic accounting and geography checks appropriate to each adapter.
2. Verify gaps, years, original values and definitions appear consistently in charts, CSV exports and the assistant. Exercise national, state and city records and a cross-place comparison.
3. Re-run a refresh and exercise a failed release to verify the last valid snapshot survives. Inspect desktop and mobile navigation, map interaction and source access.
4. Expand after the pilot by adding separately identified metro geographies, city-level subannual labor and housing releases, more municipal finance and transaction series, and city-level vital records. Each new source must declare its units, boundary, vintage, revision policy and visibility of missing records.

## Pilot improvements delivered

The acquisition now includes state merchandise trade, a seasonally adjusted monthly unemployment monitor, quarterly purchase-only house price series, state vital records and NYC municipal accounts. Source reconciliation led to a newer city fiscal workbook, 2022 visual trend breaks and year-specific source notes. Offline replay selected the same release as the live refresh.

## Beyond the pilot

The expanded release resolves a single Census cohort before the permits, public health, city finance and monthly labor adapters run. Census IDs identify statistical places. BLS areas, CDC editions, permitting jurisdictions and local government filers have their own boundary checks. Counts of numeric series by source and geographic level are materialized when the snapshot is built. The coverage explorer and the state map use these counts. See [the expansion audit](AUDIT.md) for limits, benchmarks and human-interface validation.
