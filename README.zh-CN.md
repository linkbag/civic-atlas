# Civic Atlas / 经纬观测 · 中美区域数据观察站

[打开中文网站](https://linkbag.github.io/civic-atlas/?lang=zh-CN) · [English](README.md) · [下载数据](https://github.com/linkbag/civic-atlas/releases/latest)

通过顶部菜单切换美国、中国和公式工作台。美国目录覆盖全国、50 个州、哥伦比亚特区和 358 个主要普查地。中国目录有 173 个地区名称，其中 79 个为目标省市，其余包括补充及历史统计地区。可查看各来源的原始统计期间、单位、口径与缺口。[数据范围与版本](docs/WORLD-DATA.md)

打开 **地区比较**，可将最多八个中美地区的年度曲线叠加，也可切换为并排图或逐年数据表。点击数值查看原始观测及来源。具有共同正值基年的指标可使用指数比较趋势。私有助手支持 14 家模型服务商。[打开地区比较](https://linkbag.github.io/civic-atlas/?lang=zh-CN#regions) · [图表与统计口径](docs/REGIONAL-COMPARISON.md) · [模型配置](docs/MODEL-PROVIDERS.md)

**公式工作台**支持同时选择最多八个地区。点击**新建公式**，搜索并选择**现价地区生产总值**，点 **÷**，再选**常住人口**，即可计算人均 GDP。点击公式中的指标或运算符可替换该项。通过**函数**可添加移动平均等运算，也可在**文本**模式中直接编辑表达式。点击结果即可逐项查看来源。支持导入有来源的年度 CSV、保存自定义指标及导出带依据的结果。对于币种、价格基期或行政层级不匹配的序列，工作台会说明差异并分别绘图。[跨国比较口径](docs/CROSS-COUNTRY.md)

## 直接查看和分析

[公式说明与用例](docs/FORMULA-STUDIO.md) · [中美统一版验收记录](docs/UNIFIED-ACCEPTANCE.md) · [交互、采集与 Copilot 实测记录（英文）](docs/INTERACTION-AUDIT.md)

进入网站后，可在顶部随时切换 **English / 简体中文**。支持中英文地区名、部分常用别名和 FIPS 代码。可按州和来源查看覆盖情况，按共同年份比较地区，查看住房许可、地方财政、经济产出等研究简报，并导出 CSV。译名用于检索和显示，原始机构名称、数据定义、地理代码和来源链接可供核对。CSV 的列名与代码在两种界面语言下相同。

## 手动采集，无需 AI

首次安装中国采集器，在本仓库目录运行 `py -3.12 ops/install_jingwei.py`（Windows）或 `python3.12 ops/install_jingwei.py`（macOS / Linux）。需要 Git 和 Python 3.12。安装完成后重启工作站。[安装与来源校验](docs/WORLD-DATA.md)

安装 Python 3.11 或更新版本，下载并解压仓库。Windows 用户可双击 **Start Civic Atlas.cmd** 启动无 AI 工作站。在 **数据来源与覆盖** 页面点击 **从官方来源刷新**，采集器将连接官方来源、校验数据，在新快照完整后更新本机版本。已有快照可直接分析。

中国数据采集需要本地经纬工作站。启动统一服务时用 `--jingwei-root PATH` 指定其目录，然后在 **中国来源与采集** 中打开本地控制台运行采集，点击 **同步本机台账** 更新统一应用。在世界总览、美国、中国和公式工作台都可以打开图集助手，切换地区时会保留对话和草稿。私有助手可核对两国原始序列、按当前公式计算、保存指标和简报，并启动已配置的采集器。私有跨地区计算需要 Node.js 22 或更新版本。公开网站和无 AI 工作站均可手动操作。

使用命令行时，在项目目录运行以下命令。若使用 Windows 的 Python 启动器，可将 `python` 替换为 `py -3`。

```sh
python -m pip install -r requirements.txt
python serve.py --no-ai --open
```

也可直接运行 `python pipeline/release.py` 采集数据。公开网站展示已发布的快照。需要在云端自行采集时，可在自己的 GitHub 复刻仓库手动运行 **Refresh public data** 工作流，下载它产生的快照。详细步骤和本地缓存重放方式见[手动采集指南](docs/MANUAL.zh-CN.md)。

## 本机私有研究助手

双击 **Start Private Copilot.cmd** 即可使用中文或英文提问，查阅来源、导入经核验的人口普查数据、保存简报及修订历史。密钥由本机服务从外部文件读取。问题和所选证据会发送给选定的服务商，研究记录保存在本机。也可使用命令行手动导入并查看数据。 [配置及操作示例](COPILOT.md)

## 数据范围

当前快照 `155b147c0ef722554f1f` 包含 139 项年度指标、174,170 条有数值的年度观测，以及 4 项月度或季度指标、38,872 条有数值的月度或季度观测。每个指标保留原始观测期、单位及可用的数据说明。空白表示该来源与口径下缺少观测值。ACS 估计附带可用的误差幅度，CDC PLACES 数据保留模型置信区间。

当前及历史快照均位于 [dist/data](dist/data)。当前版本由 [current.json](dist/data/current.json) 指定，版本目录中的 `manifest.json` 记录数据文件的 SHA-256。[覆盖明细 CSV](coverage-by-geography.csv) · [来源与署名](DATA-SOURCES.md) · [审计报告](AUDIT.md)
