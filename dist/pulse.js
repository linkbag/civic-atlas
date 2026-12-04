import {data, esc, icon, options, csv, sourceLink} from "./data.js";

import {isChinese} from "./locale-runtime.js";
const months = Object.fromEntries(["en-US","zh-CN"].map(lang=>[lang,new Intl.DateTimeFormat(lang,{month:"long",year:"numeric",timeZone:"UTC"})]));
function pretty(period){
  if(period.includes("Q")){
    const [year,q]=period.split("-Q");
    return isChinese()?year+"年第"+q+"季度":year+" Q"+q;
  }
  return months[isChinese()?"zh-CN":"en-US"].format(new Date(period+"-01T00:00:00Z"));
}
const signed = (n, suffix) => Number.isFinite(n) ? (n > 0 ? "+" : "") + n.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1") + suffix : "—";

function change(value, base, rate) {
  if (!Number.isFinite(value) || !Number.isFinite(base)) return null;
  if (rate) return value - base;
  return base ? 100 * (value / base - 1) : null;
}
function control(title, name, entries, selected) {
  return '<label>' + esc(title) + '<select data-pulse="' + name + '" aria-label="' + esc(title) + '">' +
    options(entries, selected) + '</select></label>';
}
function precise(value, metric) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {maximumFractionDigits: 2}).format(value) +
    (metric.unit === "%" ? "%" : "");
}
function timeline(points, metric, end) {
  const shown = points.slice(0, end + 1), vals = shown.map(p => p[1]).filter(Number.isFinite);
  if (!vals.length) return '<p>No published observation before this period.</p>';
  const w = window.matchMedia("(max-width: 650px)").matches ? 448 : 780;
  const h = 225, l = 52, r = w - 27, t = 18, b = 191;
  let min = Math.min(...vals), max = Math.max(...vals);
  const pad = Math.max((max - min) * .10, metric.unit === "%" ? .15 : 1);
  min -= pad; max += pad;
  const x = i => end === 0 ? (r + l) / 2 : l + i / end * (r - l);
  const y = v => b - (v - min) / (max - min) * (b - t);
  const markup = [];
  for (let tick = 0; tick < 5; tick++) {
    const v = min + (max - min) * tick / 4, py = y(v);
    markup.push('<path d="M' + l + ' ' + py + 'H' + r + '" class="pulse-gridline"/><text x="' + (l - 6) +
      '" y="' + (py + 4) + '" text-anchor="end">' + v.toFixed(1) + (metric.unit === "%" ? "%" : "") + '</text>');
  }
  const step = Math.max(1, Math.round(end / 4));
  const labels = shown.map(([p], i) => i).filter(i => i === 0 || i === end || (i % step === 0 && i + step * .55 < end));
  for (const i of labels) markup.push('<text x="' + x(i) + '" y="214" text-anchor="middle">' + esc(shown[i][0]) + '</text>');
  let d = "", marks = "", prev = -Infinity;
  shown.forEach(([period, v], i) => {
    if (!Number.isFinite(v)) {
      marks += '<path class="pulse-missing" d="M' + x(i) + ' ' + t + ' V' + b + '"><title>' + esc(pretty(period) + " · unavailable") + '</title></path>';
      return;
    }
    d += (prev === i - 1 ? "L" : "M") + x(i) + "," + y(v);
    marks += '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="' + (i === end ? 4.5 : 2.1) + '"><title>' +
      esc(pretty(period) + " · " + precise(v, metric)) + '</title></circle>';
    prev = i;
  });
  markup.push('<path d="' + d + '" fill="none" stroke="#1b6c53" stroke-width="2.3" stroke-linejoin="round"/>' + marks);
  return '<svg class="pulse-chart" role="img" aria-label="' + esc(metric.name + " from " + pretty(shown[0][0]) + " to " + pretty(shown.at(-1)[0])) +
    '" viewBox="0 0 ' + w + ' ' + h + '">' + markup.join("") + '</svg>';
}
const includesPeriod = (spans, p) => spans?.some(([start, end]) => start <= p && p <= end);
function origin(series, period, value) {
  const retained = series.retainedReleases?.find(r => includesPeriod(r.periods, period));
  if (retained) return "Retained from atlas release " + retained.release;
  if (includesPeriod(series.partnerCoverage, period)) return "Washington ESD LAUS";
  if (!series.apiCoverage) return series.metric === "unemployment_sa_monthly" ? "BLS public API" : "FHFA state table";
  if (includesPeriod(series.apiCoverage, period)) return "BLS public API";
  return value !== null || series.footnotes?.[period] ? (series.metric === "unemployment_sa_monthly" ? "BLS state bulk file" : "BLS city bulk file") : "No published value";
}
function sourceEvidence(source, metric, series, geo, period) {
  const sid = series.sourceSeriesId || (metric.frequency === "Monthly" && geo.type === "state" ? "LASST" + geo.id.slice(-2) + "0000000000003" : "");
  const direct = sid ? "https://data.bls.gov/timeseries/" + sid :
    source.artifacts.find(a => a.url.endsWith("hpi_po_state.txt"))?.url;
  const partner = includesPeriod(series.partnerCoverage, period) && series.partnerUrl ?
    '<a class="source-link" href="' + esc(series.partnerUrl) + '" target="_blank" rel="noopener">Washington ESD workbook ' + icon("external",12) + '</a>' : "";
  return '<div class="pulse-source">' + sourceLink(source) +
    (direct ? '<a class="source-link" href="' + esc(direct) + '" target="_blank" rel="noopener">' +
      (sid || (metric.frequency === "Quarterly" ? "State index table" : "Source table")) + ' ' + icon("external", 12) + '</a>' : "") + partner + '</div>';
}

