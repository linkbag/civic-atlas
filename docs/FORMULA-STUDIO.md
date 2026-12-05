# Formula Studio · 公式工作台

## English

Use **Calculation settings** beside the preview, or expand it on a phone. Filter inputs to annual values available in any or all selected regions. The year selector and the chart points identify the observations contributing to each estimate. **Trend** and **Table** switch views. **Copy view link** includes the expression, regions and period. An invalid edit keeps the previous preview visible and disables its export and save controls until the settings calculate successfully.

Open **Formula studio** in the unified atlas. Choose a template or select **New formula**. Search by the English or Chinese name, choose a measure, click **+**, **−**, **×** or **÷**, then choose the next measure. Click an existing term to replace it. The picker shows units and annual coverage across the selected regions, counting any year. **Functions** adds operations with editable arguments. **Text** opens the same expression for typing or pasting. Add up to eight regions, select the year range, and run the calculation. Click an output cell to inspect the input years, original sources, uncertainties when supplied, and the reason for a gap. **Save indicator** keeps the expression, regions and date range in this browser. A link to the calculated view carries these settings. Other browsers need their own copies of any user-supplied inputs. Under **Saved indicators**, use **Remove** beside the entry to delete that saved recipe.

| Expression | Interpretation |
| --- | --- |
| `gdp / population` | Output per resident, in the source currency and price basis. |
| `gdp / urban_area_km2` | Output per square kilometre of built-up land, where both inputs exist with suitable coverage. |
| `metro_km / urban_area_km2` | Rail kilometres per square kilometre. Check route versus track length and whether the service and land boundaries match. |
| `to_km(user_rail) / to_km2(user_area)` | Converts rail length to kilometres and the footprint to square kilometres before division. The resulting unit is 1/km. |
| `birth_rate - death_rate` | Natural increase per 1,000 residents when the two crude rates use the same population and period. |
| `births - deaths + net_migration` | Population change accounted for by births, deaths and net migration. The U.S. Census components use the year ending July 1. A published population difference can include a statistical residual or revisions. |
| `pct_change(population, 1)` | Percentage change from the preceding calendar year. |
| `permille(net_migration / population)` | Net migrants per 1,000 people. An available, signed net migration series and an appropriate denominator are required. |
| `moving_avg(birth_rate, 3)` | Mean of the current and two preceding years, using three reported rates. |
| `convolve(birth_rate, 0.5, 0.3, 0.2)` | Weighted sum of current, previous and second previous years. Weights are used literally. |
| `rolling_corr(lag(marriage_registrations / population, 1), birth_rate, 5)` | Pearson correlation across five paired years, comparing the preceding year's registered marriages per resident with the current year's birth rate. Inspect the local definition of a registered marriage and its denominator. |

Use `+`, `-`, `*`, `/`, parentheses, decimals and signed numeric constants. `lag(x,n)` reads the observation exactly *n* calendar years before the output year. `change(x,n)` subtracts it from the current value. `pct_change(x,n)` divides that difference by the earlier value and multiplies by 100. The default lag for these three functions is one year. `share`, `percent` and `permille` convert dimensionless rates. A count multiplied by a percentage or per-thousand rate uses the rate's fractional value.

Temporal functions require complete windows and use up to 50 annual positions per function. A zero convolution coefficient skips that position. A zero denominator, missing source observation, or constant correlation window produces a gap. Correlation requires three or more complete pairs. A lagged correlation describes association. Estimating a causal effect requires a separate study design.

**Comparing jurisdictions.** Select **Show common years only** to restrict the result to years with a calculated value in every selected region. Currency, price basis, source availability and geographic scope determine whether series can share a scale. A U.S. city proper and a Chinese prefecture-level city can have markedly different boundaries. Nominal GDP growth can be expressed in percent for both countries while still reflecting different inflation rates. The input definitions and sources are available below the table.

**Importing an annual series.** Open **Import your own data**. Choose the region ID from the lookup and download the CSV template, or paste CSV with the headers `region,year,value`. Supply a variable ID, display name, native unit, basis, definition and source. Use `none` for an inapplicable price basis. Individual rows may supply their own `definition`, `source`, `source_url` and `reason`. A blank numeric cell is missing; zero is a reported numeric value. An import can cover several regions. Additional non-overlapping years append to the same definition. The replacement option replaces the entire named input. Export the indicator's CSV to move or back it up.

**Exporting results.** The derived CSV records the expression, unit, comparison assessment and row evidence. The `source_scope` column identifies published records, private acquisitions, browser imports and mixed inputs. `releases` lists the published snapshots cited in that row. `input_origins_json` identifies the scope, unit and basis of each bound variable. `evidence_json` contains the underlying input values, years and supplied receipts. The derived results use point estimates. Sampling errors and intervals belong to the individual reported inputs.

On the private MiMo workstation, **Draft an indicator with MiMo** sends the question and selected catalog names and units to Xiaomi. The expression is evaluated locally against the selected geographies. Every manual workflow above works without a model.

