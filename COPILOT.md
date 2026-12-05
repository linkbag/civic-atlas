# Atlas Copilot

Select a private vendor and model from any workspace. [Provider setup · 模型服务配置](docs/MODEL-PROVIDERS.md)

## Work on a named project

Open **Research projects** and choose **Create with Copilot** on the private workstation. In the assistant panel, **Target project → New research project** opens the same creation workflow from a region or a formula. The example prompts fill the request for you to review before sending. You can also create an empty project and enter its question and notes yourself.

1. Ask “Create a project called Pacific regions and add 2022 population for California and Guangdong.” Open the saved project from the action receipt. Each indicator has its region, period, unit, source links, snapshot identifiers and a link to Formula Studio.
2. From an existing project, use **Suggest an edit** for a field-by-field proposal. **Apply proposal** saves the change. **Discard proposal** closes it. **Update with Copilot** gives that turn direct access to save the requested changes. **Read only** lets you ask questions about the saved record.
3. Keep the project selected in the assistant while moving between the U.S., China, Compare regions and Formula Studio. You can attach the current chart settings manually with **Add to project**. A project can hold 24 indicators and a calculation can cover eight regions.
4. Reopen **Changes** to inspect the before and after values or undo the latest edit. If another tab saved a newer revision, the app preserves it. A stale text draft remains available to copy before choosing **Use saved version**. **Stop** ends a running turn and its completed actions remain visible.

The selected AI provider receives the question and the saved project fields and indicator previews it reads. The workstation stores projects and their revision history in its local SQLite database. Its official-data acquisition and manual project editor run with **Start Civic Atlas.cmd** or `--no-ai`.

GitHub Pages and the private hosted Site save manual projects in the browser for that site. Open **Move this project between workspaces → Download project recipe**, then **Research projects → Import project recipe** on the workstation. Import creates a separate project and recalculates the indicator definitions against the available atlas. Reimport any required custom series into the destination first. Clearing browser site data removes that browser’s project copies.

## 使用研究项目

在私有工作站进入**研究项目**，选择**用助手创建项目**。例如，“创建一个名为太平洋地区的项目，添加加州与广东 2022 年的人口，并保留来源”。也可以先手动创建项目，再选**建议更改**查看逐项差异，或选**使用助手更新**直接保存。**只读**可核对现有内容。所选服务商会收到你提交的问题，以及助手读取的项目字段与指标预览。切换中美视图、地区比较或公式工作台时，可继续操作同一个目标项目。

通过**更改记录**可应用或放弃提案，也可撤销最近一次编辑。手动添加指标和数据采集无需模型或密钥。网页版项目保存在当前浏览器，工作站项目保存在本地数据库。通过**在工作区之间移转此项目 → 下载项目配方**导出，再在目标工作站**研究项目 → 导入项目配方**。导入会保留研究问题、笔记和定义，并使用目标工作区的数据重新计算数值。

## Working across regions

Open **Atlas Copilot** in the header or **Ask Copilot** in Formula Studio. Use the workspace chooser in the panel to move between China, the U.S., World and Studio. Returning to the panel preserves the conversation and your unsent question. Source receipts link to native profiles or the calculated indicator.

| Mode | Actions |
| --- | --- |
| Evidence search | Find regions, indicators and source agencies in either language. Type a formula such as `gdp / population for California and Guangdong in 2022`, or ask to run the current Studio formula. |
| On-device AI | Select relevant catalog inputs using an available browser model or local Ollama. Evidence and arithmetic come from the atlas. |
| Private AI, read only | Inspect the active view, read source observations in both countries, check coverage, calculate indicators, and review saved research and collection status. |
| Private AI, update workspace | Save calculations backed by a numeric result, save or revise sourced briefs, import verified Census observations, start the U.S. collector or a named Jingwei collector, and synchronize a configured China ledger. |

Private updates carry a server-side receipt. Open **Saved indicators** in Studio to reopen a saved private formula. Updating its name/version record requires reading the current version. Browser CSV inputs stay local by default. The per-turn checkbox permits selected regional rows to be used for private analysis and their evidence to be processed by the selected provider. Reopening a formula using those inputs on another device requires importing its source series there.

## Xiaomi MiMo configuration example

On Windows, open **Start Private Copilot.cmd**. The launcher opens the unified atlas on loopback, starting at port 8879. Use **Atlas Copilot** from any workspace. Install Node.js 22 or newer alongside Python for private regional lookups and calculations. Choose English or 简体中文 in the top bar. Set the external key-file path before the first private launch.

```powershell
$env:CIVIC_ATLAS_MIMO_KEY_FILE = 'C:\private\mimo-key.txt'
py -3.13 serve.py --mimo --port 8879 --open
```

