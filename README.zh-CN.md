# Civic Atlas 美国公共数据观察站

[打开中文网站](https://linkbag.github.io/civic-atlas/?lang=zh-CN) · [English](README.md) · [下载数据](https://github.com/linkbag/civic-atlas/releases/tag/data-8abd6c07d5ab3300ac35)

Civic Atlas 汇集美国全国、50 个州、哥伦比亚特区和 358 个主要普查地的公开数据。城市按 2025 年美国社区调查（ACS）人口至少 10 万选取。纽约市、洛杉矶、芝加哥、休斯敦、旧金山、西雅图、波士顿和费城均有独立档案。

## 直接查看和分析

进入网站后，可在顶部随时切换 **English / 简体中文**。支持中英文地区名、部分常用别名和 FIPS 代码。可按州和来源查看覆盖情况，按共同年份比较地区，查看住房许可、地方财政、经济产出等研究简报，并导出 CSV。译名用于检索和显示，原始机构名称、数据定义、地理代码和来源链接可供核对。CSV 的列名与代码在两种界面语言下相同。

## 手动采集，无需 AI

安装 Python 3.11 或更新版本，下载并解压仓库。Windows 用户可双击 **Start Civic Atlas.cmd** 启动无 AI 工作站。在 **数据来源与覆盖** 页面点击 **从官方来源刷新**，采集器将连接官方来源、校验数据，在新快照完整后更新本机版本。已有快照可直接分析。

使用命令行时，在项目目录运行以下命令。若使用 Windows 的 Python 启动器，可将 `python` 替换为 `py -3`。

```sh
python -m pip install -r requirements.txt
python serve.py --no-ai --open
```

也可直接运行 `python pipeline/release.py` 采集数据。公开网站展示已发布的快照。需要在云端自行采集时，可在自己的 GitHub 复刻仓库手动运行 **Refresh public data** 工作流，下载它产生的快照。详细步骤和本地缓存重放方式见[手动采集指南](docs/MANUAL.zh-CN.md)。

## 数据范围

当前快照 `8abd6c07d5ab3300ac35` 包含 139 项年度指标、174,170 条有数值的年度观测，以及 4 项月度或季度指标、38,676 条有数值的月度或季度观测。每个指标保留原始观测期、单位及可用的数据说明。空白表示该来源与口径下缺少观测值。ACS 估计附带可用的误差幅度，CDC PLACES 数据保留模型置信区间。

当前及历史快照均位于 [dist/data](dist/data)。当前版本由 [current.json](dist/data/current.json) 指定，版本目录中的 `manifest.json` 记录数据文件的 SHA-256。[覆盖明细 CSV](coverage-by-geography.csv) · [来源与署名](DATA-SOURCES.md) · [审计报告](AUDIT.md)