export async function pulse(requestedGeo, requestedMetric) {
  const path = data.base + "pulse.json";
  const response = await fetch(path);
  if (!response.ok) throw new Error("The monitor dataset could not be loaded (" + response.status + ")");
  const bundle = await response.json();
  const el = document.createElement("div");
  el.className = "pulse-view";
  const metricMap = Object.fromEntries(bundle.metrics.map(v => [v.id,v]));
  const sourceMap = Object.fromEntries(bundle.sources.map(source=>[source.id,
    source.name.includes("Â·")?{...source,name:source.name.replaceAll("Â·","·")}:source]));
  const geos = [...bundle.geographies].sort((a,b) => a.name.localeCompare(b.name));
  const geoMap = Object.fromEntries(geos.map(v => [v.id,v]));
  const seriesMap = new Map(bundle.series.map(v => [v.geo + "/" + v.metric,v]));
  if (requestedGeo && !geoMap[requestedGeo]) {
    const profile = data.catalog.geographies[requestedGeo];
    if (!profile) throw Error("Unknown geography");
    el.innerHTML = '<div class="heading"><div><h1>Release monitor</h1><p>' + esc(profile.officialName || profile.name) +
      '</p></div></div><section class="pulse-panel panel"><h2>No series for this geography</h2><p class="pulse-description">' +
      (profile.type === "city" ? "BLS has no exact whole-place match for this pilot geography." : "This monitor covers state and city series.") +
      '</p><a class="source-link" href="#profile/' + encodeURIComponent(requestedGeo) + '">Open annual profile</a></section>';
    return {el};
  }
  const state = {geo: requestedGeo || "state:06", metric: requestedMetric || "", period: "", allRows: false, filter: ""};
  if (requestedMetric && !seriesMap.has(state.geo + "/" + requestedMetric)) throw Error("This indicator is unavailable for the requested geography");
  const scope = () => geoMap[state.geo].type;
  const geoLabel = g => g.type === "city" ? g.name + ", " + g.state : g.name;
  const eligible = () => bundle.metrics.filter(v => seriesMap.has(state.geo + "/" + v.id));
  const remembered = {state: "state:06", city: geoMap["place:3651000"] ? "place:3651000" : geos.find(v => v.type === "city")?.id};
  remembered[scope()] = state.geo;
  function selected() {
    if (!seriesMap.has(state.geo + "/" + state.metric)) state.metric = eligible()[0].id;
    const metric = metricMap[state.metric], geo = geoMap[state.geo], series = seriesMap.get(state.geo + "/" + state.metric);
    return {metric, geo, series, source: sourceMap[metric.source]};
  }
  function render() {
    const {metric, geo, series, source} = selected();
    const focus = el.contains(document.activeElement) ? document.activeElement.dataset.pulse : null;
    const points = series.points, monthly = metric.frequency === "Monthly", rate = metric.unit === "%";
    let i = points.findIndex(p => p[0] === state.period);
    if (i < 0) {
      const lastValid = points.findLastIndex(p => Number.isFinite(p[1]));
      i = lastValid < 0 ? points.length - 1 : lastValid;
    }
    const [period, value] = points[i];
    state.period = period;
    data.pulseScope={geo:state.geo,metric:metric.id,period,name:metric.name,place:geo.name,unit:metric.unit,
      sourceUrl:source.url,sourceName:source.name,frequency:metric.frequency,points:series.points,gaps:series.gaps||{}};
    document.dispatchEvent(new Event("atlas-selection"));
    const recent = points.slice(0, i + 1).reverse(), shown = state.allRows ? recent : recent.slice(0,12);
    const previous = change(value, points[i-1]?.[1], rate);
    const annual = change(value, points[i - (monthly ? 12 : 4)]?.[1], rate);
    const suffix = rate ? " pp" : "%";
    const note = series.footnotes?.[period] || (value === null ? "No published observation for this period." : "");
    const gap = points.slice(0,i+1).some(p => p[1] === null);
    const city = scope() === "city", adjustment = metric.adjustment || "Seasonally adjusted";
    const quota = city ? bundle.validation.cityApi : bundle.validation.stateApi;
    const cityStates = new Set(geos.filter(g => g.type === "city").map(g => g.state));
    const labels = new Map();
    for (const g of geos) labels.set(geoLabel(g), (labels.get(geoLabel(g)) || 0) + 1);
    const available = geos.filter(g => g.type === scope() && (!city || !state.filter || g.state === state.filter))
      .map(g => [g.id, geoLabel(g) + (labels.get(geoLabel(g)) > 1 ? " · " + g.id.split(":")[1] : "")]);
    const input = control("Geography level", "scope", [["state","States and DC"], ...(remembered.city ? [["city","Cities and places"]] : [])], scope()) +
      (city ? control("Filter cities by state", "filter", [["","All states"],
        ...geos.filter(g => g.type === "state" && cityStates.has(g.abbr)).map(g => [g.abbr,g.name])], state.filter) : "") +
      control(city ? "City or place" : "State", "geo", available, geo.id) +
      control("Indicator", "metric", eligible().map(v => [v.id,v.name]), metric.id) +
      control("Period", "period", [...points].reverse().map(([p,v]) => [p, pretty(p) + (v === null ? " · unavailable" : "")]), period);
    const rows = shown.map(([p, v]) => '<tr><th scope="row">' + esc(pretty(p)) + '</th><td>' +
      esc(precise(v,metric)) + '</td><td>' + esc(series.footnotes?.[p] || (v == null ? "Unavailable" : "Published" + (metric.id === "house_price_yoy_quarterly" ? " index calculation" : ""))) + '</td></tr>').join("");
    const coverage = bundle.validation.cityGeographies ? 'Monthly unemployment for states and ' + bundle.validation.cityGeographies +
      ' large Census places, alongside quarterly state house prices.' : 'Monthly labor and quarterly housing indicators for all 50 states and the District of Columbia.';
    el.innerHTML = '<div class="heading"><div><h1>Release monitor</h1><p>' + coverage + '</p></div><button type="button" class="secondary" data-pulse="csv">' +
      icon("download",16) + ' Export series</button></div><div class="pulse-controls">' + input + '</div>' +
      '<section class="pulse-panel panel"><div class="pulse-head"><div><span class="eyebrow">' + esc(geoLabel(geo) + " · " + metric.frequency) +
      '</span><h2>' + esc(metric.name) + '</h2></div><span class="topic">' + esc(adjustment) + '</span></div>' +
      '<div class="pulse-stats"><div><small>' + esc(pretty(period)) + '</small><strong>' + esc(precise(value, metric)) +
      '</strong></div><div><small>Change from previous ' + (monthly ? "month" : "quarter") + '</small><strong>' + esc(signed(previous, suffix)) +
      '</strong></div><div><small>Change from a year earlier</small><strong>' + esc(signed(annual, suffix)) + '</strong></div></div>' +
      (note ? '<p class="pulse-flag">' + esc(note) + '</p>' : "") + timeline(points, metric, i) +
      (gap ? '<p class="pulse-gap-caption"><i></i> Dashed marker indicates an unavailable observation.</p>' : "") +
      '<p class="pulse-description">' + esc(metric.description) + '</p>' + (series.note ? '<p class="pulse-description">' + esc(series.note) + '</p>' : "") +
      (city ? '<p class="pulse-geography">' + esc(geo.officialName || geoLabel(geo)) + ' · Census GEOID ' + esc(geo.id.slice(6)) +
        ' · Latest acquired rate ' + esc(pretty(series.latestValidPeriod)) + ' · ' + esc(origin(series,period,value)) + '</p>' : "") +
      (quota?.deferredSeries?.includes(series.sourceSeriesId) ?
        '<p class="pulse-flag">The BLS daily API limit deferred the revision check for this series. The latest acquired observation is selected when you open this geography.</p>' : "") +
      sourceEvidence(source,metric,series,geo,period) + '</section><div class="section-line"><h2>Period observations</h2><small>' +
      shown.length + ' of ' + recent.length + ' through ' + esc(period) + '</small></div><section class="panel pulse-table"><table><thead><tr>' +
      '<th>Period</th><th>Value (' + esc(metric.unit) + ')</th><th>Release note</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (recent.length > 12 ? '<button type="button" class="pulse-more" data-pulse="more">' +
        (state.allRows ? "Show latest 12" : "Show all " + recent.length + " periods") + '</button>' : "") + '</section>';
    if (focus) el.querySelector('[data-pulse="' + focus + '"]')?.focus({preventScroll:true});
  }
  el.addEventListener("atlas-language", render);
  el.addEventListener("change", e => {
    const key = e.target.dataset.pulse;
    if (!["geo","metric","period","scope","filter"].includes(key)) return;
    const choice = e.target.value;
    if (key === "scope") {
      state.geo = remembered[choice];
      state.filter = "";
      state.period = "";
    } else if (key === "filter") {
      state.filter = choice;
      if (choice && geoMap[state.geo].state !== choice) {
        state.geo = geos.find(g => g.type === "city" && g.state === choice).id;
        state.period = "";
      }
    } else {
      if (key === "geo" || (key === "metric" && metricMap[state.metric].frequency !== metricMap[choice].frequency)) state.period = "";
      state[key] = choice;
    }
    remembered[scope()] = state.geo;
    state.allRows = false;
    render();
  });
  el.addEventListener("click", e => {
    const action = e.target.closest("button")?.dataset.pulse;
    if (action === "more") {state.allRows = !state.allRows;render();}
    if (action === "csv") {
      const {metric, geo, series, source} = selected();
      csv("civic-atlas-" + geo.id.replace(":","-") + "-" + metric.id + ".csv", [
        ["geography_id","geography","indicator","frequency","adjustment","period","value","unit","release_note","source","source_url","atlas_release","source_series","source_record"],
        ...series.points.map(([p,v]) => [geo.id,geoLabel(geo),metric.name,metric.frequency,metric.adjustment || "Seasonally adjusted",p,v,metric.unit,
          series.footnotes?.[p] || series.note || (v === null ? "Unavailable" : ""),source.name,
          includesPeriod(series.partnerCoverage, p) ? series.partnerUrl : source.url,data.release.release,series.sourceSeriesId || "",origin(series,p,v)])
      ]);
    }
  });
  render();
  return {el};
}
