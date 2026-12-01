// Human-reviewed simplified Chinese definitions. Exact English keys keep translations
// tied to the agency wording that was reviewed when source definitions change.
const catalogText = [
  ["The main portion of Portland city located in Multnomah County issues the permits for the other portions in Clackamas and Washington Counties. Permit system also covers permits issued for the portion of the unincorporated area not covered by the Gresham and Troutdale offices.","波特兰市位于Multnomah县的主体也为该市位于Clackamas和Washington两县的部分发证。该许可体系还覆盖Gresham和Troutdale两处许可机构辖区之外的部分非建制地区。"],

  // acs
  ["Population","人口"],
  ["ACS total population estimate for residents within the published geography. Population controls and place boundaries may change across releases.","美国社区调查（ACS）估算该地区的常住人口。各版使用的人口控制总量及地方边界可能变化。"],
  ["Median age","年龄中位数"],
  ["Median age in years of all residents.","全体居民年龄的中位数，以岁计。"],
  ["Median household income","家庭收入中位数"],
  ["Median income in the prior 12 months among households. Each estimate is in its survey year's dollars. Trend differences include inflation.","以住户为单位统计过去12个月的收入中位数，按调查年份的美元计价。跨年变化包含通货膨胀影响。"],
  ["Per capita income","人均收入"],
  ["Aggregate income in the prior 12 months divided by the total population, in each survey year's dollars.","过去12个月的总收入除以总人口，按各调查年份的美元计价。"],
  ["Poverty rate","贫困率"],
  ["Residents whose income in the prior 12 months was below the federal poverty threshold, as a share of those for whom poverty status is determined.","在可以确定贫困状况的居民中，过去12个月收入低于联邦贫困线的比例。"],
  ["Deep poverty rate","深度贫困率"],
  ["Share of residents below half the federal poverty threshold, among those for whom poverty status is determined.","在可以确定贫困状况的居民中，收入低于联邦贫困线一半的比例。"],
  ["Unemployment rate (ACS)","失业率（ACS）"],
  ["Unemployed civilian residents aged 16 and over as a share of the civilian labor force, measured by the ACS.","美国社区调查中，16岁及以上非军人劳动力中失业者所占比例。"],
  ["Labor force participation (ACS)","劳动参与率（ACS）"],
  ["Residents aged 16 and over in the labor force, including the armed forces, as a share of all residents aged 16 and over.","16岁及以上居民中参加劳动力市场的人口比例，计入现役军人。"],
  ["Median owner-assessed home value","业主自估房价中位数"],
  ["Median owner-reported value of owner-occupied housing in survey-year dollars. This measures the occupied stock and does not measure transaction prices.","业主报告的自住房产价值中位数，按调查年份美元计价。衡量对象为有人自住的住房存量，实际成交价另行统计。"],
  ["Median monthly gross rent","月总租金中位数"],
  ["Monthly contract rent plus renter-paid utilities and fuels among renter-occupied units paying cash rent. In each survey year's dollars.","支付货币租金的租户每月承担的合同租金，以及自行支付的水电和燃料费之和的中位数，按调查年份美元计价。"],
  ["Median rent-to-income share","总租金占家庭收入比例中位数"],
  ["Median gross rent as a share of household income for renter-occupied units paying cash rent with a computed rent-to-income share.","在支付货币租金且可计算租金收入比的租户中，总租金占家庭收入比例的中位数。"],
  ["Monthly cost for mortgaged owners","有按揭业主的每月住房支出"],
  ["Median selected monthly owner costs for owner-occupied units with a mortgage, including mortgage payments, real estate taxes, insurance, utilities, and applicable fees. In each survey year's dollars.","有按揭的自住房每月业主支出中位数，包括按揭还款、房产税、保险、水电及适用费用，按调查年份美元计价。"],
  ["Owner cost-to-income share","业主住房支出占收入比例中位数"],
  ["Median selected monthly owner costs as a share of household income among owner-occupied homes with a mortgage.","有按揭的自住房中，每月业主住房支出占家庭收入比例的中位数。"],
  ["Housing units","住房单元数"],
  ["Total occupied and vacant housing units.","已入住和空置的住房单元总数。"],
  ["Housing vacancy rate","住房空置率"],
  ["Vacant units as a share of all housing units, including seasonal and other vacant units.","空置住房单元占全部住房单元的比例，含季节性空置和其他空置。"],
  ["Homeownership rate","住房自有率"],
  ["Owner-occupied housing units as a share of all occupied housing units.","业主自住单元占全部已入住房屋单元的比例。"],
  ["Uninsured population","无医保人口比例"],
  ["Share of the civilian noninstitutionalized population without health insurance, across all published age and sex groups.","在所有公布的年龄和性别组中，未住在监狱或护理机构等集体设施的非军人居民中未参加医疗保险者所占比例。"],
  ["Bachelor’s degree or higher","学士及以上学位人口比例"],
  ["Share of adults aged 25 and over with a bachelor's, graduate or professional degree.","25岁及以上人口中具有学士、研究生或专业学位的人口比例。"],
  ["Public transit commute share","公交通勤比例"],
  ["Share of workers aged 16 and over whose usual means of transportation to work was public transportation (excluding taxicabs).","16岁及以上就业者中，通常乘坐公共交通工具上班的比例，出租车除外。"],
  ["Workers working from home","居家工作比例"],
  ["Share of workers aged 16 and over who usually worked from home.","16岁及以上就业者中通常在家工作的比例。"],
  ["Households with broadband","订购宽带的家庭比例"],
  ["Households with any broadband subscription, including cellular data plans, as a share of all households.","订购任一宽带服务的住户占全部住户的比例，包含移动数据套餐。"],
  ["Households receiving SNAP","领取补充营养援助的家庭比例"],
  ["Households reporting receipt of food stamps or Supplemental Nutrition Assistance Program benefits in the past 12 months as a share of all households.","过去12个月内报告领过食品券或补充营养援助计划（SNAP）福利的住户占全部住户的比例。"],

  // pep
  ["Birth rate","出生率"],
  ["Births per 1,000 residents in the year ending July 1.","截至7月1日的一年内，每千名居民的出生人数。"],
  ["Death rate","死亡率"],
  ["Deaths per 1,000 residents in the year ending July 1. This crude rate depends on the age structure.","截至7月1日的一年内，每千名居民的死亡人数。这一粗死亡率受人口年龄结构影响。"],
  ["Births","出生人数"],
  ["Estimated births in the year ending July 1.","截至7月1日的一年内估计的出生人数。"],
  ["Deaths","死亡人数"],
  ["Estimated deaths in the year ending July 1.","截至7月1日的一年内估计的死亡人数。"],
  ["Natural population change","人口自然增减数"],
  ["Births less deaths in the year ending July 1.","截至7月1日的一年内，出生人数减去死亡人数。"],
  ["Net migration","净迁移人数"],
  ["Net domestic and international migration combined in the year ending July 1. Negative means net outmigration.","截至7月1日的一年内，美国国内与国际净迁移人数之和。负值表示净迁出。"],
  ["Net domestic migration","美国国内净迁移人数"],
  ["Arrivals from other U.S. areas less departures to other U.S. areas in the year ending July 1.","截至7月1日的一年内，从美国其他地区迁入的人数减去迁往美国其他地区的人数。"],
  ["Net international migration","国际净迁移人数"],
  ["Net international migration in the year ending July 1.","截至7月1日的一年内，通过国际迁移产生的人口净增减数。"],

  // bea-regional
  ["Real GDP","实际地区生产总值"],
  ["Inflation-adjusted production within the geography, in chained 2017 dollars. Chained-dollar estimates generally cannot be added across regions.","经通胀调整的地区产出，以2017年链式美元计价。不同地区的链式美元估计通常不能直接相加。"],
  ["Gross domestic product","地区生产总值"],
  ["Annual value of final goods and services produced within the geography in current dollars. Qualify comparisons over time for inflation.","地区内一年生产的最终商品和服务按当年价格计算的价值。跨年比较应考虑通胀。"],
  ["Real personal income per person","人均实际个人收入"],
  ["Annual personal income per resident, adjusted for regional price differences and national PCE inflation, in constant 2017 dollars.","以常住人口计算的人均年度个人收入，经地区价格差异和全国个人消费支出通胀调整，以2017年不变美元计价。"],
  ["Personal income per person","人均个人收入"],
  ["Total current-dollar personal income divided by midyear population. Includes earnings, transfers and income from assets.","以当年价格计算的个人总收入除以年中人口，包括劳动收入、转移收入和资产收入。"],
  ["Disposable income per person","人均可支配收入"],
  ["Annual personal income after personal current taxes divided by midyear population, in current dollars.","扣除个人当期税款后的年度个人收入除以年中人口，按当年美元计价。"],
  ["Consumer spending per person","人均消费支出"],
  ["Annual personal consumption expenditures divided by midyear population, in current dollars.","年度个人消费支出除以年中人口，按当年美元计价。"],
  ["Regional price deflator","地区价格平减指数"],
  ["BEA implicit regional price deflator. Multiplies the regional price parity by the U.S. PCE price index. Use annual percentage change as an indirect measure of regional inflation.","美国经济分析局（BEA）以地区价格平价乘以全国个人消费支出价格指数计算的隐含价格平减指数。其年度变化率可间接衡量地区通胀。"],
  ["Real GDP growth","实际地区生产总值增速"],
  ["Year-over-year percentage change in annual chained 2017-dollar GDP, calculated from BEA SASUMMARY line 1.","按2017年链式美元计算的年度实际地区生产总值同比增长率，由BEA的SASUMMARY表第1行计算。"],

  // bls-labor
  ["Unemployment rate","失业率"],
  ["Share of the civilian labor force age 16 and over that was unemployed. Annual average, residence basis, unadjusted. The 2025 average excludes October because the federal shutdown interrupted data collection. Compare 2025 with other years cautiously.","16岁及以上非军人劳动力中失业者所占比例。按居住地统计，取未经季节调整的年平均值。联邦政府停摆中断数据收集，2025年平均值剔除了10月，跨年比较应考虑这一缺口。"],
  ["Unemployed residents","失业人数"],
  ["Civilian residents age 16 and over unemployed and in the labor force. Annual average, residence basis, unadjusted. The 2025 average excludes October because the federal shutdown interrupted data collection. Compare 2025 with other years cautiously.","16岁及以上非军人居民中属于劳动力且失业的人数。按居住地统计，取未经季节调整的年平均值。联邦政府停摆中断数据收集，2025年平均值剔除了10月，跨年比较应考虑这一缺口。"],
  ["Employed residents","就业人数"],
  ["Civilian residents age 16 and over who were employed. Each worker is counted once by residence. Annual average, residence basis, unadjusted. The 2025 average excludes October because the federal shutdown interrupted data collection. Compare 2025 with other years cautiously.","16岁及以上就业的非军人居民人数，每人按居住地计一次。按居住地统计，取未经季节调整的年平均值。联邦政府停摆中断数据收集，2025年平均值剔除了10月，跨年比较应考虑这一缺口。"],
  ["Civilian labor force","非军人劳动力人数"],
  ["Civilian residents age 16 and over who were employed or unemployed. Annual average, residence basis, unadjusted. The 2025 average excludes October because the federal shutdown interrupted data collection. Compare 2025 with other years cautiously.","16岁及以上非军人居民中就业者和失业者的总人数。按居住地统计，取未经季节调整的年平均值。联邦政府停摆中断数据收集，2025年平均值剔除了10月，跨年比较应考虑这一缺口。"],
  ["Employment-to-population ratio","就业人口比率"],
  ["Share of the civilian noninstitutional population age 16 and over that was employed. Annual average, residence basis, unadjusted. The 2025 average excludes October because the federal shutdown interrupted data collection. Compare 2025 with other years cautiously.","16岁及以上、未住在监狱或护理机构等集体设施的非军人人口中，就业者所占比例。按居住地统计，取未经季节调整的年平均值。联邦政府停摆中断数据收集，2025年平均值剔除了10月，跨年比较应考虑这一缺口。"],
  ["Labor force participation","劳动参与率"],
  ["Share of the civilian noninstitutional population age 16 and over in the civilian labor force. Annual average, residence basis, unadjusted. The 2025 average excludes October because the federal shutdown interrupted data collection. Compare 2025 with other years cautiously.","16岁及以上、未住在监狱或护理机构等集体设施的非军人人口中，属于非军人劳动力的人口比例。按居住地统计，取未经季节调整的年平均值。联邦政府停摆中断数据收集，2025年平均值剔除了10月，跨年比较应考虑这一缺口。"],

  // fhfa-hpi
  ["House price index","房价指数"],
  ["Fourth-quarter purchase-only index, unadjusted, 1991 Q1 = 100. The repeat-sales index tracks single-family prices using eligible purchase mortgages acquired by Fannie Mae and Freddie Mac. Index levels describe change from the base, not typical sale prices or transaction counts.","采用未经季节调整的第四季度购房交易指数，1991年第一季度为100。该重复销售指数依据房利美与房地美收购的符合条件的购房抵押贷款追踪单户住宅价格变动。指数表示相对于基期的变化，成交价和成交量另有指标。"],
  ["House price growth","房价同比涨幅"],
  ["Fourth-quarter to fourth-quarter percentage change in the unadjusted purchase-only house price index. Fourth-quarter purchase-only index, unadjusted, 1991 Q1 = 100. The repeat-sales index tracks single-family prices using eligible purchase mortgages acquired by Fannie Mae and Freddie Mac. Index levels describe change from the base, not typical sale prices or transaction counts.","未经季节调整的购房交易房价指数，按第四季度与上年第四季度比较计算涨幅。采用未经季节调整的第四季度购房交易指数，1991年第一季度为100。该重复销售指数依据房利美与房地美收购的符合条件的购房抵押贷款追踪单户住宅价格变动。指数表示相对于基期的变化，成交价和成交量另有指标。"],

  // census_state_finance
  ["State general revenue","州政府一般收入"],
  ["Fiscal-year own-source general revenue plus intergovernmental receipts of the state government, in current dollars. Excludes insurance trusts, liquor stores and public utilities.","州政府财政年度的自有一般收入加政府间收入，按当年美元计价。保险信托、酒类专卖和公用事业不计入。"],
  ["Own-source general revenue","州政府自有一般收入"],
  ["Taxes, general charges and miscellaneous general revenue collected by the state government in the fiscal year. Excludes transfers received.","州政府财政年度内征收的税款、一般收费和其他一般收入，收到的转移支付除外。"],
  ["State tax revenue","州政府税收"],
  ["State-government tax collections in the fiscal year across all Census tax categories.","州政府财政年度内各类税款的征收总额，采用人口普查局税种分类。"],
  ["Intergovernmental revenue","州政府政府间收入"],
  ["State-government fiscal-year receipts from federal and local governments, including grants and reimbursements.","州政府财政年度内从联邦和地方政府收到的款项，包括补助与费用偿付。"],
  ["Federal transfers received","收到的联邦转移支付"],
  ["State-government fiscal-year intergovernmental revenue received from the federal government.","州政府财政年度内从联邦政府取得的政府间收入。"],
  ["Direct general expenditure","州政府直接一般支出"],
  ["State-government fiscal-year direct spending on general functions. Excludes intergovernmental payments, utilities, liquor stores and insurance trusts. FY2022 changed the treatment of social insurance contributions and capital purchases.","州政府财政年度内用于一般政府职能的直接支出，政府间支付、公用事业、酒类专卖和保险信托除外。2022财年调整了社会保险缴款和资本性购置的处理方式。"],
  ["State debt outstanding","州政府未偿债务"],
  ["Short- and long-term state-government debt outstanding at fiscal year end. Pension liabilities are outside this measure. From FY2022 the Census Bureau excludes conduit debt. Values across FY2021 and FY2022 have different coverage.","财政年末的州政府未偿短期和长期债务，养老金负债另计。自2022财年起，人口普查局剔除由政府代第三方发行的通道债务。2021和2022财年的统计范围不同。"],
  ["State interest expense","州政府利息支出"],
  ["Fiscal-year interest paid on general and utility debt of the state government. Principal repayments are excluded.","州政府财政年度内为一般债务及公用事业债务支付的利息，本金还款另计。"],
  ["Debt to own-source revenue","债务与自有一般收入之比"],
  ["Year-end state debt divided by same-year own-source general revenue, multiplied by 100. A stock-to-flow measure of scale. Debt maturity, restrictions, reserves and refinancing affect repayment capacity. From FY2022 the Census Bureau excludes conduit debt. Values across FY2021 and FY2022 have different coverage.","财政年末州政府债务除以同财年自有一般收入并乘以100。该指标将债务存量与年度收入比较。债务期限、资金使用限制、储备和再融资条件也影响偿付能力。自2022财年起，人口普查局剔除由政府代第三方发行的通道债务。2021和2022财年的统计范围不同。"],
  ["Interest to own-source revenue","利息与自有一般收入之比"],
  ["Annual interest on state debt divided by same-year own-source general revenue, multiplied by 100. This measures interest pressure. Principal repayments are outside the numerator.","州政府年度债务利息除以同财年自有一般收入并乘以100，用于衡量利息负担。分子仅包括利息。"],
  ["Federal share of general revenue","联邦转移支付占一般收入比例"],
  ["Federal transfers received divided by state general revenue in the same fiscal year, multiplied by 100. Program design and temporary federal aid influence changes.","州政府同一财年收到的联邦转移支付占其一般收入的百分比。项目设计与临时联邦援助均会影响结果。"],

  // nyc_ibo_history
  ["City tax revenue","纽约市税收"],
  ["NYC Independent Budget Office fiscal-year actuals, in current dollars. Total taxes collected by the city.","纽约市独立预算办公室（IBO）公布的财年实际数，按当年美元计价。市政府征收的税款总额。"],
  ["State categorical aid","纽约州专项援助"],
  ["NYC Independent Budget Office fiscal-year actuals, in current dollars. State grants earmarked for specific purposes.","纽约市独立预算办公室（IBO）公布的财年实际数，按当年美元计价。州政府拨付的指定用途补助。"],
  ["Federal categorical aid","联邦专项援助"],
  ["NYC Independent Budget Office fiscal-year actuals, in current dollars. Federal grants earmarked for specific purposes.","纽约市独立预算办公室（IBO）公布的财年实际数，按当年美元计价。联邦政府拨付的指定用途补助。"],
  ["City budget revenue","纽约市预算收入"],
  ["NYC Independent Budget Office fiscal-year actuals, in current dollars. Total city budget revenue.","纽约市独立预算办公室（IBO）公布的财年实际数，按当年美元计价。全市预算收入总额。"],
  ["City budget expenditure","纽约市预算支出"],
  ["NYC Independent Budget Office fiscal-year actuals, in current dollars. Citywide expenditure after deducting interfund agreements.","纽约市独立预算办公室（IBO）公布的财年实际数，按当年美元计价。扣除基金间协议款项后的全市支出。"],
  ["City debt outstanding","纽约市未偿债务"],
  ["NYC Independent Budget Office fiscal-year actuals, in current dollars. Fiscal year-end debt under IBO's definition, including TFA Building Aid Revenue Bonds. Water authority debt is reported separately.","纽约市独立预算办公室（IBO）公布的财年实际数，按当年美元计价。按纽约市独立预算办公室（IBO）口径计量的财政年末债务，含过渡融资管理局（TFA）的建筑援助收入债券。水务管理机构债务单列。"],
  ["Adjusted city debt service","调整后的纽约市还本付息额"],
  ["NYC Independent Budget Office fiscal-year actuals, in current dollars. Principal and interest attributed to the originally scheduled payment year, including TFA Building Aid Revenue Bonds and TSASC. Water authority debt service is reported separately.","纽约市独立预算办公室（IBO）公布的财年实际数，按当年美元计价。将本息归入原定偿还财年，含TFA建筑援助收入债券与TSASC相关债务。水务管理机构的还本付息另列。"],
  ["City debt service to tax revenue","纽约市还本付息额占税收比例"],
  ["IBO adjusted city debt service divided by actual city tax collections for the same fiscal year, multiplied by 100. A measure of budget pressure. Debt service includes principal and interest.","IBO调整后的纽约市还本付息额除以同财年实际市税收入并乘以100，用于衡量预算压力。还本付息额包含本金与利息。"],

  // cdc_nvss
  ["Registered resident births","登记活产儿数"],
  ["Final live births by mother's state of residence, calendar year.","按母亲居住州归属的日历年最终登记活产儿数。"],
  ["General fertility rate","一般生育率"],
  ["Final live births per 1,000 women aged 15–44 in the resident population, calendar year.","日历年中，每千名15至44岁常住女性的最终登记活产儿数。"],
  ["Infant mortality rate","婴儿死亡率"],
  ["Infant deaths before age one per 1,000 live births, by state of residence and calendar year. Small counts can produce unstable rates.","按居住州和日历年计算，每千名活产儿中未满一岁死亡的婴儿数。样本数较少时比率可能不稳定。"],
  ["Registered resident deaths","登记死亡人数"],
  ["Final all-cause resident deaths in the calendar year from CDC FastStats.","CDC FastStats公布的日历年常住人口全死因最终死亡人数。"],
  ["Crude death rate","粗死亡率"],
  ["All-cause deaths per 100,000 residents in the calendar year. Age structure affects comparisons.","日历年中每十万名居民的全死因死亡人数，跨地区比较受年龄结构影响。"],
  ["Age-adjusted death rate","年龄标化死亡率"],
  ["All-cause calendar-year mortality standardized to the 2000 U.S. population. Use to compare populations with different age structures.","以2000年美国人口为标准进行年龄调整的日历年全死因死亡率，可用于比较年龄结构不同的人群。"],

  // nyc_dof_sales
  ["House sales, one- to three-family","一至三户住宅成交量"],
  ["NYC Department of Finance annual citywide workbook, tax class 1. Includes only sales of one-, two- and three-family homes priced at $200,000 or above. Excludes apartments outside these classes. Medians are nominal and change with the mix of properties sold. The files do not separate new and existing homes. Counts sum the three citywide building classes and reconcile to all five boroughs.","纽约市财政局全市年度数据，采用税务第1类。纳入售价至少20万美元的一户、两户和三户住宅，该范围以外的公寓另计。成交价中位数按名义价格计算，受成交房产结构影响。原始资料未区分新房和二手房。汇总全市三个住宅类别的成交笔数，并与五区合计核对。"],
  ["One-family median sale price","一户住宅成交价中位数"],
  ["NYC Department of Finance annual citywide workbook, tax class 1. Includes only sales of one-, two- and three-family homes priced at $200,000 or above. Excludes apartments outside these classes. Medians are nominal and change with the mix of properties sold. The files do not separate new and existing homes. Published citywide median for this building class.","纽约市财政局全市年度数据，采用税务第1类。纳入售价至少20万美元的一户、两户和三户住宅，该范围以外的公寓另计。成交价中位数按名义价格计算，受成交房产结构影响。原始资料未区分新房和二手房。采用该建筑类别公布的全市成交价中位数。"],
  ["Two-family median sale price","两户住宅成交价中位数"],
  ["Three-family median sale price","三户住宅成交价中位数"],

  // census_trade
  ["Merchandise exports","货物出口额"],
  ["Total goods exports including re-exports, assigned to the state where the goods began their export journey. The origin of movement can differ from the production location. Current U.S. dollars, calendar year. Services are excluded.","含再出口在内的货物出口总额，按货物开始出口运输的州归属。起运州可能与生产地不同。按日历年统计，单位为当年美元，服务贸易另计。"],
  ["Manufactured goods exports","制成品出口额"],
  ["Domestic manufactured commodities assigned to the state of origin of movement. Foreign-origin re-exports are reported separately. Current U.S. dollars, calendar year. Services are excluded.","国内生产的制成品按出口起运州归属，原产外国的再出口货物单列。按日历年统计，单位为当年美元，服务贸易另计。"],
  ["Nonmanufactured goods exports","非制成品出口额"],
  ["Domestic nonmanufactured commodities, including farm, forestry and mineral products, scrap and used merchandise. The assigned state often contains the export port. Current U.S. dollars, calendar year. Services are excluded.","国内非制成品，包括农林矿产品、废料和二手货品。统计归属州常为出口口岸所在州。按日历年统计，单位为当年美元，服务贸易另计。"],
  ["Foreign-origin re-exports","外国原产货物再出口额"],
  ["Previously imported goods leaving the U.S. in substantially the same condition, assigned to the state of origin of movement. Current U.S. dollars, calendar year. Services are excluded.","先前进口、再以基本相同状态从美国出口的货物，按出口起运州归属。按日历年统计，单位为当年美元，服务贸易另计。"],
  ["Merchandise imports","货物进口额"],
  ["General imports of goods assigned to the U.S. state of destination at entry. This can differ from the place of final use or consumption. Current U.S. dollars, calendar year. Services are excluded.","按入境时申报的美国目的州归属的一般进口货物总额，该州可能与最终消费或使用地不同。按日历年统计，单位为当年美元，服务贸易另计。"],
  ["Manufactured goods imports","制成品进口额"],
  ["General imports classified as manufactured commodities and assigned to the state of destination. Current U.S. dollars, calendar year. Services are excluded.","归类为制成品的一般进口货物，按目的州归属。按日历年统计，单位为当年美元，服务贸易另计。"],
  ["Nonmanufactured goods imports","非制成品进口额"],
  ["General imports classified as nonmanufactured commodities and assigned to the state of destination. Current U.S. dollars, calendar year. Services are excluded.","归类为非制成品的一般进口货物，按目的州归属。按日历年统计，单位为当年美元，服务贸易另计。"],

  // census_bps
  ["Housing units authorized","获批住宅套数"],
  ["New privately owned housing units authorized in all four residential structure-size groups.","获准新建的私有住宅套数，覆盖四种按楼内套数划分的住宅建筑类别。"],
  ["Residential buildings authorized","获批住宅建筑栋数"],
  ["New privately owned residential buildings authorized. A building can contain multiple housing units.","获准新建的私有住宅建筑栋数，一栋楼可含多套住房。"],
  ["Authorized residential construction valuation","获批住宅建设估值"],
  ["Estimated value of the authorized structures as recorded on permits, in current dollars. Construction expenditure and sale prices are different measures.","按建筑许可证记录计算的获批住宅建筑估值，以当年美元计价。建设支出与房屋成交价另有指标。"],
  ["Units authorized in single-unit buildings","独户建筑获批住宅套数"],
  ["New housing units authorized in one-unit structures, including attached and detached single-family homes.","一户型建筑中获批的新建住房套数，包括连体与独立的单户住宅。"],
  ["Units authorized in two-unit buildings","两户建筑获批住宅套数"],
  ["New housing units authorized in two-unit residential structures.","两户型住宅建筑中获批的新建住房套数。"],
  ["Units authorized in 3–4 unit buildings","三至四户建筑获批住宅套数"],
  ["New housing units authorized in structures containing three or four housing units.","每栋含三或四套住房的住宅建筑中获批的新建住房套数。"],
  ["Units authorized in 5+ unit buildings","五户及以上建筑获批住宅套数"],
  ["New housing units authorized in structures containing at least five units.","每栋含至少五套住房的住宅建筑中获批的新建住房套数。"],
  ["Share authorized in 5+ unit buildings","五户及以上建筑获批套数占比"],
  ["Housing units authorized in structures with at least five units divided by all authorized housing units.","至少含五套住房的建筑中获批套数占全部获批住房套数的比例。"],
  ["Reported-only authorized housing units","据报获批住宅套数"],
  ["Authorized housing units in the Census reported-only columns, including administrative and equivalent sources. Excludes Census imputation for missing reports.","人口普查局已报告栏记录的获批住房套数，含行政记录及等效资料。对缺报项目的插补数另计。"],
  ["Reported share of authorized housing units","据报套数占估计获批套数比例"],
  ["Reported-only unit count divided by the estimate including imputation. This measures the share of estimated units represented by reported activity.","据报获批套数除以包含插补的估计总数，衡量估计总量中有报告资料支持的份额。"],

  // ca_sco_city_ftr
  ["Governmental fund revenue (CA cities)","政府性基金收入（加州城市）"],
  ["Total fiscal-year revenue of the reporting city's governmental funds before other financing sources.","填报城市政府性基金在该财年的收入总额，其他筹资来源另计。"],
  ["Governmental fund expenditures (CA cities)","政府性基金支出（加州城市）"],
  ["Total fiscal-year expenditures across governmental funds, including capital outlay and debt service.","财政年度内各政府性基金的支出总额，包括资本性支出和债务偿付。"],
  ["Governmental fund balance (CA cities)","政府性基金结余（加州城市）"],
  ["Reported ending balance across governmental funds. Restricted and committed amounts can limit available resources.","各政府性基金报告的期末结余。限定用途或已有拨用承诺可能影响可用金额。"],
  ["Governmental fund tax revenue (CA cities)","政府性基金税收（加州城市）"],
  ["General and functional tax revenues reported across city governmental funds.","市政府各政府性基金报告的一般税收和专项职能税收。"],
  ["State intergovernmental revenue (CA cities)","政府性基金州级收入（加州城市）"],
  ["State intergovernmental revenues classified by the State Controller in the city's governmental funds.","按加州审计长分类，市政府性基金从州政府取得的政府间收入。"],
  ["Federal intergovernmental revenue (CA cities)","政府性基金联邦收入（加州城市）"],
  ["Federal intergovernmental revenues classified by the State Controller in the city's governmental funds.","按加州审计长分类，市政府性基金从联邦政府取得的政府间收入。"],
  ["General obligation bonds outstanding (CA cities)","未偿一般责任债券（加州城市）"],
  ["Year-end principal of general obligation bonds assigned to governmental funds. The Controller's supplemental liabilities form draws on the end-of-year payable. Other bonds, loans and proprietary-fund debt are outside this measure.","政府性基金所属一般责任债券的年末未偿本金。审计长补充负债表采用年末应付额，其他债券、贷款和企业类基金债务另计。"],
  ["Governmental long-term debt form principal (CA cities)","政府性基金长期债务表应付本金（加州城市）"],
  ["Year-end principal payable summed across the governmental entries on the long-term debt form: general obligation, revenue and pension obligation bonds, certificates of participation and other agency debt. Loans, notes, leases and proprietary-fund debt have separate reporting forms. A city with no entries or an incomplete principal schedule has a blank.","汇总长期债务表中政府性项目的年末应付本金，包括一般责任债券、收益债券、养老金义务债券、参与凭证及其他机构债务。贷款、票据、租赁和企业类基金债务有各自报表。没有相关条目或本金明细不完整时留空。"],
  ["Long-term debt interest (CA cities)","长期债务利息（加州城市）"],
  ["Governmental fund interest payments on long-term debt. Combined short-term principal and interest are in a separate field. The detailed form changed its lease-principal categories in FY2022 and added separate lease and subscription financing payment lines in FY2025.","政府性基金为长期债务支付的利息，短期债务本息合计另列。2022财年调整了租赁本金分类，2025财年新增租赁和订阅融资付款的独立科目。"],
  ["Governmental fund debt service (CA cities)","政府性基金债务偿付额（加州城市）"],
  ["Reported current expenditures for debt service, including principal, interest and other debt-service charges. The detailed form changed its lease-principal categories in FY2022 and added separate lease and subscription financing payment lines in FY2025.","报告的当期债务偿付支出，含本金、利息及其他偿债费用。2022财年调整了租赁本金分类，2025财年新增租赁和订阅融资付款的独立科目。"],
  ["Debt service share of revenue (CA cities)","债务偿付额占收入比例（加州城市）"],
  ["Governmental fund debt-service expenditures divided by governmental fund revenue in the same fiscal year, times 100. The detailed form changed its lease-principal categories in FY2022 and added separate lease and subscription financing payment lines in FY2025.","同一财年的政府性基金债务偿付支出除以该类基金收入并乘以100。2022财年调整了租赁本金分类，2025财年新增租赁和订阅融资付款的独立科目。"],

  // ny_osc_city_afr
  ["City revenue (NY cities)","市政府收入（纽约州城市）"],
  ["Fiscal-year local revenues plus state and federal aid. Borrowing proceeds and other financing sources are excluded.","财政年度地方收入、州援助及联邦援助之和，举债所得及其他筹资来源另计。"],
  ["City expenditures (NY cities)","市政府支出（纽约州城市）"],
  ["Total fiscal-year expenditures in the Comptroller's City Level One report, excluding its separate other uses.","纽约州审计长城市一级汇总表中的财年支出总额，单独列示的其他资金用途另计。"],
  ["Local revenue (NY cities)","地方自有收入（纽约州城市）"],
  ["City local revenues, including taxes, charges, use and sale of property, and other local revenues.","城市地方收入，包括税收、收费、财产使用及出售所得和其他地方收入。"],
  ["State aid (NY cities)","州援助（纽约州城市）"],
  ["State aid reported by the city for the fiscal year in its Annual Financial Report.","城市在年度财务报告中列报的该财年州援助。"],
  ["Federal aid (NY cities)","联邦援助（纽约州城市）"],
  ["Federal aid reported by the city for the fiscal year in its Annual Financial Report.","城市在年度财务报告中列报的该财年联邦援助。"],
  ["City debt outstanding (NY cities)","市政府未偿债务（纽约州城市）"],
  ["Debt outstanding at the city's fiscal year end as reported in the Comptroller's City Level One file.","纽约州审计长城市一级汇总表记录的城市财政年末未偿债务。"],
  ["City debt service (NY cities)","市政府债务偿付额（纽约州城市）"],
  ["Fiscal-year debt-service expenditures reported in the city's Annual Financial Report.","城市在年度财务报告中列报的财年债务偿付支出。"],
  ["Debt service share of revenue (NY cities)","债务偿付额占收入比例（纽约州城市）"],
  ["City debt-service expenditures divided by same-year total revenues, times 100. Revenue excludes debt proceeds and other financing sources.","城市财年债务偿付支出除以同年总收入并乘以100。收入剔除举债所得及其他筹资来源。"],
  ["Debt to local revenue (NY cities)","债务与地方自有收入之比（纽约州城市）"],
  ["Year-end debt divided by annual local revenues, times 100. This stock-to-flow ratio measures the scale of debt. Maturity, reserves and restrictions affect repayment capacity.","财政年末债务除以年度地方自有收入并乘以100。该存量与流量之比衡量相对债务规模，期限、储备和资金使用限制也影响偿付能力。"],

  // ma_dls_schedule_a
  ["General fund revenue (MA cities)","一般基金收入（马萨诸塞州城市）"],
  ["DLS Schedule A total general fund inflows less transfers and other financing sources. Includes taxes, service charges, licenses and permits, intergovernmental receipts and other reported revenues.","地方服务司（DLS）附表A中的一般基金流入，扣除转入资金和其他筹资来源。包括税收、服务费、证照和许可收入、政府间收入及其他已报告收入。"],
  ["General fund expenditures (MA cities)","一般基金支出（马萨诸塞州城市）"],
  ["Reported general fund expenditures for the fiscal year across DLS functional categories, fixed costs, intergovernmental assessments, other expenditures and debt service.","财年内报告的一般基金支出，含DLS各职能类别支出、固定成本、政府间分摊款、其他支出与债务偿付。"],
  ["General fund taxes (MA cities)","一般基金税收（马萨诸塞州城市）"],
  ["Tax revenue in the general fund as reported on Schedule A.","附表A所列一般基金中的税收收入。"],
  ["State revenue in general fund (MA cities)","一般基金州级收入（马萨诸塞州城市）"],
  ["State revenue in the general fund as reported on Schedule A. Other fund receipts are outside the measure.","附表A列入一般基金的州级收入，其他基金收到的款项另计。"],
  ["Federal revenue in general fund (MA cities)","一般基金联邦收入（马萨诸塞州城市）"],
  ["Federal revenue in the general fund as reported on Schedule A. Grants recorded in other funds are outside the measure.","附表A列入一般基金的联邦收入，记入其他基金的补助另计。"],
  ["General fund debt service (MA cities)","一般基金债务偿付额（马萨诸塞州城市）"],
  ["Fiscal-year expenditures classified as general fund debt service on Schedule A.","附表A列入一般基金债务偿付项下的财年支出。"],
  ["Debt service share of general fund revenue (MA cities)","债务偿付额占一般基金收入比例（马萨诸塞州城市）"],
  ["General fund debt-service expenditures divided by same-year general fund revenues before transfers and other financing sources, times 100.","一般基金债务偿付支出除以同财年一般基金收入并乘以100。该收入剔除转入资金和其他筹资来源。"],

  // cdc_places
  ["Current lack of health insurance among adults aged 18-64 years (age-adjusted)","18至64岁成年人无医保比例（年龄标化）"],
  ["Age-adjusted, model-based prevalence. The year is the source BRFSS survey year. This 2025 CDC edition uses 2020 Census geography. Estimates describe an area and are unsuitable for evaluating local interventions or year-to-year change.","经年龄标化的模型估计比例。年份指行为风险因素监测系统（BRFSS）的基础调查年份。CDC的2025版采用2020年人口普查地理边界。估计值描述当地整体状况，不宜用于评估地方干预效果或年度变化。"],
  ["High blood pressure among adults (age-adjusted)","成年人高血压患病率（年龄标化）"],
  ["Current asthma among adults (age-adjusted)","成年人现患哮喘比例（年龄标化）"],
  ["Coronary heart disease among adults (age-adjusted)","成年人冠心病患病率（年龄标化）"],
  ["Visits to doctor for routine checkup within the past year among adults (age-adjusted)","成年人过去一年接受常规体检比例（年龄标化）"],
  ["Colorectal cancer screening among adults aged 45–75 years (age-adjusted)","45至75岁成年人接受结直肠癌筛查比例（年龄标化）"],
  ["Current cigarette smoking among adults (age-adjusted)","成年人当前吸烟比例（年龄标化）"],
  ["Visited dentist or dental clinic in the past year among adults (age-adjusted)","成年人过去一年看牙医或到牙科诊所就诊比例（年龄标化）"],
  ["Diagnosed diabetes among adults (age-adjusted)","成年人确诊糖尿病比例（年龄标化）"],
  ["Any disability among adults (age-adjusted)","成年人有任一残障的比例（年龄标化）"],
  ["Food insecurity in the past 12 months among adults (age-adjusted)","成年人过去12个月面临食物保障不足的比例（年龄标化）"],
  ["Fair or poor self-rated health status among adults (age-adjusted)","成年人自评健康状况一般或较差的比例（年龄标化）"],
  ["Housing insecurity in the past 12 months among adults (age-adjusted)","成年人过去12个月面临住房不稳定的比例（年龄标化）"],
  ["Lack of reliable transportation in the past 12 months among adults (age-adjusted)","成年人过去12个月缺乏可靠交通工具的比例（年龄标化）"],
  ["No leisure-time physical activity among adults (age-adjusted)","成年人闲暇时不进行体育活动的比例（年龄标化）"],
  ["Frequent mental distress among adults (age-adjusted)","成年人频繁出现心理困扰的比例（年龄标化）"],
  ["Mobility disability among adults (age-adjusted)","成年人有行动障碍的比例（年龄标化）"],
  ["Obesity among adults (age-adjusted)","成年人肥胖率（年龄标化）"],
  ["Frequent physical distress among adults (age-adjusted)","成年人频繁出现身体不适的比例（年龄标化）"],
  ["Short sleep duration among adults (age-adjusted)","成年人睡眠时长不足比例（年龄标化）"],

  // Source programs
  ["American Community Survey","美国社区调查（ACS）"],
  ["Standard annual ACS 1-year detailed estimates, 2018–2025. The 2020 standard release is unavailable. Income and housing dollar amounts use each survey year's dollars.","2018至2025年的ACS标准一年期详细估计。2020年未发布标准版。收入与住房金额均按各调查年份美元计价。"],
  ["Population Estimates Program","人口估计项目（PEP）"],
  ["State components of population change, Vintage 2025. Each observation covers the 12 months ending July 1. The partial April–July 2020 interval is excluded.","2025版各州人口变动分项估计。每期覆盖截至7月1日的12个月，未纳入2020年4至7月的不完整时段。"],
  ["Bureau of Economic Analysis","美国经济分析局（BEA）"],
  ["Regional economic accounts, annual SASUMMARY. Release dated September 30, 2026. Unpublished source cells remain blank.","地区经济账户年度汇总表SASUMMARY，发布日期为2026年9月30日。来源中未公布的单元格保留为空值。"],
  ["Bureau of Labor Statistics","美国劳工统计局（BLS）"],
  ["Local Area Unemployment Statistics state and exact whole-place series. National figures use the Current Population Survey. Missing latest-year bulk observations for the 25 largest cohort places are checked against the official BLS API. Annual average, residence basis, unadjusted. The 2025 average excludes October because the federal shutdown interrupted data collection. Compare 2025 with other years cautiously.","地方失业统计（LAUS）覆盖州及边界吻合的完整城市，国家数据取自现行人口调查（CPS）。若最大25个入选地点的最新批量文件缺值，则与BLS官方接口核对。按居住地统计，取未经季节调整的年平均值。联邦政府停摆中断数据收集，2025年平均值剔除了10月，跨年比较应考虑这一缺口。"],
  ["Federal Housing Finance Agency","美国联邦住房金融局（FHFA）"],
  ["Purchase-only HPI for states, DC and the United States. Source file through 2026 Q3. Annual observations use Q4.","美国、各州和哥伦比亚特区的购房交易房价指数。来源文件截至2026年第三季度，年度观测采用第四季度值。"],
  ["Census Bureau · Government Finances","美国人口普查局 · 政府财政"],
  ["Public-use state-government-level summaries for FY2017–2024. The U.S. series covers the 50 state governments. DC and municipal governments are outside this sector. Census reviews published aggregates. These reconstructions may contain nonsampling error and have not been reviewed by Census.","2017至2024财年公开的州政府汇总数据。美国合计覆盖50个州政府，哥伦比亚特区和市政府不在统计范围内。人口普查局审核其公布的汇总数，本工具据此重建的数值可能有非抽样误差，未经人口普查局审核。"],
  ["NYC Independent Budget Office","纽约市独立预算办公室（IBO）"],
  ["City-published historical budget actuals from IBO’s fiscal history workbooks. Revenue and spending begin in FY1980. Debt and adjusted debt service begin in FY2000. Expenditures exclude interfund agreements.","纽约市IBO财政历史工作簿公布的实际决算。收入和支出始于1980财年，债务及调整后还本付息额始于2000财年。支出已扣除基金间协议款项。"],
  ["CDC · National Vital Statistics System","美国疾控中心 · 全国人口动态统计系统（NVSS）"],
  ["Final calendar-year resident vital records. The maps include 2005 and annual observations from 2014. FastStats supplies all-cause mortality through 2024. National counts sum the states and DC. Census population-estimate components use a July-to-June interval and a different estimation process.","按日历年和居民居住地统计的最终登记数据。包含2005年及2014年起的年度地图数据。FastStats的全死因死亡数据截至2024年。全国数量为各州和哥伦比亚特区之和。人口普查局的人口估计项目采用7月至次年6月的期间和不同的估算方法。"],
  ["NYC Department of Finance","纽约市财政局"],
  ["NYC Department of Finance annual citywide workbook, tax class 1. Includes only sales of one-, two- and three-family homes priced at $200,000 or above. Excludes apartments outside these classes. Medians are nominal and change with the mix of properties sold. The files do not separate new and existing homes.","纽约市财政局全市年度数据，采用税务第1类。纳入售价至少20万美元的一户、两户和三户住宅，该范围以外的公寓另计。成交价中位数按名义价格计算，受成交房产结构影响。原始资料未区分新房和二手房。"],
  ["State Merchandise Trade","各州货物贸易"],
  ["Calendar-year exports by origin of movement and general imports by state of destination, from the archived December FT900 supplement exhibits 2 and 2a. Each year uses its December-release vintage. Later annual revisions can differ.","按日历年统计，出口归入起运州，一般进口归入目的州。使用各年12月归档的FT900补充报告表2及表2a。后续年度修订值可能不同。"],
  ["Building Permits Survey","建筑许可调查（BPS）"],
  ["Final annual estimates of residential authorizations. Estimated totals include Census imputation. Reported-only records permit a separate check on that contribution.","住宅建筑许可年度最终估计。估计总量包含对缺报数据的插补。仅据报告的系列可用于核对插补的影响。"],
  ["California State Controller · City Financial Transactions Reports","加州审计长 · 市政府财务交易报告"],
  ["City-submitted governmental fund financial reports in current dollars. Each filing indicates whether the city used audited financial statements. San Francisco is a consolidated city and county. Its governmental funds support both city and county functions.","城市提交的政府性基金财务报告，按当年美元计价。每份报表说明是否使用了经审计的财务资料。旧金山实行市县合一，其政府性基金兼顾市与县两级职能。"],
  ["New York State Comptroller · City Annual Financial Reports","纽约州审计长 · 市政府年度财务报告"],
  ["City Level One actuals from local government annual financial reports outside New York City. State and federal aid are separately reported. Debt proceeds are a financing source.","纽约市以外各城市地方政府年度财务报告的一级汇总决算。州与联邦援助分开列示，举债所得归为筹资来源。"],
  ["Massachusetts DLS · Schedule A General Fund","马萨诸塞州地方服务司 · 一般基金附表A"],
  ["General fund figures from the annual city and town financial return. Current-year data fill in as municipalities submit. All-zero general fund returns are unavailable. Other funds follow separate schedules.","一般基金数据取自市镇年度财务申报。当年数据随各地报送逐步补齐。一般基金整份申报全为零时，记为缺失。其他基金另表申报。"],
  ["CDC PLACES","美国疾控中心 PLACES"],

  // Methods, units and observation flags
  ["Economy","经济"],
  ["Public finance","公共财政"],
  ["Housing","住房"],
  ["Labor","劳动就业"],
  ["Health","健康"],
  ["Population","人口"],
  ["Trade","贸易"],
  ["USD","美元"],
  ["%","%"],
  ["units","套"],
  ["people","人"],
  ["years","岁"],
  ["per 1,000 live births","每千名活产儿"],
  ["buildings","栋"],
  ["births","人（出生）"],
  ["per 1,000 women","每千名女性"],
  ["deaths","人（死亡）"],
  ["index","指数"],
  ["per 100,000 people","每十万人"],
  ["sales","笔"],
  ["per 1,000","每千人"],
  ["Annual","年度"],
  ["Fiscal year","财政年度"],
  ["Cross-sectional estimate","横截面估计"],
  ["Census-designated place","人口普查指定地区"],
  ["Incorporated place or consolidated balance","建制地方或市县合并后的其余辖区"],
  ["U.S. Census Bureau","美国人口普查局"],
  ["California State Controller’s Office","加州审计长办公室"],
  ["New York State Office of the State Comptroller","纽约州审计长办公室"],
  ["Massachusetts Department of Revenue, Division of Local Services","马萨诸塞州税务厅地方服务司"],
  ["No standard 2020 ACS 1-year release. The Census Bureau issued experimental estimates separately.","2020年未发布标准ACS一年期数据。人口普查局另行公布了实验性估计。"],
  ["U.S., 50 states and DC, and Census places with at least 100,000 residents in the 2025 ACS. Place boundaries follow each year's publication.","覆盖美国、全部50州、哥伦比亚特区，以及2025年ACS人口至少10万的普查地方。边界采用各年度出版物的口径。"],
  ["Each series includes a 90% margin of error aligned to its estimates. Derived percentage margins are approximated from source cells. A null margin is unavailable or inapplicable, including for controlled estimates.","每个序列保留对应估计值的90%置信误差幅度。派生比例的误差幅度由原始表格近似计算。空白表示无法获取或不适用，包括受控制总量约束的估计值。"],
  ["United States, 50 states and DC, from the state totals file.","数据来自州级总量文件，覆盖美国、全部50州及哥伦比亚特区。"],
  ["United States and 50 states plus DC. National totals include territories and unallocated shipments, and are read directly from the national row.","覆盖美国、全部50州及哥伦比亚特区。全国总计直接取自全国行，含属地和未分配到具体州的货运。"],
  ["United States, 50 states and DC, and directly matched permit offices for the selected ACS 2025 place cohort. Five identified boroughs are aggregated for New York City.","覆盖美国、全部50州、哥伦比亚特区及与2025年ACS入选地方直接匹配的许可机构。纽约市汇总五个已核定行政区的数据。"],
  ["California city governmental funds only. Proprietary and fiduciary funds are excluded. San Francisco is a consolidated city and county. Its governmental funds support both city and county functions.","范围为加州市政府的政府性基金，企业类基金和受托基金另计。旧金山实行市县合一，其政府性基金同时承担市级和县级职能。"],
  ["City Annual Financial Report, as summarized by the New York State Comptroller. School districts are a separate reporting class. Education financing differs in Buffalo, Rochester, Syracuse and Yonkers.","取自纽约州审计长汇编的市政府年度财务报告。学区单独申报。布法罗、罗切斯特、锡拉丘兹及扬克斯的教育筹资安排存在差异。"],
  ["Massachusetts Schedule A general fund, year ending June 30, current dollars. The municipality files this return on a non-audited basis. Special revenue, capital, enterprise and trust funds are outside the general fund.","马萨诸塞州附表A的一般基金，财年于6月30日结束，按当年美元计价。市镇提交的是未经审计的申报。专项收入、资本、企业和信托基金另列。"],
  ["Final calendar-year authorizations of new privately owned residential construction in permit-issuing areas.","许可机构辖区内日历年获批新建私有住宅的最终统计。"],
  ["Multilevel regression and poststratification. The bounds are CDC's 95% model confidence interval.","采用多层回归及事后分层估计，上下限为CDC模型给出的95%置信区间。"],
  ["Permits can precede construction or expire. The survey universe changed in 2014 and began annual updates in 2023. Census revised its monthly imputation procedure in 2025.","发放许可证可早于开工，许可证也可能到期。调查总体于2014年调整，自2023年起每年更新。人口普查局于2025年修订了月度缺报插补方法。"],
  ["The Census estimate includes units beyond its reported-only total.","人口普查局的估计值在据报套数之外还计入了插补套数。"],
  ["Whole city constructed by summing the five distinct borough permit offices with the New York city FIPS code.","纽约市全市值为使用纽约市FIPS代码的五个行政区许可机构之和。"],
  ["The annual Census ASCII file and the Census state valuation workbook both total $379.051 billion. The 2025 Annual Highlights PDF quotes $378.99 billion. This series uses the tabular estimate.","人口普查局年度ASCII文件与州估值工作簿的合计均为3790.51亿美元。2025年年度摘要PDF列为3789.9亿美元。本序列采用表格估计值。"],
  ["Area boundaries do not reflect official OMB definitions.","该地理范围与美国管理和预算办公室（OMB）的正式定义不同。"],
  ["Annual estimates for 2025 are 11-month averages that exclude October. Data for October 2025 were not collected due to the federal government shutdown.","2025年估计为剔除10月后的11个月平均值。因联邦政府停摆，2025年10月未采集数据。"],
  ["Not available.","暂无数据。"],
  ["Preliminary.","初步估计。"],
  ["Data subject to revision on April 8, 2026.","数据可能于2026年4月8日修订。"],
  ["The annual average cannot be calculated due to missing monthly data.","缺少月度数据，无法计算年平均值。"],
  ["The survey was not conducted due to bad weather. Interpolated data were seasonally adjusted.","受恶劣天气影响，调查未开展。插值数据经过季节调整。"],
  ["The household survey was not conducted for this month due to bad weather. Data were interpolated.","受恶劣天气影响，本月未开展住户调查，数据采用插值估算。"],
  ["Data unavailable due to the 2025 lapse in appropriations.","因2025年联邦拨款中断，本期数据缺失。"],
  ["Data reflect controlling to interpolated statewide totals because the survey was not conducted.","当期未开展调查，估计值以插值得出的全州总量为控制数。"],
  ["The city reported that its filing does not contain data from audited financial statements.","该市报告称，本次填报未采用经审计的财务报表数据。"],
  ["The state workbook does not specify whether this filing used audited financial statements.","州级工作簿未说明该申报是否采用了经审计的财务报表。"],
  ["The city reported blended component units and indicated their financial data were excluded.","该市报告存在应合并列报的组成单位，并说明未纳入这些单位的财务数据。"],
  ["Annual Census coverage footnote unavailable for this permit office.","缺少人口普查局对该许可机构本年度覆盖范围的脚注。"],
  ["The publisher left this financial field blank or unavailable.","发布机构未填报或未提供该财务字段。"],
  ["No published age-adjusted estimate for this place and measure in this CDC edition.","CDC该版本未公布此地方、此指标的年龄标化估计值。"],
  ["No exact permit-office FIPS and boundary match for this Census place.","没有找到FIPS代码和管辖边界均与该普查地方一致的许可机构。"],
  ["Permit-office coverage differs from the city or could not be confirmed as coterminous.","许可机构管辖范围与城市边界不同，或无法确认两者完全一致。"],
  ["No complete governmental principal schedule in the long-term debt form.","长期债务表没有完整的政府性债务本金明细。"],
  ["Geography absent from this published table.","该地理单元未列入已发布的表格。"],
  ["DLS shows all-zero or blank lines in both general fund reports. A usable Schedule A return is unavailable in this snapshot.","地方服务司的两张一般基金报表均为全零或空白，本期快照没有可用的附表A申报。"],
  ["Median lies in an open-ended interval.","中位数落在仅给出单侧边界的区间内。"],
  ["Share undefined because zero units were authorized.","获批套数为零，无法计算占比。"],
  ["Note that this state has fewer than 15,000 transactions over the latest ten years","该州最近十年内的交易总数少于15,000笔。"],
  ["San Francisco is a consolidated city and county. Its governmental funds support both city and county functions.","旧金山实行市县合一，其政府性基金同时承担市级和县级职能。"],
  ["Source field blank","来源字段为空"],
  ["Unreliable","估计值不可靠"],
  ["No value in the selected source release.","所选来源版本未提供该值。"],
  ["Classification changes in this year.","本年统计分类发生调整。"],
  ["Permit system also covers the police jurisdiction which extends three miles beyond the city limits.","许可辖区还包括延伸至市界外三英里的警务辖区。"],
  ["Permit system also covers a 1.018-square mile radius beyond its city limits (2017).","许可辖区还延伸至市界外，原文将其范围记为半径1.018平方英里（2017年）。"],
  ["Permit system also covers 1.1 square miles beyond the citys limits (2017).","许可辖区还包括市界外1.1平方英里的地区（2017年）。"],
  ["Permit system also covers Denver County Unincorporated Area.","许可辖区还包括丹佛县的非建制地区。"],
  ["Permit system also covers Bridgeport town, with which it is coextensive.","许可辖区也覆盖Bridgeport镇，两者边界一致。"],
  ["Permit system also covers Hartford town, with which it is coextensive.","许可辖区也覆盖Hartford镇，两者边界一致。"],
  ["Permit system covers New Haven town, with which it is coextensive.","许可辖区覆盖New Haven镇，两者边界一致。"],
  ["Permit system also covers Stamford town, with which it is coextensive.","许可辖区也覆盖Stamford镇，两者边界一致。"],
  ["Permit system also covers Waterbury town, with which it is coextensive.","许可辖区也覆盖Waterbury镇，两者边界一致。"],
  ["Permit system also covers the unincorporated area of Duval County.","许可辖区还包括Duval县的非建制地区。"],
  ["Permit system covers the entire county, including Payne (2017) city.","许可辖区覆盖全县，包括Payne市（2017年）。"],
  ["Permit system covers Peoria City township.","许可辖区覆盖Peoria City镇区。"],
  ["Permit system also covers Clay township.","许可辖区还包括Clay镇区。"],
  ["Permit system also covers small portions of Delaware and Fall Creek townships.","许可辖区还包括Delaware和Fall Creek两个镇区的小部分区域。"],
  ["Permit system also covers the portion of the unincorporated area not covered by Bonner Springs city.","许可辖区还包括非建制地区中未由Bonner Springs市覆盖的部分。"],
  ["The City of New Orleans is coextensive with Orleans Parish.","新奥尔良市与Orleans堂区的边界一致。"],
  ["Permit system covers the entire Caddo Parish except Greenwood (2018) town, which began its own system. Also covers the portion of Shreveport that is located in Bossier Parish. Now covers Blanchard (2018) town.","许可辖区覆盖Caddo堂区，但Greenwood镇自2018年起自行发证。辖区还包括什里夫波特市位于Bossier堂区的部分，并于2018年纳入Blanchard镇。"],
  ["Permit system also covers the majority (6 square miles) of Barnes township. The remainder of Barnes township is covered by West Fargo. Also includes Reed and Stanley townships.","许可辖区还包括Barnes镇区的大部分地区（6平方英里），其余部分由West Fargo覆盖。另含Reed与Stanley两个镇区。"],
  ["Permit system covers the entire unincorporated area of the county, and the portion of Ridgetop city located in Davidson County.","许可辖区覆盖全县非建制地区和Ridgetop市位于Davidson县的部分。"],
  ["Permit system also covers an additional 1.47 squared miles of annexed land area (2018).","许可辖区新增1.47平方英里并入的土地（2018年）。"],
  ["Permit system also covers a 1.018-square mile radius beyond its city limits.","许可辖区还延伸至市界外，原文将其范围记为半径1.018平方英里。"],
  ["Permit system also covers New Haven town, with which it is coextensive.","许可辖区也覆盖New Haven镇，两者边界一致。"],
  ["Permit system previously covered by Fulton County (2019) Unincorporated Area.","此许可辖区此前由Fulton县非建制地区覆盖（2019年）。"],
  ["Permit system also covers small portions of Delaware and Fall Creek townships. No longer covers the portion of Fortville (2019) town, which detached from Hamilton County.","许可辖区还包括Delaware与Fall Creek两个镇区的小部分区域。2019年Fortville镇脱离Hamilton县的区域已不再由其覆盖。"],
  ["Permit system also covers an additional 1.08 square miles of annexed land area (2020).","许可辖区新增1.08平方英里并入的土地（2020年）。"],
  ["Permit system covers the entire Caddo Parish except Greenwood town. Also covers the portion of Shreveport that is located in Bossier Parish.","许可辖区覆盖Caddo堂区，Greenwood镇除外，另含什里夫波特市位于Bossier堂区的部分。"],
  ["Permit system also covers Madison (2022) town.","许可辖区还包括Madison镇（2022年）。"],
  ["Permit system also covers Sunland Park (2024) city.","许可辖区还包括Sunland Park市（2024年）。"],
  ["Permit system de-annexed 1.40 squared miles of land area (2024). The main portion of Austin city located in Travis County issues the permits for the other portions in Bastrop, Hays and Williamson Counties.","2024年，许可辖区划出1.40平方英里的土地。奥斯汀市位于Travis县的主体负责为该市位于Bastrop、Hays与Williamson县的其余部分发证。"],
  ["Permit system no longer covers Madison (2024) town, which was processed as a deleted entity.","许可辖区已不再包括Madison镇（2024年），该镇在名录中被列为已撤销实体。"],
];