The file contains the single Xiaomi API key. The Python server reads it and calls Xiaomi's HTTPS API using the default model `mimo-v2.6-pro`. Optional arguments are `--mimo-key-file PATH`, `--mimo-model MODEL` and `--private-dir DIRECTORY`. A machine-specific alternative to the environment variable is a `keyFile` path in `.work/mimo-settings.json`. Keep both the credential and the private data directory outside `dist/`. The browser receives neither the key nor its location. Xiaomi processes the question, the active view, recent questions and tool receipts from the selected conversation, and the source evidence needed for the request. Your Xiaomi account's usage charges apply. [Xiaomi MiMo API](https://mimo.mi.com/docs/en-US/api/chat/openai-api)

| In Private research | What the workstation does |
| --- | --- |
| **Research only** | Finds places and indicators, reads dated values and uncertainty, searches official ACS table definitions, checks a running collection, and audits the snapshot. |
| **Update workspace** | Adds or revises source-verified ACS observations, saves a cited brief, or revises an existing brief. A request for a full atlas refresh starts the same official-source collector used by the manual workstation. |
| **Saved briefs** | Opens a versioned brief with its evidence, source links and earlier revisions. |
| **Imported indicators** | Opens the indicator in the usual geography charts, comparisons and CSV exports. Choose **Export all observations** for the complete series with underlying file and definition checksums. Expand **Private acquisition receipts** for files, checksums and retrieval dates. |
| **Search without AI** | Searches the bundled evidence on this device. |

### Try it

1. In **Research only**, ask “What did Boston spend on general-fund debt service in FY2025? Cite the Massachusetts report.” The **Review observations** entry shows the actual period and amount.
2. In **Update workspace**, ask “Add the 2024 and 2025 ACS counts of households without a vehicle for Seattle and Boston.” The **Save verified data** receipt reports new, revised and identical rows.
3. Ask “Save a brief comparing those counts with their margins of error.” In the same conversation ask “Revise that brief to explain whether the year-to-year differences are distinguishable.” Open **Saved briefs** to read both versions.
4. To refresh the local snapshot, ask “Run a full official atlas refresh.” A later “Check the latest refresh and audit its release” retrieves the collector's finished result. Jobs continue if you close the browser tab while the server is running.

Direct private imports cover estimate lines in 30 vetted ACS 1-year tables from 2021 through the most recent edition in the current snapshot. Search by topic or exact variable. Use up to 12 named places, or request every state and DC, every large atlas place, or the entire atlas. Each import supports up to six editions. Each observation retains the official estimate and 90% margin where available, geography, unit, table and source edition. Source gaps stay blank. The official collector handles the other supported providers.

The local SQLite database and source archive live in `.work/private-research/`. Save receipts commit in the same transaction as the observations or brief revision. Repeated imports preserve identical rows. A failed or interrupted request exposes its completed actions in the conversation. A turn with no verified tool result is marked incomplete. The hosted edition serves the published snapshot. Publishing a new public snapshot is a separate operation.

### Private records without a model

Run these commands from the repository root to search table definitions, add verified observations, and open the local records viewer. This workflow uses the same source reader and save receipts as MiMo. A previously acquired file can be replayed with `--offline` before the subcommand.

```powershell
py -3.13 -m pipeline.private_import search 'vehicles available' --year 2025
py -3.13 -m pipeline.private_import import B08201_002 --geography place:2507000 place:5363000 --year 2024 2025
py -3.13 serve.py --private-view --port 8880 --open
```

The cohort names for the command line are `all_states`, `all_cities` and `all_geographies`. **Start Civic Atlas.cmd** opens the ordinary manual workstation and its official-source refresh controls. [Manual collection guide](docs/MANUAL.md)

## 小米 MiMo 配置示例

双击 **Start Private Copilot.cmd**，可在顶部切换简体中文。选择 **只读研究** 核对已发布指标、误差范围、数据缺口和来源。选择 **更新工作区** 导入官方 ACS 数据，或创建、修订带来源的简报。例如，可以要求“将 2024 和 2025 年波士顿和西雅图没有可用车辆的家庭户数导入我的私有图集”。工具会在取数后列出新增、修订及重复的观测数量。点击 **已导入指标** 查看图表、来源及 CSV。点击 **已保存简报** 查看引用数据和历史版本。

密钥由本机 Python 服务从外部文件读取。小米会收到本轮问题、所选会话的近期问题及操作凭据，并处理本轮所需的来源证据。模型调用费用以小米账号为准。数据文件、研究简报和操作历史存放在本机。无需模型时，可使用上方的命令行采集和本地查看器。 [手动操作指南](docs/MANUAL.zh-CN.md)

## Published-site evidence search

Open Atlas Copilot from a geography, indicator or comparison page. Evidence search uses the current snapshot, carries the selected geography and indicator into follow-up questions, and shows source records with period, unit and available uncertainty. Questions can also name another geography, request a specific year, compare places, rank states or cities, or ask about a gap.

### Optional device inference

After an evidence search, **Create AI evidence brief** asks an optional language model to select up to three complementary indicators from a bounded candidate list. The application validates each returned identifier and constructs the brief using the release itself. Dates, amounts, definitions and source links all come from the published records. The language model has read-only access through the prompt and cannot write observations or initiate refresh jobs.

| Environment | Model path |
| --- | --- |
| Local server with Ollama | The Python server connects to `127.0.0.1:11434` and requests structured output from a locally installed model. The default model tag is `qwen2.5:1.5b`. |
| Supported browser with Chrome built-in AI | The Prompt API runs model selection on the visitor's device. A browser-managed model download may be required. |
| Other supported WebGPU browsers | The optional action loads WebLLM 0.2.89 and a quantized Qwen2.5 0.5B model in a worker. First use downloads hundreds of megabytes. Model weights can be cached by the browser. |

Evidence search continues to function if inference is unavailable, interrupted or returns invalid indicator IDs. Browser model availability depends on the browser, device, available memory, storage and network access to the published model files. [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api) · [WebLLM](https://github.com/mlc-ai/web-llm) · [Ollama chat API](https://docs.ollama.com/api/chat)

### Using Ollama locally

```powershell
py -3.13 serve.py --port 8878
```

Open `http://127.0.0.1:8878/`. An alternate installed Ollama model can be selected via `--model MODEL_TAG`. The server only binds to loopback. Copilot POST requests require the same origin, the current release identifier, and a bounded list of known indicators. Model-generated prose and out-of-catalog identifiers are discarded.

With the live server, model, Chrome, and Python Playwright available, run the end-to-end Copilot checks.

```powershell
py -3.13 tests/copilot_smoke.py --url http://127.0.0.1:8878
```
