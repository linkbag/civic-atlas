import {data, geoData, metricData, esc, fmt, icon, options, sourceLink, titleGeo, observationURL, observationNote} from "./data.js";

const CITY = "place:3651000";
const DEBT = "state_debt_own_revenue_pct";
const RATIOS = [
  [DEBT, "Debt to own-source revenue", "state_debt", "state_own_revenue"],
  ["state_interest_own_revenue_pct", "Interest to own-source revenue", "state_interest", "state_own_revenue"],
  ["state_federal_revenue_pct", "Federal share of general revenue", "state_federal_transfers", "state_general_revenue"]
];
const TOPICS = [
  ["fiscal", "bank", "Fiscal capacity"],
  ["municipal", "wallet", "City finances"],
  ["permits", "layers", "Housing permits"],
  ["output", "bars", "Output & trade"],
  ["housing", "home", "NYC home sales"]
];
const m = key => data.catalog.metrics[key];
const geo = id => data.catalog.geographies[id];
const value = (series, key, year) => series[key]?.points.find(p => p[0] === year)?.[1] ?? null;
const pct = {unit: "%"};
const diff = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? a - b : null;
const growth = (a, b) => Number.isFinite(a) && Number.isFinite(b) && b > 0 ? (a / b - 1) * 100 : null;
const yoy = (s, k, y) => growth(value(s, k, y), value(s, k, y - 1));
const signed = (v, unit = "%") => Number.isFinite(v) ? (v > 0 ? "+" : "") + v.toFixed(1) + unit : "—";
const evidence = (key, id, label) => '<a class="brief-evidence" href="#indicator/' + esc(key) + '/' +
  encodeURIComponent(id) + '">' + esc(label ?? m(key).name) + '</a>';
const PERMIT_TOTAL = "new_housing_units_authorized";
const PERMIT_SHARE = "five_plus_unit_share";
const CITY_ACCOUNTS = [
  {source:"ca_sco_city_ftr", revenue:"ca_city_revenue", ratio:"ca_city_service_pct", service:"ca_city_debt_service",
    denominator:"ca_city_revenue", stateAid:"ca_city_state_aid", federalAid:"ca_city_federal_aid",
    additional:["ca_city_spending","ca_city_tax","ca_city_balance","ca_city_interest","ca_city_bond_principal","ca_city_go_bonds"],
    scope:"California city governmental funds. The Controller excludes proprietary and fiduciary funds.",
    debtNote:"The long-term debt form covers specified governmental obligations. General obligation bonds form part of the reported principal. Other schedules contain loans, notes and leases."},
  {source:"ny_osc_city_afr", revenue:"ny_city_revenue", ratio:"ny_city_service_pct", service:"ny_city_debt_service",
    denominator:"ny_city_revenue", stateAid:"ny_city_state_aid", federalAid:"ny_city_federal_aid",
    additional:["ny_city_spending","ny_city_local_revenue","ny_city_debt","ny_city_debt_local_pct"],
    scope:"New York State Comptroller city filings outside New York City. Education financing differs across cities, and school districts have separate filings.",
    debtNote:"Debt outstanding is measured at fiscal year end. Debt to local revenue compares that stock with one year of locally raised revenue. Repayments due depend on the maturity schedule."},
  {source:"ma_dls_schedule_a", revenue:"ma_city_revenue", ratio:"ma_city_service_pct", service:"ma_city_debt_service",
    denominator:"ma_city_revenue", stateAid:"ma_city_state_revenue", federalAid:"ma_city_federal_revenue",
    additional:["ma_city_spending","ma_city_tax"],
    scope:"Massachusetts Schedule A general fund for the year ending June 30. Special revenue, capital, enterprise and trust funds are outside this account.",
    debtNote:"The Division of Local Services publishes unaudited municipal filings. The revenue denominator excludes transfers and other financing sources."},
  {source:"nyc_ibo_history", revenue:"nyc_ibo_revenue", ratio:"nyc_ibo_service_tax_pct", service:"nyc_ibo_service",
    denominator:"nyc_ibo_tax", stateAid:"nyc_ibo_state_aid", federalAid:"nyc_ibo_fed_aid",
    additional:["nyc_ibo_spending","nyc_ibo_debt"],
    scope:"New York City Independent Budget Office city budget actuals. Adjusted debt service is attributed to its originally scheduled payment year.",
    debtNote:"The denominator is city tax collections. The debt stock includes TFA Building Aid Revenue Bonds and excludes water authority debt. Aid shown here consists of categorical grants."}
];

