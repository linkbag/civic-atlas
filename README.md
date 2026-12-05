# Civic Atlas / 经纬观测

[Open the application](https://linkbag.github.io/civic-atlas/?lang=en) · [简体中文说明](README.zh-CN.md) · [Download the data snapshot](https://github.com/linkbag/civic-atlas/releases/latest)

Civic Atlas brings the U.S. observatory and Jingwei Macro into one bilingual regional data application. Use the country selector to explore 410 U.S. geographies or 173 Chinese reporting areas. The China edition includes 79 target provincial and city jurisdictions alongside supplemental and historical names. The two directories retain their native reporting periods, units and source records. [Coverage, attribution and downloads](docs/WORLD-DATA.md)

Open **Compare regions** to overlay annual series, use side-by-side charts or read a year-by-year table for up to eight regions. Click a value for the original observations and sources. Select an eligible common base year to compare growth paths. The private copilot can use any of 14 providers. [Open regional comparisons](https://linkbag.github.io/civic-atlas/?lang=en#regions) · [Comparison methods](docs/REGIONAL-COMPARISON.md) · [Private model setup](docs/MODEL-PROVIDERS.md)

Open **Formula studio** to apply an expression to up to eight regions. Choose **New formula**, search for **GDP at current prices**, click **÷**, and choose **Resident population** to calculate GDP per resident. Select any measure or operator in the formula to replace it. **Functions** adds operations such as a moving average. **Text** opens the expression for direct editing. Select a result to inspect its inputs. You can also import source-attributed annual CSV data, save a named indicator and export the results with their evidence. The studio checks currency, price basis, geographic level and common years before sharing a chart. [Comparison methodology](docs/CROSS-COUNTRY.md)

## Use without AI

[Formula guide with examples](docs/FORMULA-STUDIO.md) · [Data acceptance and coverage limits](docs/UNIFIED-ACCEPTANCE.md) · [Interaction and live copilot audit](docs/INTERACTION-AUDIT.md)

The public application works in English and Simplified Chinese. Select the language in the top bar or share a link with the matching `?lang=en` or `?lang=zh-CN` query. The charts, ranking, common-year comparisons, fiscal and housing briefs, source verification and CSV downloads run from the published observations. A model account and API key are optional.

For U.S. data, launch the workstation and choose **Sources & coverage → Refresh from sources**, or run `python pipeline/release.py`. For China, start the server with `--jingwei-root PATH` pointing at an installed Jingwei workstation. In **China sources & collection**, open the local console to collect data, then synchronize the ledger. A GitHub Actions workflow also runs the U.S. collector from a repository you control. [Manual U.S. collection](docs/MANUAL.md) · [China collection and snapshot rebuild](docs/WORLD-DATA.md)

## Research projects

Keep a research question, notes and sourced regional indicators in one project. Add a calculation in Formula Studio or Compare regions, edit manually in English or Chinese, or ask a configured private model to populate the project. Review proposals, apply direct edits and undo the latest saved change. Transfer a project between the browser and workstation using its downloadable recipe. [Open research projects](https://linkbag.github.io/civic-atlas/#projects) · [Project and copilot guide](COPILOT.md)

在研究项目中保存问题、笔记和带来源的地区指标，或通过私有助手生成提案、直接更新并审阅版本。网页版和无 AI 工作站均支持手动编辑。[研究项目操作说明](COPILOT.md#使用研究项目)

## Private research copilot

Open **Start Private Copilot.cmd** to research a question, add verified Census observations, or save and revise an evidence-backed brief. The browser works in English and Simplified Chinese. The local server manages the external key file. Questions and selected evidence go to the provider you choose. Imports and briefs stay in the workstation database. [Setup, manual import and examples](COPILOT.md)

Open **Atlas Copilot** from World, the U.S., China, or Formula Studio. The panel follows your current region, period and expression while keeping the conversation open. On a configured private workstation it can retrieve source records from both countries, run the Studio calculation, save verified indicators and briefs, and start configured collectors. Public evidence search and manual Studio calculations run locally in the browser. [Copilot modes and setup](COPILOT.md)

## Use the workstation application

To install the China collectors from the unified repository, run `py -3.12 ops/install_jingwei.py` on Windows or `python3.12 ops/install_jingwei.py` on macOS or Linux. The setup requires Git. Restart the workstation to use the installation. [Collector setup and source verification](docs/WORLD-DATA.md)

On Windows, open **Start Civic Atlas.cmd**, then open **http://127.0.0.1:8878/**. To select another port, run the following from this directory.

```powershell
py -3 serve.py --no-ai --port 8878
```

Use Python 3.11 or newer for this project. The expanded release was tested on Python 3.13. Acquisitions use openpyxl and xlrd for official Excel workbooks. Install the dependencies in the Python environment that will run the refresh.

```powershell
py -3 -m pip install -r requirements.txt
```

The hosted static edition serves the same release, charts, source links, downloads, research briefs and Copilot evidence search. Inference can run in a supported visitor browser. The local edition also supports verified acquisition and optional Ollama inference. The source directory for deployable static content is `dist/`.

## Research paths

| Question | Where to look |
| --- | --- |
| How do two places compare? | **Compare** aligns a national, state or city pair on a single measure. It offers the latest common year and a year picker. Selecting a year without both values leaves the difference empty. |
| What has changed since the last annual release? | **Release monitor** tracks seasonally adjusted monthly state unemployment, unadjusted monthly unemployment for 337 exact-match cities, and quarterly state FHFA purchase-only prices. Check the latest period for each series. |
| Is a state carrying more debt relative to its fiscal resources? | **Research briefs → Fiscal capacity** aligns outstanding debt, own-source general revenue, interest and federal share with a peer state. The debt-definition change in FY2022 breaks the trend. |
| Do sale prices and activity tell the same story? | **Research briefs → NYC housing** compares counts for qualifying one- to three-family home sales to class-specific median prices. NYC limits these annual summaries to transactions of $200,000 or more. |
| Is economic growth real or nominal? | **Research briefs** compares BEA state output in current and chained dollars. State goods trade uses origin of movement for exports and state of destination for imports. |
| Where are new homes being authorized? | **Research briefs → Housing permits** compares authorized units and the five-or-more-unit share between a city and its state. The series retains reported-only totals, imputation flags and permit jurisdiction notes. |
| Which local governments publish comparable accounts? | **Research briefs → City finances** shows state-program-specific revenue, spending and debt-service measures, plus NYC IBO actuals. Look up individual city, state and source combinations in **Coverage explorer**. |
| How do local health estimates compare? | **Indicator directory → Health** includes CDC PLACES modeled adult prevalence with 95% confidence intervals for the specified survey year. |
| Which claims can I verify? | **Sources & coverage** provides source programs, acquisition receipts, revision records and integrity hashes. Indicator pages and exports retain year, unit, margin of error when supplied, observation notes and source. |

## Refresh, validate and operate

Use **Sources & coverage → Refresh from sources** on the local server, or run the commands below. A refresh discovers releases supported by each adapter, revalidates source files, checks the normalized data and switches one small release pointer when the snapshot is ready. Existing browser sessions keep their current release until reloaded.

```powershell
py -3 pipeline/release.py
py -3 pipeline/release.py --offline
py -3 -m unittest discover -s tests -v
```

The offline command replays previously acquired records and checks their file hashes. A first-time installation needs an online acquisition to populate its cache. Independent adapter entry points accept `--output` and `--cache`; use `--help` for supported period and cohort options. Source-specific caches preserve raw files with separate checksums outside the static site.

The latest pointer is `dist/data/current.json`. Under `dist/data/releases/<id>/`, `catalog.json` describes metrics and geographies, `geo/` contains full histories, and `metric/` holds cross-sections indexed by geography. `acquisition.json` contains source-specific verification records. `manifest.json` contains file checksums. `revisions.json` lists changed and removed observations against the predecessor when a release has one. The separate `pulse.json` snapshot retains native monthly and quarterly periods, source artifacts and units. The previous complete snapshot remains on disk. Older runs are logged in `.work/refresh.jsonl`.

Concurrent writers are locked. A retrieval, schema or reconciliation failure preserves the last complete release. Network acquisition can be retried. A loss of an existing annual observation requires independent review before passing `--accept-loss` to the release command. The supported annual ACS tables enforce schema checks when a new vintage appears. A changed agency layout can require an adapter update.

For unattended operation on Windows, `ops/Install-Refresh.ps1` registers a per-user Task Scheduler entry. Its default is the eighth of each month at 09:00 local time, with missed runs started when the signed-in workstation is available. Run it only when intending to enable or change that schedule. Linux or server operators can schedule the same Python release command. Refreshes advance the snapshot in the serving checkout. A separately hosted static copy receives a refreshed snapshot when its new build is deployed.

## Coverage and interpretation

The place cohort uses a transparent population threshold instead of a city tier. The atlas includes all 50 states, DC, the United States and 358 Census places at or above 100,000 residents in the 2025 ACS. Consolidated city balances and Census-designated places keep their legal geography. California's state debt, GDP for a metro area and a city government's liabilities have different boundaries. The application uses each series only where the source supports the geography.

The standard ACS annual release is missing in 2020. Monetary ACS measures use each edition's dollars. Survey margins apply to point estimates. BLS's 2025 annual unemployment series excludes October. FHFA purchase-only indexes describe repeat transactions, while NYC Finance reports transaction counts and prices for a defined class of homes. NYC IBO supplies city fiscal actuals. California, Massachusetts and New York oversight programs supply separate municipal filing series. Source coverage, fiscal years, definitions and service responsibilities vary by city. Census fiscal aggregates cover state governments, and the national total for these measures represents the 50 state governments. CDC final vital statistics and Census demographic components measure different time intervals.

After changing frontend code or styles, run `py -3 ops/stamp_assets.py` before deploying. The import map updates module and stylesheet URLs together to avoid mixing cached interfaces with new code. Run `py -3 ops/stamp_assets.py --check` to verify the package.

See [expanded release audit](AUDIT.md), [municipal finance coverage](pipeline/MUNICIPAL.md), [building permits](pipeline/PERMITS.md), [monthly and quarterly series](pipeline/PULSE.md), [pilot findings and validation](PILOT.md), [architecture and expansion plan](ARCHITECTURE.md), [Census and trade methods](pipeline/CENSUS.md), [economic sources](pipeline/ECONOMY.md), [fiscal and health verification](pipeline/FINANCE.md) and [Copilot setup and verification](COPILOT.md).

