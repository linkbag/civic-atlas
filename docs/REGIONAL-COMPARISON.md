# Compare regions · 地区比较

Open **Compare regions** in the workspace selector. Start with an example or search by English name, Chinese name or state abbreviation. Add up to eight regions from either country. Region chips identify each jurisdiction. A U.S. or China profile can start a comparison with its current indicator. **Compare this result** in Formula Studio brings the expression and selected regions into the same view.

在顶部工作区菜单选择 **地区比较**，使用示例或搜索中英文地区名、州缩写。最多可选八个地区。地区标签标明国家与辖区层级。也可从中美地区概况或公式工作台的计算结果进入比较。

| Question | View |
| --- | --- |
| How do two cities’ population levels change over time? | Select **Overlay** with resident population and reported values. Each line has its own colour and dash pattern. |
| How do several provinces differ? | Select **Side by side**. Compatible series share both time and value axes. Automatic view uses separate panels for five or more populated series. |
| How fast did each region grow relative to its starting point? | Choose **Index · base = 100** and a common base year. An index of 110 means the displayed series is 10% above its own base-year value. |
| What value did the source report in a particular year? | Choose **Data table** or **Inspect year**. Select a value to see its source observations, reporting boundary, applicable uncertainty and missing-value explanation. |
| How can I reproduce this comparison? | Copy the view link or download the CSV. The CSV contains raw and displayed values, source units, release identifiers, evidence and the index base. Imported browser inputs require their original data on the receiving device. |

## Reading the axes

The overlaid view uses one value axis. Side-by-side plots share the same calendar bounds. They use the same value scale when the measures permit a shared axis. Incompatible levels appear with their original units and individually labeled scales. This follows the Office for National Statistics’ small-multiple guidance. [ONS small multiple charts](https://service-manual.ons.gov.uk/data-visualisation/chart-types/small-multiple-charts) · [ONS axes and gridlines](https://service-manual.ons.gov.uk/data-visualisation/guidance/axes-and-gridlines)

U.S. Census places, Chinese prefecture-level cities and province-level municipalities have different boundaries. A state or province can contain a selected city. The panel identifies mixed levels and displays source jurisdiction detail on inspection. A comparison of San Francisco and California describes a city and the state containing it. The two population totals overlap. OECD functional urban areas include commuting zones and can differ from these administrative units. [OECD city and functional urban area definitions](https://www.oecd.org/en/data/datasets/oecd-definition-of-cities-and-functional-urban-areas.html)

Index values use `100 × value in year / value in the shared base year`. The base must contain a finite positive value in every selected region. Local-currency nominal GDP can be indexed across countries. These trajectories reflect inflation and each jurisdiction’s own currency. The underlying monetary levels remain in their original units. The view aligns annual reporting labels and draws breaks at missing years. **Only years with all values** restricts the output to years with numeric results in every selected jurisdiction. [BLS guide to index numbers and percent changes](https://www.bls.gov/eci/factsheets/understanding-index-numbers-and-percent-changes-factsheet.htm)

**读图。** 少量同口径序列可叠加，较多地区可选择并排图查看。并排图对齐时间轴，指标可比时也统一纵轴。不同币种的现价 GDP 原值分别使用本地单位，也可选所有地区都有正值的共同基年计算指数。指数 110 表示该地区的数值比基年高 10%。现价 GDP 的变化包含通胀影响。

**辖区和缺失值。** 省级直辖市、地级市、美国普查地和通勤都市圈的边界可能不同。比较城市与其所属州或省时，两者人口存在包含关系。空缺年份保留为空白，折线在缺口处断开。“仅各地都有数值的年份”只显示所有所选地区均有数值的年份。点选表格、曲线数据点或年份读数可核对来源。