**Physical unit conversions.** Use `to_km` and `to_miles` for lengths, and `to_km2` and `to_mi2` for areas. Inputs may use metres, kilometres, feet, miles, or their squared forms (for example `ft²`, `sq mi`, `square kilometers`). Convert each input before comparing or adding values in different scales. Evidence retains the original unit and value. One international mile is 1.609344 km and one international foot is 0.3048 m. Historical U.S. survey units require separate source-specific conversion. [NIST conversion factors](https://www.nist.gov/pml/us-surveyfoot/revised-unit-conversion-factors)

## 简体中文

桌面端在预览旁编辑计算设置，手机端可展开同一面板。可以筛选任一或所有所选地区有年度数值的指标，使用年份选择器、图上的数据点或表格核对原始数据。“复制视图链接”包含表达式、地区和年份。输入有误时保留上一次预览并标明状态，计算成功后恢复导出及保存。

在统一图集中打开**公式工作台**。可选择模板，或点击**新建公式**。按中英文名称检索并选择指标，点 **+**、**−**、**×** 或 **÷**，再选择下一个指标。点击已有指标或运算符即可替换。选择器显示单位以及各所选地区在任一年份是否有年度数据。点击**函数**可添加运算并调整参数，通过**文本**可输入或粘贴表达式。最多可选择八个地区，指定起止年份后运行计算。点击结果单元格可核对输入年份、来源、已发布的不确定性和缺失原因。**保存指标**会在当前浏览器中保存表达式、地区和年份范围。运行结果页的链接携带这些设置。在其他浏览器中使用自有数据时，还须导入相应 CSV。在**已保存指标**中，点击某项旁边的**移除**可删除该公式。

| 表达式 | 用途 |
| --- | --- |
| `gdp / population` | 人均地区生产总值，保留来源币种和价格基准。 |
| `gdp / urban_area_km2` | 单位建成区面积产出。须核对经济产出和面积的覆盖范围。 |
| `metro_km / urban_area_km2` | 单位建成区面积的轨道长度。核对运营线路长度、轨道长度及服务区边界。 |
| `to_km(user_rail) / to_km2(user_area)` | 先将轨道长度换算成公里、覆盖面积换算成平方公里，再计算密度。结果单位为 1/km。 |
| `births - deaths + net_migration` | 出生、死亡和净迁移共同解释的人口变动量。美国普查局人口变动分项采用截至 7 月 1 日的年度。人口总量之差还可能包括统计残差和修订。 |
| `birth_rate - death_rate` | 出生率和死亡率采用同一分母及观测期时，得到每千人的自然增长数。 |
| `pct_change(population, 1)` | 相对上一个日历年的百分比变化。 |
| `permille(net_migration / population)` | 每千人净迁移量，需要有正负方向的净迁移数据及适当的人口分母。 |
| `moving_avg(birth_rate, 3)` | 当年及前两年的出生率均值，各年须有观测。 |
| `convolve(birth_rate, 0.5, 0.3, 0.2)` | 将当年、上一年及上两年的出生率分别乘给定权重并求和。 |
| `rolling_corr(lag(marriage_registrations / population, 1), birth_rate, 5)` | 在五组配对年度中，检验上一年按人口计算的婚姻登记强度与当年出生率的相关性。须核对婚姻登记口径与人口分母。 |

支持 `+`、`-`、`*`、`/`、括号、小数和带符号常数。`lag(x,n)` 取恰好 n 个日历年前的数值。`change(x,n)` 计算与该年相比的差值，`pct_change(x,n)` 用差值除以该年的数值后乘以 100。这三个函数默认滞后一年。`share`、`percent`、`permille` 分别返回小数、百分比和千分比。人口等数量与百分比或千分比相乘时，引擎按小数计算。

每个时间函数最多使用 50 个年度位置。均值和相关系数要求窗口数据完整；卷积权重为零的位置可跳过。分母为零、所需年份缺失或相关窗口内序列没有变化时，结果留空。相关系数至少需要三组完整配对。滞后相关性衡量统计关联，因果效应需要单独的研究设计。

**地区比较。** 勾选**仅显示共同有值年份**，可仅保留所有所选地区均有计算结果的年份。是否共用坐标尺度取决于币种、价格基准、输入覆盖和地理层级。美国普查市与中国地级市的行政边界可能显著不同。两国名义 GDP 增速均可用百分比表示，但仍受各自的通胀率影响。表格下方可查阅输入口径和来源。

**自有数据。** 打开**导入自有数据**。使用地区标识查询框下载模板，或粘贴表头为 `region,year,value` 的 CSV。填写变量标识、名称、原始单位、基准、定义和来源；不适用价格基准时填 `none`。每条记录可单独提供 `definition`、`source`、`source_url` 和 `reason`。数值栏留空表示缺失，零保留为有效观测。同一导入文件可以覆盖多个地区。对已有变量，可追加不重复的地区和年份；若勾选替换，将替换该变量的全部观测。可导出原始输入 CSV 用于迁移和备份。

**结果导出。** CSV 包含公式、单位、比较判定及逐行证据。`source_scope` 标明发布快照、本机采集、浏览器导入或混合来源。`releases` 记录该行输入证据引用的发布版本。`input_origins_json` 列出各变量的来源类型、单位和基准。`evidence_json` 保留输入数值、年份和所附的来源记录。衍生指标使用点估计，原始误差或置信区间针对相应的来源观测。

在本机 MiMo 工作站中，**使用 MiMo 起草指标**会把问题及选取的变量名称和单位发送给小米。本机使用所选地区的数据计算表达式。上述手动工作流均可独立运行。

**长度和面积换算。** 长度使用 `to_km`、`to_miles`，面积使用 `to_km2`、`to_mi2`。输入可以采用米、公里、英尺、英里或相应面积单位（如 `ft²`、`sq mi`、`平方公里`）。比较或相加之前，可分别转换为同一单位。来源证据保留原始单位和数值。1 国际英里等于 1.609344 公里，1 国际英尺等于 0.3048 米。历史美国测量英尺等单位需按原始定义另行处理。[NIST 换算依据](https://www.nist.gov/pml/us-surveyfoot/revised-unit-conversion-factors)