const states = {
  AL: ["阿拉巴马州"],
  AK: ["阿拉斯加州"],
  AZ: ["亚利桑那州"],
  AR: ["阿肯色州"],
  CA: ["加利福尼亚州","加州"],
  CO: ["科罗拉多州"],
  CT: ["康涅狄格州","康州"],
  DE: ["特拉华州"],
  DC: ["哥伦比亚特区","华盛顿特区","华盛顿哥伦比亚特区","美国首都"],
  FL: ["佛罗里达州","佛州"],
  GA: ["佐治亚州","乔治亚州"],
  HI: ["夏威夷州"],
  ID: ["爱达荷州"],
  IL: ["伊利诺伊州","伊州"],
  IN: ["印第安纳州"],
  IA: ["艾奥瓦州","爱荷华州"],
  KS: ["堪萨斯州"],
  KY: ["肯塔基州"],
  LA: ["路易斯安那州","路州"],
  ME: ["缅因州"],
  MD: ["马里兰州","马州"],
  MA: ["马萨诸塞州","麻省","麻州","马萨诸塞"],
  MI: ["密歇根州","密西根州"],
  MN: ["明尼苏达州"],
  MS: ["密西西比州"],
  MO: ["密苏里州"],
  MT: ["蒙大拿州"],
  NE: ["内布拉斯加州"],
  NV: ["内华达州"],
  NH: ["新罕布什尔州"],
  NJ: ["新泽西州","新州"],
  NM: ["新墨西哥州"],
  NY: ["纽约州"],
  NC: ["北卡罗来纳州","北卡"],
  ND: ["北达科他州"],
  OH: ["俄亥俄州"],
  OK: ["俄克拉何马州"],
  OR: ["俄勒冈州"],
  PA: ["宾夕法尼亚州","宾州","宾夕法尼亚"],
  RI: ["罗得岛州","罗德岛州"],
  SC: ["南卡罗来纳州","南卡"],
  SD: ["南达科他州"],
  TN: ["田纳西州"],
  TX: ["得克萨斯州","德克萨斯州","德州","得州"],
  UT: ["犹他州"],
  VT: ["佛蒙特州"],
  VA: ["弗吉尼亚州","维吉尼亚州"],
  WA: ["华盛顿州","华州"],
  WV: ["西弗吉尼亚州"],
  WI: ["威斯康星州"],
  WY: ["怀俄明州"],
};