function yearsFor(channels) {
  const [first, key] = channels[0];
  return (first[key]?.points || []).map(p => p[0]).filter(y =>
    channels.every(([series, metric]) => Number.isFinite(value(series, metric, y)))
  ).sort((a, b) => b - a);
}
function chooseYear(wanted, years) {
  return years.includes(wanted) ? wanted : years[0];
}
function selector(label, key, entries, selected) {
  return '<label>' + esc(label) + '<select data-key="' + key + '" aria-label="' + esc(label) + '">' + options(entries, selected) + '</select></label>';
}
function periodControl(years, year, fiscal = false) {
  return selector(fiscal ? "Fiscal year" : "Calendar year", "year", years.map(y => [y, fiscal ? "FY " + y : y]), year);
}
function citation(key, extras = "") {
  return '<div class="brief-citation">' + sourceLink(data.catalog.sources[m(key).source]) + extras + '</div>';
}
function frame(title, subtitle, body) {
  return '<section class="brief-panel panel"><div class="brief-section-head"><h2>' + esc(title) +
    '</h2><p>' + esc(subtitle) + '</p></div>' + body + '</section>';
}
function tile(label, display, detail, key, id) {
  return '<article class="brief-tile"><div>' + evidence(key, id, label) + '</div><strong>' +
    esc(display) + '</strong><small>' + detail + '</small></article>';
}
function table(heads, rows) {
  return '<div class="brief-table"><table><thead><tr>' + heads.map(s => '<th scope="col">' + esc(s) + '</th>').join("") +
    '</tr></thead><tbody>' + rows.map(c => '<tr><th scope="row">' + c[0] + '</th>' +
      c.slice(1).map(x => '<td>' + x + '</td>').join("") + '</tr>').join("") + '</tbody></table></div>';
}
function method(text) {
  return '<p class="brief-method">' + esc(text) + '</p>';
}

