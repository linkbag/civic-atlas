# 手动采集和分析数据

[English](MANUAL.md)

Civic Atlas 随附已采集的数据和读取公开来源的 Python 采集器。打开网站即可查看现有数据。要获取新数据，本机或运行采集任务的服务器需要能够访问发布机构的网站。浏览、采集和分析均无需模型、AI 账号或 API 密钥。

还可手动检索 ACS 官方表格、选定变量、导入本地数据，并在本机查看器中核对观测值和导出 CSV。此流程无需模型或密钥。 [命令及示例](../COPILOT.md#private-records-without-a-model)

## 在网站中分析现有数据

1. 打开“覆盖范围”，选择州或输入城市名称。选择数据来源后，可以查看哪些地区有已发布的数值。
2. 打开地区详情，查看指标的历年走势。通过指标详情核对观测年份、不确定性、缺失说明及原始来源。可将地区数据导出为 CSV。
3. 在“地区对比”中选定同一指标、两个地区和观测年份。如果任一地区缺少该年数值，差值会留空。
4. 例如，在研究简报的城市财政页面选择波士顿和 2025 财年，即可查阅一般基金收入和偿债支出。页面会计算偿债支出占收入的比例，并提供财政报表链接。

公开网站展示已发布的快照。需要重新采集时，可以在本机运行采集器，也可以在具有写入权限的 GitHub 仓库中手动运行。

## 在本机采集

下载并解压仓库，或使用 Git 克隆。在 Windows 上安装 Python 后，可直接双击 `Start Civic Atlas.cmd`。首次启动会创建虚拟环境并安装采集依赖，默认关闭 AI。如果首次下载依赖失败，启动器仍会打开随附数据。联网后安装依赖即可采集更新。也可采用以下手动步骤。在包含 `serve.py` 的目录打开终端。需要 Python 3.11 或更高版本，以下示例使用 Python 3.13。

**Windows PowerShell**

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe serve.py --no-ai --open
```

**macOS 或 Linux**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python serve.py --no-ai --open
```

进入[本机工作站](http://127.0.0.1:8878/#sources)，打开数据来源页面，在“本机数据采集”中点击“从官方来源刷新”。采集器会检查官方数据库和下载文件，校验地区对应关系、财政勾稽关系及已有观测是否丢失。执行期间可以继续查看上次快照。如果有新版本，点击“载入更新后的快照”。如果数据没有变化，页面会更新最近完成时间。如遇失败，可从页面状态或 `.work/acquisition.log` 查看原因，处理后再次刷新。

`--no-ai` 会关闭本地模型和浏览器内的模型功能。采集、统计分析、图表和导出仍可使用。如果双击启动时默认端口已有其他服务，启动器会使用另一个本机端口并打开浏览器。也可以添加 `--port 8879` 启动独立实例。

## 使用命令行

以下命令使用虚拟环境内的 Python。Windows 用户请将 `.venv/bin/python` 替换为 `.\.venv\Scripts\python.exe`。

```sh
.venv/bin/python pipeline/release.py
.venv/bin/python ops/audit_snapshot.py --csv coverage-by-geography.csv
```

首次联网采集完成后，可用同一个 Python 执行 `pipeline/release.py --offline`，从已缓存的来源文件重建并校验结果。当前版本号位于 `dist/data/current.json`。在 `dist/data/releases/` 下对应的目录中，可以找到地区与指标目录、年度数据、按原始月份或季度发布的观测、来源凭证、修订明细和文件校验值。采集失败时仍会保留上一次成功发布的版本。

## 在 GitHub 上手动运行

1. 将公开仓库复刻到自己的 GitHub 账号，或使用自己有写入权限的副本。如 GitHub 提示，请在复刻仓库中启用 Actions。
2. 在 **Actions** 中选择 **Refresh public data**，点击 **Run workflow**，从默认分支运行。
   工作流默认勾选马萨诸塞州数据保留选项。若州政府的 Excel 当次无法下载，可沿用上次核验的市级财政数据，运行摘要会列出来源版本和原始取数时间。取消勾选即可要求本次必须取得州政府工作簿。财年、账目及地区范围仍需通过校验。
3. 成功完成后，在运行结果页面下载名称以 **civic-atlas-verified** 开头的文件包。包中有 `dist/` 目录下的应用和数据、地区覆盖表，以及 `downloads/` 中可直接分析的年度、月度和季度数据压缩包。解压运行结果后，执行 `python -m http.server 8000 --bind 127.0.0.1 --directory dist`，即可在[本机 8000 端口](http://127.0.0.1:8000/)查看结果。

工作流会重新采集公开数据，提供保留 14 天的结果文件包。仓库内的数据和已上线的网站由维护者发布更新。如数据发布机构临时无法从 GitHub 的服务器访问，可查看错误所在的采集步骤并重试，也可改用本机采集。

[公开代码和数据](https://github.com/linkbag/civic-atlas) · [GitHub 手动运行工作流说明](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