// Place GEOIDs avoid confusing identically named municipalities across states.
const placeNames = {

  // AL
  "0107000": "伯明翰", // Birmingham
  "0137000": "亨茨维尔", // Huntsville
  "0150000": "莫比尔", // Mobile
  "0151000": "蒙哥马利", // Montgomery
  "0177256": "塔斯卡卢萨", // Tuscaloosa

  // AK
  "0203000": "安克雷奇", // Anchorage

  // AZ
  "0404720": "埃文代尔", // Avondale
  "0407940": "巴克艾", // Buckeye
  "0412000": "钱德勒", // Chandler
  "0427400": "吉尔伯特", // Gilbert
  "0427820": "格伦代尔", // Glendale
  "0428380": "古德伊尔", // Goodyear
  "0446000": "梅萨", // Mesa
  "0454050": "皮奥里亚", // Peoria
  "0455000": "菲尼克斯", // Phoenix
  "0464210": "圣坦谷（普查指定地区）", // San Tan Valley CDP
  "0465000": "斯科茨代尔", // Scottsdale
  "0471510": "瑟普赖斯", // Surprise
  "0473000": "坦佩", // Tempe
  "0477000": "图森", // Tucson
  "0485540": "尤马", // Yuma

  // AR
  "0523290": "费耶特维尔", // Fayetteville
  "0541000": "小石城", // Little Rock

  // CA
  "0602000": "阿纳海姆", // Anaheim
  "0602252": "安蒂奥克", // Antioch
  "0603526": "贝克斯菲尔德", // Bakersfield
  "0606000": "伯克利", // Berkeley
  "0608954": "伯班克", // Burbank
  "0611194": "卡尔斯巴德", // Carlsbad
  "0613014": "奇科", // Chico
  "0613392": "丘拉维斯塔", // Chula Vista
  "0614218": "克洛维斯", // Clovis
  "0616000": "康科德", // Concord
  "0616350": "科罗纳", // Corona
  "0616532": "科斯塔梅萨", // Costa Mesa
  "0617918": "戴利城", // Daly City
  "0619766": "唐尼", // Downey
  "0620802": "东洛杉矶（普查指定地区）", // East Los Angeles CDP
  "0621712": "埃尔卡洪", // El Cajon
  "0622020": "埃尔克格罗夫", // Elk Grove
  "0622230": "埃尔蒙特", // El Monte
  "0622804": "埃斯孔迪多", // Escondido
  "0623182": "费尔菲尔德", // Fairfield
  "0624680": "丰塔纳", // Fontana
  "0626000": "弗里蒙特", // Fremont
  "0627000": "弗雷斯诺", // Fresno
  "0628000": "富勒顿", // Fullerton
  "0629000": "加登格罗夫", // Garden Grove
  "0630000": "格伦代尔", // Glendale
  "0633000": "海沃德", // Hayward
  "0633434": "赫斯珀里亚", // Hesperia
  "0636000": "亨廷顿比奇", // Huntington Beach
  "0636546": "英格尔伍德", // Inglewood
  "0636770": "欧文", // Irvine
  "0637692": "朱鲁帕谷", // Jurupa Valley
  "0640130": "兰开斯特", // Lancaster
  "0643000": "长滩", // Long Beach
  "0644000": "洛杉矶", // Los Angeles
  "0646842": "梅尼菲", // Menifee
  "0648354": "莫德斯托", // Modesto
  "0649270": "莫雷诺谷", // Moreno Valley
  "0650076": "穆列塔", // Murrieta
  "0653000": "奥克兰", // Oakland
  "0653322": "欧申赛德", // Oceanside
  "0653896": "安大略", // Ontario
  "0653980": "奥兰治", // Orange
  "0654652": "奥克斯纳德", // Oxnard
  "0655156": "帕姆代尔", // Palmdale
  "0656000": "帕萨迪纳", // Pasadena
  "0658072": "波莫纳", // Pomona
  "0659451": "兰乔库卡蒙加", // Rancho Cucamonga
  "0660466": "里亚尔托", // Rialto
  "0660620": "里士满", // Richmond
  "0662000": "里弗赛德", // Riverside
  "0662938": "罗斯维尔", // Roseville
  "0664000": "萨克拉门托", // Sacramento
  "0664224": "萨利纳斯", // Salinas
  "0665000": "圣贝纳迪诺", // San Bernardino
  "0665042": "圣布埃纳文图拉（文图拉）", // San Buenaventura (Ventura)
  "0666000": "圣迭戈", // San Diego
  "0667000": "旧金山", // San Francisco
  "0668000": "圣何塞", // San Jose
  "0668252": "圣马特奥", // San Mateo
  "0669000": "圣安娜", // Santa Ana
  "0669084": "圣克拉拉", // Santa Clara
  "0669088": "圣克拉丽塔", // Santa Clarita
  "0669196": "圣玛丽亚", // Santa Maria
  "0670098": "圣罗莎", // Santa Rosa
  "0672016": "西米谷", // Simi Valley
  "0675000": "斯托克顿", // Stockton
  "0677000": "森尼韦尔", // Sunnyvale
  "0678120": "特梅库拉", // Temecula
  "0678582": "千橡市", // Thousand Oaks
  "0680000": "托兰斯", // Torrance
  "0680238": "特雷西", // Tracy
  "0681554": "瓦卡维尔", // Vacaville
  "0681666": "瓦列霍", // Vallejo
  "0682590": "维克托维尔", // Victorville
  "0682954": "维塞利亚", // Visalia
  "0684200": "西科维纳", // West Covina

  // CO
  "0803455": "阿瓦达", // Arvada
  "0804000": "奥罗拉", // Aurora
  "0807850": "博尔德", // Boulder
  "0812815": "森特尼尔", // Centennial
  "0816000": "科罗拉多斯普林斯", // Colorado Springs
  "0820000": "丹佛", // Denver
  "0827425": "柯林斯堡", // Fort Collins
  "0832155": "格里利", // Greeley
  "0836410": "高地牧场（普查指定地区）", // Highlands Ranch CDP
  "0843000": "莱克伍德", // Lakewood
  "0845970": "朗蒙特", // Longmont
  "0862000": "普韦布洛", // Pueblo
  "0877290": "桑顿", // Thornton
  "0883835": "威斯敏斯特", // Westminster

  // CT
  "0908000": "布里奇波特", // Bridgeport
  "0937000": "哈特福德", // Hartford
  "0952000": "纽黑文", // New Haven
  "0973000": "斯坦福", // Stamford
  "0980000": "沃特伯里", // Waterbury

  // DC
  "1150000": "华盛顿市", // Washington

  // FL
  "1207300": "博卡拉顿", // Boca Raton
  "1208150": "布兰登（普查指定地区）", // Brandon CDP
  "1210275": "珊瑚角", // Cape Coral
  "1212875": "克利尔沃特", // Clearwater
  "1214400": "科勒尔斯普林斯", // Coral Springs
  "1216475": "戴维", // Davie
  "1217200": "德尔托纳", // Deltona
  "1224000": "劳德代尔堡", // Fort Lauderdale
  "1224125": "迈尔斯堡", // Fort Myers
  "1225175": "盖恩斯维尔", // Gainesville
  "1230000": "海厄利亚", // Hialeah
  "1232000": "好莱坞", // Hollywood
  "1235000": "杰克逊维尔", // Jacksonville
  "1238250": "莱克兰", // Lakeland
  "1239925": "利海埃克斯（普查指定地区）", // Lehigh Acres CDP
  "1245000": "迈阿密", // Miami
  "1245060": "迈阿密花园", // Miami Gardens
  "1245975": "米拉马尔", // Miramar
  "1253000": "奥兰多", // Orlando
  "1254000": "棕榈湾", // Palm Bay
  "1254200": "棕榈海岸", // Palm Coast
  "1255775": "彭布罗克派恩斯", // Pembroke Pines
  "1258050": "庞帕诺比奇", // Pompano Beach
  "1258715": "圣露西港", // Port St. Lucie
  "1260950": "里弗维尤（普查指定地区）", // Riverview CDP
  "1263000": "圣彼得斯堡", // St. Petersburg
  "1268350": "斯普林希尔（普查指定地区）", // Spring Hill CDP
  "1270600": "塔拉哈西", // Tallahassee
  "1271000": "坦帕", // Tampa
  "1276600": "西棕榈滩", // West Palm Beach

  // GA
  "1303440": "雅典斯－克拉克县合并政府其余辖区", // Athens-Clarke County unified government (balance)
  "1304000": "亚特兰大", // Atlanta
  "1304204": "奥古斯塔－里士满县合并政府其余辖区", // Augusta-Richmond County consolidated government (balance)
  "1319000": "哥伦布", // Columbus
  "1349008": "梅肯－比布县", // Macon-Bibb County
  "1368516": "桑迪斯普林斯", // Sandy Springs
  "1369000": "萨凡纳", // Savannah
  "1372122": "南富尔顿", // South Fulton

  // HI
  "1571550": "檀香山市区（普查指定地区）", // Urban Honolulu CDP

  // ID
  "1608830": "博伊西", // Boise City
  "1652120": "梅里迪恩", // Meridian
  "1656260": "南帕", // Nampa

  // IL
  "1703012": "奥罗拉", // Aurora
  "1714000": "芝加哥", // Chicago
  "1723074": "埃尔金", // Elgin
  "1738570": "乔利埃特", // Joliet
  "1751622": "内珀维尔", // Naperville
  "1759000": "皮奥里亚", // Peoria
  "1765000": "罗克福德", // Rockford
  "1772000": "斯普林菲尔德", // Springfield

  // IN
  "1810342": "卡梅尔", // Carmel
  "1822000": "埃文斯维尔", // Evansville
  "1823278": "费希尔斯", // Fishers
  "1825000": "韦恩堡", // Fort Wayne
  "1836003": "印第安纳波利斯合并市其余辖区", // Indianapolis city (balance)
  "1871000": "南本德", // South Bend

  // IA
  "1912000": "锡达拉皮兹", // Cedar Rapids
  "1919000": "达文波特", // Davenport
  "1921000": "得梅因", // Des Moines

  // KS
  "2036000": "堪萨斯城", // Kansas City
  "2052575": "奥拉西", // Olathe
  "2053775": "欧弗兰帕克", // Overland Park
  "2071000": "托皮卡", // Topeka
  "2079000": "威奇托", // Wichita

  // KY
  "2146027": "列克星敦－费耶特城市县", // Lexington-Fayette urban county
  "2148006": "路易斯维尔／杰斐逊县合并政府其余辖区", // Louisville/Jefferson County metro government (balance)

  // LA
  "2205000": "巴吞鲁日", // Baton Rouge
  "2240735": "拉斐特", // Lafayette
  "2250115": "梅泰里（普查指定地区）", // Metairie CDP
  "2255000": "新奥尔良", // New Orleans
  "2270000": "什里夫波特", // Shreveport

  // MD
  "2404000": "巴尔的摩", // Baltimore
  "2419125": "哥伦比亚（普查指定地区）", // Columbia CDP

  // MA
  "2507000": "波士顿", // Boston
  "2509000": "布罗克顿", // Brockton
  "2511000": "剑桥", // Cambridge
  "2537000": "洛厄尔", // Lowell
  "2537490": "林恩", // Lynn
  "2545000": "新贝德福德", // New Bedford
  "2555745": "昆西", // Quincy
  "2567000": "斯普林菲尔德", // Springfield
  "2582000": "伍斯特", // Worcester

  // MI
  "2603000": "安娜堡", // Ann Arbor
  "2621000": "迪尔伯恩", // Dearborn
  "2622000": "底特律", // Detroit
  "2634000": "大急流城", // Grand Rapids
  "2646000": "兰辛", // Lansing
  "2676460": "斯特灵海茨", // Sterling Heights
  "2684000": "沃伦", // Warren

  // MN
  "2743000": "明尼阿波利斯", // Minneapolis
  "2754880": "罗切斯特", // Rochester
  "2758000": "圣保罗", // St. Paul

  // MS
  "2836000": "杰克逊", // Jackson

  // MO
  "2915670": "哥伦比亚", // Columbia
  "2935000": "因迪彭登斯", // Independence
  "2938000": "堪萨斯城", // Kansas City
  "2941348": "利斯萨米特", // Lee's Summit
  "2965000": "圣路易斯", // St. Louis
  "2970000": "斯普林菲尔德", // Springfield

  // MT
  "3006550": "比灵斯", // Billings

  // NE
  "3128000": "林肯", // Lincoln
  "3137000": "奥马哈", // Omaha

  // NV
  "3223770": "恩特普赖斯（普查指定地区）", // Enterprise CDP
  "3231900": "亨德森", // Henderson
  "3240000": "拉斯维加斯", // Las Vegas
  "3251800": "北拉斯维加斯", // North Las Vegas
  "3254600": "帕拉代斯（普查指定地区）", // Paradise CDP
  "3260600": "里诺", // Reno
  "3268400": "斯帕克斯", // Sparks
  "3268585": "斯普林谷（普查指定地区）", // Spring Valley CDP
  "3271400": "桑赖斯马诺（普查指定地区）", // Sunrise Manor CDP

  // NH
  "3345140": "曼彻斯特", // Manchester

  // NJ
  "3421000": "伊丽莎白", // Elizabeth
  "3436000": "泽西城", // Jersey City
  "3451000": "纽瓦克", // Newark
  "3457000": "帕特森", // Paterson

  // NM
  "3502000": "阿尔伯克基", // Albuquerque
  "3539380": "拉斯克鲁塞斯", // Las Cruces
  "3563460": "里奥兰乔", // Rio Rancho

  // NY
  "3601000": "奥尔巴尼", // Albany
  "3611000": "布法罗", // Buffalo
  "3651000": "纽约市", // New York
  "3663000": "罗切斯特", // Rochester
  "3673000": "锡拉丘兹", // Syracuse
  "3684000": "扬克斯", // Yonkers

  // NC
  "3710740": "卡里", // Cary
  "3712000": "夏洛特", // Charlotte
  "3714100": "康科德", // Concord
  "3719000": "达勒姆", // Durham
  "3722920": "费耶特维尔", // Fayetteville
  "3728000": "格林斯伯勒", // Greensboro
  "3731400": "海波因特", // High Point
  "3755000": "罗利", // Raleigh
  "3774440": "威尔明顿", // Wilmington
  "3775000": "温斯顿－塞勒姆", // Winston-Salem

  // ND
  "3825700": "法戈", // Fargo

  // OH
  "3901000": "阿克伦", // Akron
  "3915000": "辛辛那提", // Cincinnati
  "3916000": "克利夫兰", // Cleveland
  "3918000": "哥伦布", // Columbus
  "3921000": "代顿", // Dayton
  "3977000": "托莱多", // Toledo

  // OK
  "4009050": "布罗肯阿罗", // Broken Arrow
  "4023200": "埃德蒙", // Edmond
  "4052500": "诺曼", // Norman
  "4055000": "俄克拉何马城", // Oklahoma City
  "4075000": "塔尔萨", // Tulsa

  // OR
  "4105800": "本德", // Bend
  "4123850": "尤金", // Eugene
  "4131250": "格雷舍姆", // Gresham
  "4134100": "希尔斯伯勒", // Hillsboro
  "4159000": "波特兰", // Portland
  "4164900": "塞勒姆", // Salem

  // PA
  "4202000": "阿伦敦", // Allentown
  "4260000": "费城", // Philadelphia
  "4261000": "匹兹堡", // Pittsburgh

  // RI
  "4459000": "普罗维登斯", // Providence

  // SC
  "4513330": "查尔斯顿", // Charleston
  "4516000": "哥伦比亚", // Columbia
  "4550875": "北查尔斯顿", // North Charleston

  // SD
  "4659020": "苏福尔斯", // Sioux Falls

  // TN
  "4714000": "查塔努加", // Chattanooga
  "4715160": "克拉克斯维尔", // Clarksville
  "4740000": "诺克斯维尔", // Knoxville
  "4748000": "孟菲斯", // Memphis
  "4751560": "默弗里斯伯勒", // Murfreesboro
  "4752006": "纳什维尔－戴维森都会政府其余辖区", // Nashville-Davidson metropolitan government (balance)

  // TX
  "4801000": "阿比林", // Abilene
  "4801924": "艾伦", // Allen
  "4803000": "阿马里洛", // Amarillo
  "4804000": "阿灵顿", // Arlington
  "4804462": "阿塔斯科西塔（普查指定地区）", // Atascocita CDP
  "4805000": "奥斯汀", // Austin
  "4807000": "博蒙特", // Beaumont
  "4810768": "布朗斯维尔", // Brownsville
  "4813024": "卡罗尔顿", // Carrollton
  "4815976": "大学城", // College Station
  "4816432": "康罗", // Conroe
  "4817000": "科珀斯克里斯蒂", // Corpus Christi
  "4819000": "达拉斯", // Dallas
  "4819972": "登顿", // Denton
  "4822660": "爱丁堡", // Edinburg
  "4824000": "埃尔帕索", // El Paso
  "4827000": "沃思堡", // Fort Worth
  "4827684": "弗里斯科", // Frisco
  "4829000": "加兰", // Garland
  "4829336": "乔治敦", // Georgetown
  "4830464": "大草原城", // Grand Prairie
  "4835000": "休斯敦", // Houston
  "4837000": "欧文", // Irving
  "4839148": "基林", // Killeen
  "4841464": "拉雷多", // Laredo
  "4841980": "利格城", // League City
  "4842508": "路易斯维尔", // Lewisville
  "4845000": "拉伯克", // Lubbock
  "4845384": "麦卡伦", // McAllen
  "4845744": "麦金尼", // McKinney
  "4847892": "梅斯基特", // Mesquite
  "4848072": "米德兰", // Midland
  "4850820": "新布朗费尔斯", // New Braunfels
  "4853388": "敖德萨", // Odessa
  "4856000": "帕萨迪纳", // Pasadena
  "4856348": "皮尔兰", // Pearland
  "4858016": "普莱诺", // Plano
  "4861796": "理查森", // Richardson
  "4863500": "朗德罗克", // Round Rock
  "4865000": "圣安东尼奥", // San Antonio
  "4870808": "舒格兰", // Sugar Land
  "4872656": "伍德兰兹（普查指定地区）", // The Woodlands CDP
  "4874144": "泰勒", // Tyler
  "4876000": "韦科", // Waco
  "4879000": "威奇托福尔斯", // Wichita Falls

  // UT
  "4962470": "普罗沃", // Provo
  "4965330": "圣乔治", // St. George
  "4967000": "盐湖城", // Salt Lake City
  "4982950": "西乔丹", // West Jordan
  "4983470": "西谷城", // West Valley City

  // VA
  "5101000": "亚历山德里亚", // Alexandria
  "5103000": "阿灵顿（普查指定地区）", // Arlington CDP
  "5116000": "切萨皮克", // Chesapeake
  "5135000": "汉普顿", // Hampton
  "5156000": "纽波特纽斯", // Newport News
  "5157000": "诺福克", // Norfolk
  "5167000": "里士满", // Richmond
  "5176432": "萨福克", // Suffolk
  "5182000": "弗吉尼亚海滩", // Virginia Beach

  // WA
  "5305210": "贝尔维尤", // Bellevue
  "5322640": "埃弗里特", // Everett
  "5335415": "肯特", // Kent
  "5357745": "伦顿", // Renton
  "5363000": "西雅图", // Seattle
  "5367000": "斯波坎", // Spokane
  "5367167": "斯波坎谷", // Spokane Valley
  "5370000": "塔科马", // Tacoma
  "5374060": "温哥华", // Vancouver

  // WI
  "5531000": "绿湾", // Green Bay
  "5548000": "麦迪逊", // Madison
  "5553000": "密尔沃基", // Milwaukee
};