function fileLink(key, series, gid, year, label) {
  const url = observationURL(m(key), year, series[key], geo(gid));
  return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(label) + ' ' + icon("external", 12) + '</a>';
}
function lineChart(lines, years, unit, breaks = []) {
  const present = lines.flatMap(l => years.map(y => l.at(y)).filter(Number.isFinite));
  if (!present.length) return '<p class="brief-method">No overlapping observations for this selection.</p>';
  const w = 620, h = 188, left = 56, right = w - 18, top = 16, bottom = h - 27;
  const min = Math.min(...present), max = Math.max(...present), pad = Math.max((max - min) * .1, .5);
  const lo = min - pad, hi = max + pad;
  const start = years[0], end = years.at(-1);
  const x = yr => end === start ? (left + right) / 2 : left + (yr - start) / (end - start) * (right - left);
  const y = val => bottom - (val - lo) / (hi - lo) * (bottom - top);
  const elems = [];
  for (let n = 0; n < 4; n++) {
    const v = lo + n / 3 * (hi - lo);
    elems.push('<line class="brief-guide" x1="' + left + '" x2="' + right + '" y1="' + y(v) + '" y2="' + y(v) +
      '"/><text x="' + (left - 7) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v.toFixed(1) + unit + '</text>');
  }
  const ticks = years.filter((yr, i) => i === 0 || i === years.length - 1 ||
    (i % Math.ceil(years.length / 5) === 0 && years.at(-1) - yr > 1));
  for (const yr of ticks) elems.push('<text x="' + x(yr) + '" y="' + (h - 6) + '" text-anchor="middle">' + yr + '</text>');
  for (const breakAt of breaks.filter(y => y > start && y <= end)) {
    const bx = (x(breakAt - 1) + x(breakAt)) / 2;
    elems.push('<line class="brief-break" x1="' + bx + '" x2="' + bx + '" y1="' + top + '" y2="' + bottom + '"><title>Reporting change in ' + breakAt + '</title></line>');
  }
  const colors = ["#1e7259", "#a26330"];
  lines.forEach((line, i) => {
    let path = "", previous = null, circles = "";
    for (const yr of years) {
      const v = line.at(yr);
      if (!Number.isFinite(v)) continue;
      path += (previous === yr - 1 && !breaks.includes(yr) ? "L" : "M") + x(yr) + "," + y(v);
      circles += '<circle cx="' + x(yr) + '" cy="' + y(v) + '" r="3" fill="' + colors[i] + '"><title>' +
        esc(line.label + " · " + yr + " · " + v.toFixed(1) + unit) + '</title></circle>';
      previous = yr;
    }
    elems.push('<path stroke="' + colors[i] + '" stroke-width="2.5" fill="none" d="' + path + '"/>' + circles);
  });
  return '<figure class="brief-figure"><svg role="img" aria-label="' + esc(lines.map(l => l.label).join(" and ") + ", " + start + " through " + end) +
    '" viewBox="0 0 ' + w + ' ' + h + '">' + elems.join("") + '</svg><figcaption>' +
    lines.map((l, i) => '<span><i style="background:' + colors[i] + '"></i>' + esc(l.label) + '</span>').join("") +
    '</figcaption></figure>';
}

function financeBody(a, b, ga, gb, year) {
  const fy = "FY " + year;
  const ratioTiles = RATIOS.map(([key, label]) => {
    const av = value(a, key, year), bv = value(b, key, year);
    return tile(label, fmt(av, pct, true), esc(geo(gb).name) + ' ' + evidence(key, gb, fmt(bv, pct, true)) +
      ' · ' + signed(diff(av, bv), " pp") + ' gap', key, ga);
  }).join("");
  const drivers = ["state_debt", "state_interest", "state_own_revenue", "state_federal_transfers", "state_general_revenue", "state_direct_spending"];
  const rows = drivers.map(k => {
    const restricted = year === 2022 && ["state_debt", "state_direct_spending"].includes(k);
    return [evidence(k, ga), fmt(value(a, k, year), m(k), true), restricted ? "Definition changed" : signed(yoy(a, k, year)),
      evidence(k, gb, fmt(value(b, k, year), m(k), true))];
  });
  const change = diff(value(a, DEBT, year), value(a, DEBT, year - 1));
  const driverText = year === 2022 ? "The debt definition changed in FY 2022. The chart starts a new segment at that year." :
    Number.isFinite(change) ? 'From FY ' + (year - 1) + ' to FY ' + year + ', ' + geo(ga).name +
      ' debt changed ' + signed(yoy(a, "state_debt", year)) + ' and own-source revenue changed ' + signed(yoy(a, "state_own_revenue", year)) +
      '. Debt relative to own-source revenue moved ' + signed(change, ' percentage points.') :
      'The selected year has no preceding published observation for calculating an annual change.';
  const years = a[DEBT].points.map(p => p[0]).filter(y => y <= year);
  const history = lineChart([{label: geo(ga).name, at: y => value(a, DEBT, y)}, {label: geo(gb).name, at: y => value(b, DEBT, y)}], years, "%", [2022]);
  const source = data.catalog.sources[m(DEBT).source];
  const classLink = source.classificationChange ? ' · <a href="' + esc(source.classificationChange) +
    '" target="_blank" rel="noopener">FY 2022 classification changes ' + icon("external", 12) + '</a>' : "";
  return frame(geo(ga).name + " fiscal capacity", fy + " state-government accounts compared with " + geo(gb).name + ".",
    '<div class="brief-tiles">' + ratioTiles + '</div>' +
    method("Debt compares year-end obligations with one year of own-source revenue. Interest measures annual budget pressure and excludes principal. The federal share measures reliance on federal transfers.") +
    citation(DEBT)) +
    frame("Debt and own-source revenue", "Outstanding debt as a share of own-source general revenue.",
      '<p class="brief-reading">' + esc(driverText) + '</p>' + history +
      method("From FY 2022 Census excludes conduit debt. Fiscal-year boundaries vary by state. Pension obligations, debt maturities, restricted revenue and reserves are outside these ratios.") +
      citation(DEBT, ' · ' + evidence(DEBT, ga, "State history") + ' · ' + evidence(DEBT, gb, "Peer history") + classLink)) +
    frame("Fiscal drivers", fy + " amounts in current dollars. Annual changes use the preceding fiscal year.",
      table(["Measure", geo(ga).name, "Annual change", geo(gb).name], rows) +
      method("Direct general spending excludes transfers paid and several enterprise and trust functions. Its difference from general revenue does not represent a budget surplus. Census also changed its spending classification in FY 2022.") + citation(DEBT));
}

