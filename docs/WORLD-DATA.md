# Civic Atlas and Jingwei Macro data

The combined application opens separate U.S. and China regional directories and an analysis studio. The application and both public datasets run from a static HTTP server. The U.S. and China snapshots have independent release identities and retrieval dates. [Metric crosswalk and geographical boundaries](CROSS-COUNTRY.md)

## China public edition

The reviewed archive is from Jingwei Macro commit **bc9d5aa21ab49715c23a81b22c288c3099d9ee6c**. The ZIP SHA-256 is **f456aab8dc1f8c8112cf134d49a417fb1553ee345cfd42d933e7d55ea1bd3343**. It contains 184,366 source observations including 22,669 reported gaps, 519 distinct metric names, 864 combinations of metric, unit, category and reporting basis, and 1,146 source URLs. Each numeric source record counts once, including separate publishers reporting the same regional measure. The 173 names include 79 target regions and 94 supplemental or historical regions. The 2025 study tiers overlap provincial geography for four directly administered municipalities. [Reviewed dataset](https://github.com/linkbag/jingwei-macro/tree/bc9d5aa21ab49715c23a81b22c288c3099d9ee6c/datasets) · [Regional cohort classification](https://www.yicai.com/news/102638963.html)

The browser index is stored at *dist/world-data/china/index.json*. Each region points to a JSON file named by its SHA-256 under *geo/*. Each observation retains its original identifier, period, value, status, reporting basis, publisher, source link, raw-file SHA-256, retrieval time and older-snapshot flag. A source entry carries its original attribution, catalogue and applicable terms. Use the series ID when comparing regions. A metric name alone can refer to different currencies, geographic boundaries, populations or frequencies. Source values with an explicit discrepancy remain flagged. Historical names retain their original boundaries. Zeros, blanks and unpublished region–series pairs are distinct.

The reviewed distribution includes public aggregate facts. For National Bureau of Statistics data, **引自国家统计局网站（中国统计信息网）www.stats.gov.cn**. Hong Kong government and DATA.GOV.HK materials retain their respective provider credits. Taiwan open-data inputs and World Bank inputs carry source-specific attribution and terms. Original publications remain available from their publishers and through Jingwei's reviewed archive where redistribution is permitted. [Jingwei dataset credits, terms and restrictions](https://github.com/linkbag/jingwei-macro/blob/bc9d5aa21ab49715c23a81b22c288c3099d9ee6c/DATA-SOURCES.md) · [U.S. source credits](../DATA-SOURCES.md)

## Reproduce or refresh

Run the following from the Civic Atlas repository root using Python 3.11 or newer. Replace the example archive path with the local reviewed Jingwei ZIP.

```console
python -m pipeline.china_bridge /path/to/jingwei-macro/datasets/public-data.zip
python ops/export_world.py --check
python ops/audit_snapshot.py --release-dir dist/data
python ops/export_world.py --output-dir .work/world-downloads
```

The bridge checks the ZIP digest, reads the public-distribution marker, requires an approved rights record for every source row, and writes content-addressed regional files. The export check verifies the reviewed index digest, every referenced regional shard, U.S. release manifests and the static file inventory. For a new public Jingwei edition, confirm the upstream review and its independently obtained SHA-256, generate into an empty staging directory with **--out** and **--sha256**, reconcile values and source attributions to the upstream public database, then update the integrated China directory, reviewed digest constants, tests and release counts together. The manual U.S. refresh workflow checks newly acquired U.S. data alongside the currently reviewed China edition.

To generate a Pages directory, run **python ops/export_world.py --stage-pages .work/public-pages** with a new or empty destination. To use the combined ZIP offline, extract it and run **python -m http.server 8000 --bind 127.0.0.1 --directory dist** inside the extracted directory. The *tables/* folder contains the full native China observation table with source terms, both U.S. frequency tables and the U.S. geography coverage table. The outer **SHA256SUMS.txt** covers both the standalone U.S. data archive and the combined download.

Inside the combined download, resolve the `canonical_record` references in the U.S. CSV tables relative to the `dist/` folder. The public Pages workflow stages verified static files on each push to main. The manual refresh workflow produces a downloadable Actions artifact for review. To make a durable release available through the website's GitHub Releases link, attach both generated ZIP files and **SHA256SUMS.txt** to the release of the reviewed commit.

## Local China acquisition and synchronization

From a fresh Civic Atlas checkout, install Git and Python 3.12 and run **py -3.12 ops/install_jingwei.py** on Windows or **python3.12 ops/install_jingwei.py** on macOS or Linux. The command fetches the pinned public Jingwei commit, verifies the reviewed archive, installs the collectors' Python dependencies in an isolated environment and initializes the native ledger. The first installation needs network access and space for the public archive, Python libraries and extracted data. The included static regional explorer works immediately from the Civic Atlas checkout. Restart the workstation after setup and open **China → Collection console**.

The managed native installation lives in `.work/jingwei/`. Repeating setup preserves previous acquisitions. When `JINGWEI_ROOT` or a saved local setting selects an existing installation, setup uses its ledger in place. To select one explicitly, append **--existing PATH** to the setup command. To select the managed public installation again, unset any `JINGWEI_ROOT` override and append **--public**. The local configuration and ledger are excluded from Git and Pages.

Configure the unified server with **--jingwei-root PATH** pointing to the installed Jingwei application containing *data/macro.sqlite3*, or set **JINGWEI_ROOT**. The China console opens the installed native collector for the selected ledger. The console can acquire data without a model. Synchronize afterward to project the committed observations into the integrated browser and formula studio.

In manual mode, the workstation checks the native console's database identity, API version and disabled model status. If an AI-enabled native console is already running, the manual workstation opens a separate loopback port for the same ledger. Existing acquisition runs retain their native adapter locks.

The local backend calls **pipeline.china_bridge.sync_local(database, directory)**. It opens the ledger read-only, reads one consistent SQLite transaction including committed WAL records, then writes an immutable local release and replaces *current.json*. The directory is scoped to the ledger's path identity under *.work/world-china/*, outside the static site. Private snapshots retain source facts from the local acquisition ledger, including sources outside the public distribution. They capture no research chats, briefs, settings, request bodies or original document text. A failed synchronization keeps the previous complete snapshot selected. The next successful sync includes newly committed or corrected observations.

## 中文说明

首次从 Civic Atlas 仓库安装中国采集台，请先安装 Git 和 Python 3.12，Windows 运行 `py -3.12 ops/install_jingwei.py`，macOS 或 Linux 运行 `python3.12 ops/install_jingwei.py`。脚本会下载指定的公开经纬观测版本，校验数据包，配置独立环境并初始化本地台账。已有安装可追加 `--existing PATH` 接入，保留现有观测。重启统一工作站后即可打开中国采集控制台。内置公开快照可直接浏览。

中国公开版采用经纬观测已完成来源和再分发审核的数据包，共 184,366 条来源记录，包含 22,669 条原表缺值。共有 519 个指标名称；按指标、单位、主题和统计口径区分后形成 864 个系列。173 个地区中包括 79 个目标地区及 94 个补充或历史地区。直辖市的省级和城市身份共用同一份地区记录。

在中国地区目录查看原始年份、单位、统计口径和发布机构。在公式工作台比较前，请核对两地边界和指标定义。每条中国数据可追溯至公开来源、原件散列和上游观测编号。本地采集请打开配置好的经纬观测采集台，采集结束后同步至统一工作站。本地同步数据保存在本机私有目录。公开发布时使用经过审核的发行包及上方的校验命令。 [经纬观测来源与再分发说明](https://github.com/linkbag/jingwei-macro/blob/bc9d5aa21ab49715c23a81b22c288c3099d9ee6c/DATA-SOURCES.md)