const placeAliases = {
  "0455000": ["凤凰城"],
  "0636770": ["尔湾"],
  "0644000": ["洛城"],
  "0664000": ["沙加缅度"],
  "0666000": ["圣地亚哥"],
  "0667000": ["三藩市","圣弗朗西斯科"],
  "0668000": ["圣荷西"],
  "1150000": ["华盛顿市区"],
  "1571550": ["檀香山","火奴鲁鲁"],
  "1608830": ["博伊西市"],
  "1836003": ["印第安纳波利斯"],
  "2148006": ["路易斯维尔"],
  "3611000": ["水牛城"],
  "3651000": ["纽约","纽约城"],
  "3673000": ["雪城"],
  "4260000": ["费拉德尔菲亚"],
  "4752006": ["纳什维尔"],
  "4835000": ["休斯顿"]
};

export function zhGeoName(g){
  if(!g)return "";
  if(g.type==="nation")return "美国";
  if(g.type==="state")return states[g.abbr]?.[0] || g.name;
  return placeNames[g.id.replace(/^place:/,"")] || g.name;
}

export function geoSearchTerms(g){
  if(!g)return [];
  if(g.type==="nation")return ["美国","全美","美国全国","美利坚合众国"];
  if(g.type==="state"){
    const names=states[g.abbr] || [];
    return [...new Set([...names,...names.filter(s=>s.length>2&&s.endsWith("州")).map(s=>s.slice(0,-1))])];
  }
  const fips=g.id.replace(/^place:/,""), name=placeNames[fips];
  if(!name)return [];
  const simple=name.replace("（普查指定地区）","");
  const local=[...new Set([name,simple,...(placeAliases[fips]||[])])];
  if(!name.endsWith("市")&&!name.includes("辖区")&&!name.includes("指定地区")&&!g.officialName?.includes(" town, ")){
    local.push(name+"市");
  }
  const terms=new Set(local);
  for(const state of states[g.state] || []){
    for(const city of local){
      terms.add(state+city);
      terms.add(city+" "+state);
      terms.add(state+" "+city);
    }
  }
  return [...terms];
}