function outputBody(a, b, ga, gb, year) {
  const nominal = yoy(a, "gdp", year), real = value(a, "real_gdp_growth", year);
  const implied = Number.isFinite(nominal) && Number.isFinite(real) && real > -100 ? 100 * ((100 + nominal) / (100 + real) - 1) : null;
  const years = a.real_gdp_growth.points.map(p => p[0]).filter(y => y <= year);
  const text = Number.isFinite(implied) ? geo(ga).name + ' current-dollar output changed ' + signed(nominal) +
    ' and inflation-adjusted output changed ' + signed(real) + '. Together these imply a ' + signed(implied) +
    ' change in the implicit price deflator for local production.' : "An adjacent-year observation is unavailable for this comparison.";
  let result = frame("Production and prices", geo(ga).name + " and " + geo(gb).name + " · calendar year " + year,
    '<div class="brief-tiles">' +
    tile("Nominal GDP", fmt(value(a, "gdp", year), m("gdp"), true), signed(nominal) + ' annual change', "gdp", ga) +
    tile("Real GDP growth", fmt(real, pct, true), esc(geo(gb).name) + ' ' + evidence("real_gdp_growth", gb, fmt(value(b, "real_gdp_growth", year), pct, true)), "real_gdp_growth", ga) +
    tile("Real GDP", fmt(value(a, "real_gdp", year), m("real_gdp"), true), 'Chained 2017 dollars', "real_gdp", ga) + '</div>' +
    '<p class="brief-reading">' + esc(text) + '</p>' +
    method("The implicit GDP price deflator is nominal GDP divided by real GDP. Household cost-of-living comparisons require a consumer price measure.") + citation("gdp"));
  result += frame("Real output growth", "Annual percentage change in chained 2017-dollar GDP.",
    lineChart([{label: geo(ga).name, at: y => value(a, "real_gdp_growth", y)}, {label: geo(gb).name, at: y => value(b, "real_gdp_growth", y)}], years, "%") +
    citation("real_gdp_growth", ' · ' + evidence("real_gdp_growth", ga, "State history") + ' · ' + evidence("real_gdp_growth", gb, "Peer history")));
  if (m("goods_exports") && m("goods_imports")) {
    const keys = ["goods_exports", "goods_imports"];
    const available = keys.some(k => Number.isFinite(value(a, k, year)) || Number.isFinite(value(b, k, year)));
    result += frame("Merchandise trade", "Calendar-year shipments in current dollars.",
      (available ? table(["Trade flow", geo(ga).name, "Annual change", geo(gb).name], keys.map(k =>
        [evidence(k, ga), fmt(value(a, k, year), m(k), true), signed(yoy(a, k, year)), evidence(k, gb, fmt(value(b, k, year), m(k), true))])) :
        '<p class="brief-reading">No merchandise trade observation is available for this year.</p>') +
      method("Exports follow the origin of movement and imports the destination state. Shipping locations can differ from production or final use. These merchandise flows exclude services and interstate trade.") + citation("goods_exports"));
  }
  return result;
}

