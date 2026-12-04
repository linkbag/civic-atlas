# Collect and analyze data without AI

[简体中文](MANUAL.zh-CN.md)

Civic Atlas includes an acquired dataset and a Python collector for the underlying public sources. You can browse data immediately. Fetching new releases requires internet access to the source agencies. Neither path needs a model, model account or API key.

Direct ACS imports also work without a model. The private importer can search Census definitions, fetch an exact variable and export its values through the local viewer. [Commands and examples](../COPILOT.md#private-records-without-a-model)

## Explore the published data

1. Open **Coverage explorer** and select a state or enter a city. Choose a source to see which places have numeric observations.
2. Open a **Geography profile** to inspect indicator histories. Select **View values and uncertainty** for the underlying years, notes and source links. **Export profile** downloads the series as CSV.
3. Use **Compare** for a common indicator and year. Missing values and periods without a common observation stay blank in the comparison.
4. For a worked example, open **Research briefs → City finances**, select Boston and FY2025. Compare the official expenditure for general-fund debt service with general-fund revenue. The brief computes the ratio and links to its source tables.

The public site displays a versioned snapshot. You can run a new acquisition from your computer or from a GitHub repository where you have write access.

## Collect on a workstation

Download and extract the repository or clone it with Git. On Windows with Python installed, double-click **Start Civic Atlas.cmd** to create a project environment, install collector dependencies and open the workstation with AI disabled. If the first dependency download fails, the launcher still opens the included dataset. Install the dependencies when internet access returns to enable collection. To set up manually, follow the commands below. Open a terminal in the directory containing `serve.py`. Python 3.11 or later is required. The following examples use Python 3.13.

**Windows PowerShell**

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe serve.py --no-ai --open
```

**macOS or Linux**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python serve.py --no-ai --open
```

Open [the local workstation](http://127.0.0.1:8878/#sources). Select **Sources & coverage → Refresh from sources**. The collector checks the official databases and downloads, validates geography matches and accounting relationships, and checks for lost observations. You can continue using the previous snapshot during collection. Select **Load updated snapshot** if a new version is available. An unchanged successful check updates the completion time. If the fetch fails, inspect the status or `.work/acquisition.log`, fix the reported issue and retry.

The `--no-ai` switch disables local and browser model integrations. The Python collector and the source-linked analysis are independent of these integrations. When the default port is occupied by a different app or AI setting, the double-click launcher opens another local port. You can also add `--port 8879` to launch a separate workstation.

## Run the collector from a terminal

The following commands use the Python interpreter in your virtual environment. On Windows substitute `.\.venv\Scripts\python.exe` for `.venv/bin/python`.

```sh
.venv/bin/python pipeline/release.py
.venv/bin/python ops/audit_snapshot.py --csv coverage-by-geography.csv
```

For a later replay from populated source caches, use `pipeline/release.py --offline` with the same interpreter. The collector writes the selected release ID to `dist/data/current.json`. The corresponding directory in `dist/data/releases/` contains the catalog, geography and indicator records, observations in their original monthly or quarterly periods, acquisition receipts, revision records and checksums. A failed acquisition leaves the prior release selected.

## Run manually in GitHub Actions

1. Fork the public repository into your GitHub account or use a copy where you have write access. Enable Actions on the fork if prompted.
2. In **Actions**, select **Refresh public data**, then **Run workflow** on the default branch.
   The preselected Massachusetts option allows reuse of its verified city finance records when the agency's Excel export is unavailable. The summary gives the retained release and original retrieval time. Clear the option to require a live Massachusetts export. Schema, accounting and geography checks still apply.
3. After a successful run, download the **civic-atlas-verified** artifact from the run summary. It contains the verified application in `dist/`, a geography coverage CSV, and an analysis ZIP with the annual and subannual tables in `downloads/`. Extract the artifact and run `python -m http.server 8000 --bind 127.0.0.1 --directory dist` to explore the result at [localhost:8000](http://127.0.0.1:8000/).

The workflow checks public agency releases and uploads a 14-day download artifact. The checked-in data and deployed site change only when a maintainer publishes a refreshed release. If a provider is unavailable from GitHub's runner, inspect the failed acquisition step and retry or use the workstation.

[Public source and data](https://github.com/linkbag/civic-atlas) · [GitHub manual workflow instructions](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