function methodText(text){
  let m=/^Published estimate, (\w+) line (\d+)\.$/.exec(text);
  if(m)return "官方公布估计，见"+m[1]+"表第"+m[2]+"行。";
  m=/^100 × sum of (\w+) line\(s\) ([\d, ]+) \/ line (\d+)\.$/.exec(text);
  if(m)return m[1]+"表第"+m[2].replaceAll(", ","、")+"行之和除以第"+m[3]+"行，再乘以100。";
  m=/^Direct Census PEP field (\w+), vintage (\d{4})\.$/.exec(text);
  if(m)return "取自人口普查局人口估计项目"+m[2]+"版字段 "+m[1]+"。";
  m=/^Reported annual value in December exhibit, spreadsheet column ([A-Z]+)\. Values in millions are converted to whole dollars\.$/.exec(text);
  if(m)return "采用12月附表第"+m[1]+"列列报的年度值，金额已从百万美元折算为美元。";
  return null;
}

function permitNote(text){
  const months=/^The least complete contributing permit office has (\d+) of 12 months of reported residential data\. Compare reported-only and imputation-inclusive unit totals\.$/.exec(text);
  if(months)return "参与汇总的许可机构中，申报月份最少者在12个月中报送了"+months[1]+"个月的住宅数据。可对比据报套数与包含插补的估计套数。";
  const location=/^The main portion of (.+?)(?: city)? located in (.+?) County issues the permits for the other portions? in (.+?) Count(?:y|ies)\.(.*)$/.exec(text);
  if(!location)return null;
  const [,city,county,others,extra]=location;
  // Keep county and office names as reported by Census for cross-checking.
  let zh=city+"市位于"+county+"县的主体负责为该市位于"+others.replace(/,? and /g,"、").replaceAll(", ","、")+"县的其余部分发证。";
  if(extra){
    const increase=/^ (?:Also covers|Permit system also covers) an additional ([\d.]+) (?:square|squared) miles of annexed land(?: area)? \((\d{4})\)\.$/.exec(extra);
    if(!increase)return null;
    zh+=increase[2]+"年另纳入并入的土地"+increase[1]+"平方英里。";
  }
  return zh;
}

export function catalogPhrases(raw){
  const phrases=new Map(catalogText);
  if(!raw)return [...phrases];
  for(const m of Object.values(raw.metrics||{})){
    const method=m.method && methodText(m.method);
    if(method)phrases.set(m.method,method);
  }
  for(const note of Object.values(raw.sources?.census_bps?.footnotes||{})){
    const translated=permitNote(note);
    if(translated)phrases.set(note,translated);
  }
  const geos=Object.values(raw.geographies||{});
  const statesByName=new Set(geos.filter(g=>g.type==="state").map(g=>g.name));
  for(const g of geos){
    const name=zhGeoName(g);
    if(g.type!=="city"){phrases.set(g.name,name);continue}
    const state=states[g.state]?.[0] || g.state;
    const title=name+"（"+state+"）";
    phrases.set(g.name+", "+g.state,title);
    if(!statesByName.has(g.name))phrases.set(g.name,name);
    if(g.officialName){
      const unit=g.officialName.includes(" city, ")&&!name.endsWith("市")?"市":
                 g.officialName.includes(" town, ")&&!name.endsWith("镇")?"镇":"";
      phrases.set(g.officialName,name+unit+"（"+state+"）");
    }
  }
  return [...phrases];
}