function housingBody(s, priceKey, year) {
  const countKey = "nyc_house_sales";
  const counts = value(s, countKey, year), price = value(s, priceKey, year);
  const years = yearsFor([[s, countKey], [s, priceKey]]).filter(y => y <= year).reverse();
  const base = years[0];
  const pChange = yoy(s, priceKey, year), vChange = yoy(s, countKey, year);
  const note = Number.isFinite(pChange) && Number.isFinite(vChange) ?
    'The ' + m(priceKey).name.toLowerCase() + ' changed ' + signed(pChange) + ' from ' + (year - 1) + ' while the number of qualifying sales across all three classes changed ' + signed(vChange) + '.' :
    'An adjacent-year observation is unavailable for the annual comparison.';
  return frame("New York City home sales", "Qualifying sales recorded by the NYC Department of Finance, " + year + ".",
    '<div class="brief-tiles brief-two">' +
    tile(m(priceKey).name, fmt(price, m(priceKey)), signed(pChange) + ' annual change · nominal dollars', priceKey, CITY) +
    tile("One- to three-family sales", fmt(counts, m(countKey)), signed(vChange) + ' annual change · citywide', countKey, CITY) + '</div>' +
    '<p class="brief-reading">' + esc(note) + '</p>' +
    method("The city summary includes tax-class 1 sales of one-, two- and three-family homes priced at $200,000 or more. The median belongs to the selected building class. The sales count combines all three. The files combine new and existing homes.") + citation(priceKey)) +
    frame("Sale prices and transaction volume", "Both series indexed to 100 in " + base + ". Each index is relative to its own base-year level.",
      lineChart([{label: m(priceKey).name, at: y => 100 * value(s, priceKey, y) / value(s, priceKey, base)},
        {label: "Sales across all three classes", at: y => 100 * value(s, countKey, y) / value(s, countKey, base)}], years, "") +
      method("Movements in the median can reflect which homes sold as well as price changes. The nominal price threshold also affects how many sales qualify over time.") +
      citation(priceKey, ' · ' + evidence(priceKey, CITY, "Price history") + ' · ' + evidence(countKey, CITY, "Sales history")));
}

function permitsBody(city, state, gid, sid, year) {
  const cname = geo(gid).name, sname = geo(sid).name;
  const units = value(city, PERMIT_TOTAL, year), share = value(city, PERMIT_SHARE, year);
  const gap = diff(share, value(state, PERMIT_SHARE, year));
  const note = city[PERMIT_TOTAL] ? observationNote(m(PERMIT_TOTAL), city[PERMIT_TOTAL], year, units) :
    "The release has no verified permit-office series for this Census place. Its state totals remain available.";
  const mix = ["single_family_units_authorized","two_unit_structure_units","three_four_unit_structure_units","five_plus_units_authorized"];
  const small = (key, id, series) => evidence(key, id, fmt(value(series, key, year), m(key)));
  const rows = [...mix, PERMIT_TOTAL, "reported_authorized_units", "reported_authorized_unit_share"].map(k =>
    [esc(m(k).name), city[k] ? small(k, gid, city) : "—", small(k, sid, state)]);
  const years = state[PERMIT_TOTAL].points.map(p => p[0]).filter(y => y <= year);
  const stateTotal = value(state,PERMIT_TOTAL,year);
  const cityShareText = Number.isFinite(units) && stateTotal > 0 ?
    (100*units/stateTotal).toFixed(1) + "% of " + sname + " authorizations" : "City share unavailable";
  const reading = Number.isFinite(gap) ?
    "Units in buildings with at least five homes accounted for " + fmt(share, pct, true) + " of " + cname +
    " authorizations and " + fmt(value(state, PERMIT_SHARE, year), pct, true) + " in " + sname +
    ". The city’s share " + (gap === 0 ? "matched the state’s." : "was " + Math.abs(gap).toFixed(1) + " percentage points " + (gap > 0 ? "higher." : "lower.")) :
    "A mix comparison requires a published city count and positive total authorizations in both areas.";
  const citationLinks = (city[PERMIT_TOTAL] ? ' · ' + fileLink(PERMIT_TOTAL,city,gid,year,"City permit-office file") : "") +
    ' · ' + fileLink(PERMIT_TOTAL,state,sid,year,"State annual file");
  return frame("Housing permits in " + cname, year + " · " + titleGeo(geo(gid)) + " and " + sname + " statewide, including the city.",
    '<div class="brief-tiles">' + tile("Authorized homes",fmt(units,m(PERMIT_TOTAL)),esc(cityShareText),PERMIT_TOTAL,gid) +
    tile("Homes in 5+ unit buildings",fmt(value(city,"five_plus_units_authorized",year),m(PERMIT_TOTAL)),
      "Authorized units in larger buildings","five_plus_units_authorized",gid) +
    tile("5+ unit share statewide",fmt(value(state,PERMIT_SHARE,year),pct,true),
      evidence(PERMIT_SHARE,sid,sname + " history"),PERMIT_SHARE,sid) + '</div><p class="brief-reading">' + esc(reading) + '</p>' +
    (note ? method(note) : "") + method("These are final Census authorizations for new privately owned housing in permit-issuing areas. An authorization can expire before construction begins. The survey does not track sales or completions.") +
    citation(PERMIT_TOTAL,citationLinks)) +
    frame("Mix of authorized homes","Share of all authorized units in structures with at least five homes.",
      lineChart([{label:cname,at:y=>value(city,PERMIT_SHARE,y)},{label:sname + " statewide",at:y=>value(state,PERMIT_SHARE,y)}],
        years,"%",m(PERMIT_SHARE).breaks) +
      method("Buildings with two to four homes appear separately below. The survey universe changed in 2014 and began annual updates in 2023. Census revised monthly imputation in 2025.")) +
    frame("Authorization counts and reporting",year + " units by structure size. Reported-only counts exclude Census imputations.",
      table(["Measure",cname,sname + " statewide"],rows) + citation(PERMIT_TOTAL,citationLinks));
}

function municipalBody(series, gid, config, year) {
  const {revenue, ratio, service, denominator, stateAid, federalAid} = config;
  const name = geo(gid).name;
  const amount = key => fmt(value(series,key,year),m(key));
  const a = value(series,stateAid,year), b = value(series,federalAid,year), r = value(series,revenue,year);
  const aidShare = Number.isFinite(a) && Number.isFinite(b) && r > 0 ? 100*(a+b)/r : null;
  const serviceShare = value(series,ratio,year);
  const years = series[revenue].points.map(p=>p[0]).filter(y=>y<=year);
  const previous = years.filter(y => Number.isFinite(value(series,revenue,y))).at(-1);
  const coverage = previous != null && previous < year ? " The latest published revenue for this city is FY " + previous + "." : "";
  const notes = new Set();
  const keys = [...new Set([revenue,service,denominator,ratio,stateAid,federalAid,...config.additional])].filter(k=>m(k));
  const rows = keys.map(key => {
    const v = value(series,key,year);
    const s = series[key];
    const note = s ? observationNote(m(key),s,year,v) : "No series for this government in this release.";
    if (s?.note) notes.add(s.note);
    if (note && v !== null) notes.add(note);
    return [evidence(key,gid,m(key).name), amount(key),
      v === null ? esc(note || "No published observation for this fiscal year.") : fileLink(key,series,gid,year,"Source")];
  });
  const denomLabel = denominator===revenue ? "reported revenue" : "city tax collections";
  const reading = Number.isFinite(serviceShare) ?
    "Each $100 of " + denomLabel + " corresponded to $" + serviceShare.toFixed(2) + " of " + (config.source==="nyc_ibo_history" ? "adjusted " : "") +
    "debt service in FY " + year + "." :
    "The source lacks the inputs needed to express debt service per $100 of " + denomLabel + " for this fiscal year." + coverage;
  const ratioHistory = lineChart([{label:"Debt service / " + denomLabel,at:y=>value(series,ratio,y)}],years,"%",m(ratio).breaks);
  return frame(name + " city finances","FY " + year + " · " + config.scope,
    '<div class="brief-tiles">' + tile("Revenue",fmt(r,m(revenue),true),esc(m(revenue).name),revenue,gid) +
    tile("Debt service",fmt(value(series,service,year),m(service),true),evidence(ratio,gid,fmt(serviceShare,pct,true) + " of " + denomLabel),service,gid) +
    '<article class="brief-tile"><div>State and federal revenue share</div><strong>' + esc(Number.isFinite(aidShare) ? aidShare.toFixed(1) + "%" : "—") +
    '</strong><small>' + evidence(stateAid,gid,"State receipts") + ' + ' + evidence(federalAid,gid,"federal receipts") + ' as a share of ' +
    evidence(revenue,gid,"revenue") + '</small></article></div><p class="brief-reading">' + esc(reading) + '</p>' +
    method(config.debtNote) + Array.from(notes,method).join("") + citation(revenue,' · ' + fileLink(revenue,series,gid,year,"Revenue source"))) +
    frame("Debt service through time","Debt service as a percentage of the same government’s " + denomLabel + ".",ratioHistory +
      (m(ratio).breaks?.length ? method("Breaks mark changes in the state’s debt-service form in FY " + m(ratio).breaks.join(" and FY ") + ".") : "") +
      citation(ratio,' · ' + evidence(service,gid,"Debt-service history") + ' · ' + evidence(denominator,gid,"Denominator history"))) +
    frame("City filing detail","FY " + year + " amounts in current dollars. Blank source fields appear as dashes.",
      table(["Reported item","Amount or share","Source or gap"],rows));
}

export async function briefs() {
  const el = document.createElement("div");
  el.className = "briefs";
  const state = {topic: "fiscal", primary: "state:06", peer: "state:48", year: null, price: "nyc_price_01",
    permitCity:"place:0644000", municipalCity:"place:0644000"};
  const fiscalPlaces = await metricData(DEBT);
  const cities = Object.values(data.catalog.geographies).filter(g=>g.type==="city").sort((a,b)=>titleGeo(a).localeCompare(titleGeo(b)));
  const accounts = CITY_ACCOUNTS.filter(c=>m(c.ratio) && m(c.revenue));
  const topics = TOPICS.filter(([k])=>(k!=="permits" || m(PERMIT_TOTAL)) && (k!=="municipal" || accounts.length));
  let request = 0;
  function controls(states, years, year, housing) {
    const entries = states.map(s => [s.id, s.name]);
    if (housing) return selector("Building class", "price", [["nyc_price_01", "One-family homes"], ["nyc_price_02", "Two-family homes"], ["nyc_price_03", "Three-family homes"]], state.price) + periodControl(years, year);
    return selector("State", "primary", entries, state.primary) +
      selector("Comparison state", "peer", entries.filter(([k]) => k !== state.primary), state.peer) +
      periodControl(years, year, state.topic === "fiscal");
  }
  async function stateOrSales() {
    const housing = state.topic === "housing", fiscal = state.topic === "fiscal";
    const states = Object.values(data.catalog.geographies).filter(g => g.type === "state" && (!fiscal || fiscalPlaces[g.id]))
      .sort((a,b) => a.name.localeCompare(b.name));
    const allowed = new Set(states.map(g => g.id));
    if (!allowed.has(state.primary)) state.primary = "state:06";
    if (!allowed.has(state.peer) || state.peer === state.primary) state.peer = state.primary === "state:48" ? "state:06" : "state:48";
    const [a,b] = housing ? [await geoData(CITY), null] : await Promise.all([geoData(state.primary),geoData(state.peer)]);
    const channels = housing ? [[a, "nyc_house_sales"], [a, state.price]] : fiscal ?
      RATIOS.flatMap(([k]) => [[a,k],[b,k]]) : [[a,"gdp"],[b,"gdp"],[a,"real_gdp_growth"],[b,"real_gdp_growth"]];
    const years = yearsFor(channels);
    const year = chooseYear(state.year, years);
    const body = year == null ? '<p class="empty panel">No common reporting year is available for these selections.</p>' : housing ?
      housingBody(a, state.price, year) : fiscal ? financeBody(a, b, state.primary, state.peer, year) : outputBody(a, b, state.primary, state.peer, year);
    return {body, year, settings:controls(states, years, year, housing)};
  }
  async function permitSelection() {
    const gid=state.permitCity, sid="state:"+gid.slice(6,8);
    if (geo(sid)?.abbr!==geo(gid).state) throw Error("Place and state identifiers disagree.");
    const [city,region]=await Promise.all([geoData(gid),geoData(sid)]);
    const years=region[PERMIT_TOTAL].points.map(p=>p[0]).sort((a,b)=>b-a);
    const year=chooseYear(state.year,years);
    const settings=selector("Census place","permitCity",cities.map(g=>[g.id,titleGeo(g)]),gid) + periodControl(years,year);
    return {settings, year, body:permitsBody(city,region,gid,sid,year)};
  }
  async function municipalSelection() {
    const byAccount=await Promise.all(accounts.map(c=>metricData(c.revenue)));
    const eligible=cities.filter(g=>byAccount.some(index=>g.id in index));
    const gid=eligible.some(g=>g.id===state.municipalCity) ? state.municipalCity : eligible[0].id;
    const config=accounts[byAccount.findIndex(index=>gid in index)];
    const series=await geoData(gid);
    const years=series[config.revenue].points.map(p=>p[0]).sort((a,b)=>b-a);
    const year=chooseYear(state.year,years);
    const settings=selector("City government","municipalCity",eligible.map(g=>[g.id,titleGeo(g)]),gid) + periodControl(years,year,true);
    return {settings, year, body:municipalBody(series,gid,config,year)};
  }
  async function render() {
    const serial = ++request;
    const {body,year,settings}=await (state.topic==="permits" ? permitSelection() : state.topic==="municipal" ? municipalSelection() : stateOrSales());
    if (serial!==request) return;
    state.year=year;
    const focusKey = el.contains(document.activeElement) ? document.activeElement.dataset.key || document.activeElement.dataset.topic : null;
    el.innerHTML = '<div class="heading"><div><h1>Research briefs</h1><p>Explore public finances, economic production and housing activity.</p></div></div>' +
      '<div class="brief-tabs" role="group" aria-label="Analysis topic">' + topics.map(([key, ic, label]) =>
        '<button type="button" data-topic="' + key + '" aria-pressed="' + (key === state.topic) + '">' + icon(ic, 16) + esc(label) + '</button>').join("") +
      '</div><div class="brief-controls" role="group" aria-label="Analysis settings">' + settings +
      '</div><div class="brief-stack">' + body + '</div>';
    if (focusKey) el.querySelector('[data-key="' + focusKey + '"], [data-topic="' + focusKey + '"]')?.focus({preventScroll:true});
  }
  function refresh() {
    render().catch(error => {
      const target = el.querySelector(".brief-stack");
      if (target) target.textContent = "Unable to load the selected data. " + error.message;
    });
  }
  el.addEventListener("atlas-language", refresh);
  el.addEventListener("change", event => {
    const key = event.target.dataset.key;
    if (!["primary", "peer", "year", "price", "permitCity", "municipalCity"].includes(key)) return;
    if (key === "primary" && state.peer === event.target.value) state.peer = state.primary;
    state[key] = key === "year" ? Number(event.target.value) : event.target.value;
    refresh();
  });
  el.addEventListener("click", event => {
    const topic = event.target.closest("button[data-topic]")?.dataset.topic;
    if (!topic || topic === state.topic) return;
    state.topic = topic;
    state.year = null;
    refresh();
  });
  await render();
  return {el};
}
