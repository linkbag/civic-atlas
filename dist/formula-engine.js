// Annual formula language, version 1. Store expressions and their bindings;
// syntax trees are private to the compiler and never executed as JavaScript.
export const FORMULA_VERSION = 1;
const programs = new WeakMap();
const MAX_WINDOW = 50;
const MAX_LOOKBACK = 100;
const MAX_YEARS = 400;
const conversionTargets = new Map([
  ["to_km", ["km", 1]], ["to_miles", ["mi", 1]],
  ["to_km2", ["km", 2]], ["to_mi2", ["mi", 2]]
]);
const functions = new Set(["lag", "change", "pct_change", "moving_avg", "convolve",
  "rolling_corr", "share", "percent", "permille", ...conversionTargets.keys()]);

export class FormulaError extends Error {
  constructor(code, message, position = null) {
    super(message);
    this.name = "FormulaError";
    this.code = code;
    this.position = position;
  }
}
function fail(code, message, position) { throw new FormulaError(code, message, position); }

function tokenize(expression) {
  if (typeof expression !== "string" || !expression.trim())
    fail("empty_expression", "Enter an expression.");
  if (expression.length > 1200) fail("expression_limit", "Limit the expression to 1,200 characters.");
  const tokens = [], token = /\s+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*|[+*/(),-]/gy;
  let at = 0;
  while (at < expression.length) {
    token.lastIndex = at;
    const match = token.exec(expression);
    if (!match) fail("invalid_token", "Unexpected character at column " + (at + 1) + ".", at);
    if (!/^\s/.test(match[0])) tokens.push({ text: match[0], at });
    if (tokens.length > 256) fail("expression_limit", "Limit the expression to 256 tokens.", at);
    at = token.lastIndex;
  }
  tokens.push({ text: "", at });
  return tokens;
}

// The visual editor uses compiler positions so scientific notation and identifiers stay intact.
export function formulaTokens(expression) {
  return expression.trim() ? tokenize(expression).slice(0, -1) : [];
}

function parse(expression) {
  const tokens = tokenize(expression);
  let i = 0, count = 0;
  function node(op, at, parts = {}) {
    if (++count > 128) fail("expression_limit", "The expression is too complex.", at);
    return { op, at, ...parts };
  }
  function expect(text) {
    if (tokens[i].text !== text) fail("syntax", "Expected '" + text + "' at column " + (tokens[i].at + 1) + ".", tokens[i].at);
    i++;
  }
  function value(depth) {
    if (depth > 32) fail("expression_limit", "Use at most 32 nested operations.");
    const { text, at } = tokens[i];
    if (text === "-" || text === "+") {
      i++;
      return node(text === "-" ? "negate" : "positive", at, { args: [value(depth + 1)] });
    }
    if (text === "(") {
      i++;
      const result = binary(0, depth + 1);
      expect(")");
      return result;
    }
    if (/^[\d.]/.test(text)) {
      const number = Number(text);
      if (!Number.isFinite(number)) fail("non_finite", "Use a finite numeric constant.", at);
      i++;
      return node("literal", at, { number });
    }
    if (!/^[A-Za-z_]/.test(text)) fail("syntax", "Expected an indicator, number or '(' at column " + (at + 1) + ".", at);
    i++;
    if (tokens[i].text !== "(") return node("variable", at, { name: text });
    if (!functions.has(text)) fail("unknown_function", "Unknown function: " + text + ".", at);
    i++;
    const args = [];
    if (tokens[i].text !== ")") {
      for (;;) {
        args.push(binary(0, depth + 1));
        if (tokens[i].text !== ",") break;
        i++;
      }
    }
    expect(")");
    return node(text, at, { args });
  }
  function binary(precedence, depth) {
    let left = value(depth);
    for (;;) {
      const { text, at } = tokens[i];
      const priority = text === "+" || text === "-" ? 1 : text === "*" || text === "/" ? 2 : 0;
      if (priority <= precedence) break;
      i++;
      left = node(text, at, { args: [left, binary(priority, depth + 1)] });
    }
    return left;
  }
  const root = binary(0, 0);
  if (tokens[i].text) fail("syntax", "Unexpected token at column " + (tokens[i].at + 1) + ".", tokens[i].at);
  return root;
}

// Resolve dependencies through the same grammar used for evaluation, before a
// workstation reads potentially large geography shards.
export function formulaInputs(expression) {
  const names = new Set();
  function visit(node) {
    if (node.op === "variable") names.add(node.name);
    for (const child of node.args || []) visit(child);
  }
  visit(parse(expression));
  return [...names];
}

// Physical dimensions and publication basis travel independently of display
// scale. Offsetting currencies or price bases requires a separate conversion
// series, such as a documented CNY/USD exchange rate.
function makeUnit(dimensions = new Map(), scale = 1, label) {
  const powers = [...dimensions].filter(([, n]) => n).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const product = entries => entries.map(([s, n]) => s + (Math.abs(n) === 1 ? "" : Math.abs(n) === 2 ? "²" : "^" + Math.abs(n))).join("·");
  const numerator = product(powers.filter(([, n]) => n > 0));
  const denominator = product(powers.filter(([, n]) => n < 0));
  const display = denominator ? (numerator || "1") + " / " + (denominator.includes("·") ? "(" + denominator + ")" : denominator) : numerator || "ratio";
  return { dimensions: new Map(powers), scale, label: label || display, key: JSON.stringify([scale, powers]) };
}
const fraction = makeUnit();
const percent = makeUnit(new Map(), 0.01, "%");
const permille = makeUnit(new Map(), 0.001, "per 1,000");
const correlation = makeUnit(new Map(), 1, "Pearson r");
// Length keys remain distinct so additions and chart comparisons require the
// same raw scale. Only an explicit conversion applies these SI factors.
const metersPerLength = new Map([["m",1],["km",1000],["ft",0.3048],["mi",1609.344]]);
const lengthNames = new Map();
for(const [key, names] of [
  ["m",["m","meter","meters","metre","metres","米"]],
  ["km",["km","kilometer","kilometers","kilometre","kilometres","千米","公里"]],
  ["ft",["ft","foot","feet","英尺"]],
  ["mi",["mi","mile","miles","英里"]]
]) for(const name of names) lengthNames.set(name,key);

function physicalUnit(label){
  const square = /^(?:square\s+|sq\.?\s*|平方)(.+)$|^(.+?)(?:\^?2|²)$/u.exec(label);
  const base = lengthNames.get((square ? square[1] || square[2] : label).trim());
  return base ? makeUnit(new Map([[base,square ? 2 : 1]])) : null;
}
function convertPhysicalUnit(source, node){
  const [target,power] = conversionTargets.get(node.op);
  let degree = 0, factor = 1;
  const mismatch = () => fail("unit_mismatch", node.op+" needs "+(power===1?"a length":"an area")+
    " in recognized physical units; received "+source.label+".", node.at);
  for(const [base,exponent] of source.dimensions){
    if(!metersPerLength.has(base)) mismatch();
    degree += exponent;
    factor *= (metersPerLength.get(base)/metersPerLength.get(target)) ** exponent;
  }
  if(degree !== power) mismatch();
  if(!Number.isFinite(factor) || factor===0)fail("non_finite","Unit conversion exceeds the numeric range.",node.at);
  node.factor=factor;
  return makeUnit(new Map([[target,power]]));
}
function combineUnits(a, b, sign) {
  if (!b.dimensions.size && b.scale === 1) return a;
  if (sign === 1 && !a.dimensions.size && a.scale === 1) return b;
  const dimensions = new Map(a.dimensions);
  for (const [key, exponent] of b.dimensions) dimensions.set(key, (dimensions.get(key) || 0) + sign * exponent);
  return makeUnit(dimensions);
}
function readUnit(def, at) {
  if (!def || typeof def.unit !== "string" || !def.unit.trim())
    fail("missing_unit", "An input indicator is missing its unit.", at);
  let label = def.unit.trim();
  if (label.includes("/")) {
    const [top, ...bottom] = label.split("/").map(part => part.trim());
    if (!top || bottom.some(part => !part)) fail("missing_unit", "Incomplete compound unit: " + label + ".", at);
    let unit = readUnit({...def,unit:top}, at);
    for (const part of bottom) unit = combineUnits(unit,readUnit({unit:part},at),-1);
    return unit;
  }
  const alias = label.toLowerCase();
  if (["%", "percent", "percentage"].includes(alias)) return percent;
  if (["per 1,000", "per 1000", "‰", "permille"].includes(alias)) return permille;
  if (["ratio", "1", "fraction", "dimensionless"].includes(alias)) return fraction;
  if (["people","person","persons","residents"].includes(alias)) label = "people";
  if (def.basis !== undefined && typeof def.basis !== "string") fail("invalid_basis", "Indicator basis must be text.", at);
  const basis = def.basis?.trim();
  const physical = physicalUnit(alias);
  if (physical && (!basis || ["none","n/a","not applicable","不适用"].includes(basis.toLowerCase())))return physical;
  if (basis && !["current", "nominal", "current prices"].includes(basis.toLowerCase()))
    label += " (" + basis + ")";
  return makeUnit(new Map([[label, 1]]));
}

function numericConstant(node) {
  if (node.op === "literal") return node.number;
  if (node.op === "positive" || node.op === "negate") {
    const v = numericConstant(node.args[0]);
    return node.op === "negate" ? -v : v;
  }
  if (["+", "-", "*", "/"].includes(node.op)) {
    const a = numericConstant(node.args[0]), b = numericConstant(node.args[1]);
    return node.op === "+" ? a + b : node.op === "-" ? a - b : node.op === "*" ? a * b : a / b;
  }
  return NaN;
}
function arity(node, min, max = min) {
  if (node.args.length < min || node.args.length > max)
    fail("arity", node.op + " expects " + (min === max ? min : min + "–" + max) + " arguments.", node.at);
}
function windowSize(node, index, min) {
  const n = index < node.args.length ? numericConstant(node.args[index]) : 1;
  if (!Number.isInteger(n) || n < min || n > MAX_WINDOW)
    fail("window", node.op + " needs a constant whole number from " + min + " to " + MAX_WINDOW + ".", node.at);
  return n;
}

export function compileFormula(expression, variables) {
  const root = parse(expression);
  const used = new Map();
  function type(node) {
    const {op, args = [], at} = node;
    node.lookback = 0;
    if (op === "literal") return node.unit = fraction;
    if (op === "variable") {
      if (!variables || !Object.hasOwn(variables, node.name)) fail("unknown_variable", "Unknown indicator: " + node.name + ".", at);
      const def = variables[node.name];
      used.set(node.name, { unit: def?.unit, reason: def?.unavailableReason });
      return node.unit = readUnit(def, at);
    }
    const argUnits = args.map(type), [a, b] = argUnits;
    node.lookback = Math.max(0, ...args.map(x => x.lookback));
    let unit = a;
    switch (op) {
      case "+": case "-":
        if (a.key !== b.key) fail("unit_mismatch", "Cannot add or subtract " + a.label + " and " + b.label + ". Match units, currency, rate scale and price basis first.", at);
        break;
      case "*": case "/":
        unit = combineUnits(a, b, op === "*" ? 1 : -1);
        node.factor = (op === "*" ? a.scale * b.scale : a.scale / b.scale) / unit.scale;
        break;
      case "negate": case "positive": break;
      case "to_km": case "to_miles": case "to_km2": case "to_mi2":
        arity(node,1);
        unit = convertPhysicalUnit(a,node);
        break;
      case "share": case "percent": case "permille":
        arity(node, 1);
        if (a.dimensions.size) fail("unit_mismatch", op + " needs a dimensionless fraction or rate.", at);
        unit = op === "share" ? fraction : op === "percent" ? percent : permille;
        node.factor = a.scale / unit.scale;
        break;
      case "lag": case "change": case "pct_change":
        arity(node, 1, 2);
        node.n = windowSize(node, 1, op === "lag" ? 0 : 1);
        node.lookback += node.n;
        if (op === "pct_change") unit = percent;
        break;
      case "moving_avg":
        arity(node, 2);
        node.n = windowSize(node, 1, 1);
        node.lookback += node.n - 1;
        break;
      case "convolve":
        arity(node, 2, MAX_WINDOW + 1);
        node.weights = args.slice(1).map(numericConstant);
        if (node.weights.some(w => !Number.isFinite(w)) || node.weights.every(w => w === 0))
          fail("weights", "Use finite, constant kernel weights with at least one nonzero coefficient.", at);
        node.lookback += node.weights.length - 1;
        break;
      case "rolling_corr":
        arity(node, 3);
        node.n = windowSize(node, 2, 3);
        node.lookback += node.n - 1;
        unit = correlation;
        break;
    }
    if (node.lookback > MAX_LOOKBACK) fail("window", "Combined lookback exceeds " + MAX_LOOKBACK + " calendar years.", at);
    return node.unit = unit;
  }
  type(root);
  const compiled = Object.freeze({version: FORMULA_VERSION, expression, variables: Object.freeze([...used.keys()]),
    unit: root.unit.label, unitKey: root.unit.key, lookback: root.lookback});
  programs.set(compiled, {root, used});
  return compiled;
}

function yearNumber(raw) {
  const n = typeof raw === "string" && /^\d{4}$/.test(raw) ? Number(raw) : raw;
  if (!Number.isInteger(n) || n < 1000 || n > 9999) fail("period", "Use four-digit annual years.");
  return n;
}
function indexSeries(raw, name) {
  if (raw === undefined || raw === null) return new Map();
  if (!Array.isArray(raw)) fail("invalid_series", name + " must have an array of annual observations.");
  const rows = new Map();
  for (const row of raw) {
    if (!row || typeof row !== "object") fail("invalid_series", "Invalid observation for " + name + ".");
    const point = Array.isArray(row) ? { year: row[0], value: row[1] } : row;
    const year = yearNumber(point.year);
    if (rows.has(year)) fail("duplicate_year", "Multiple observations for " + name + " in " + year + ". Resolve their source or vintage before use.");
    if (point.value != null && (typeof point.value !== "number" || !Number.isFinite(point.value)))
      fail("invalid_series", "Invalid numeric value for " + name + " in " + year + ".");
    rows.set(year, point);
  }
  return rows;
}

// Scaling before centering keeps large published levels finite. All pairs are
// aligned by calendar year and a constant series has undefined correlation.
function pearson(x, y) {
  function centered(values) {
    let offsets = values.map(v => v - values[0]);
    if (offsets.some(v => !Number.isFinite(v))) {
      const scale = Math.max(...values.map(Math.abs));
      offsets = values.map(v => v / scale - values[0] / scale);
    }
    const scale = Math.max(...offsets.map(Math.abs)) || 1;
    offsets = offsets.map(v => v / scale);
    const mean = offsets.reduce((sum, v) => sum + v, 0) / offsets.length;
    return offsets.map(v => v - mean);
  }
  const a = centered(x), b = centered(y);
  const denominator = Math.hypot(...a) * Math.hypot(...b);
  if (!denominator) return null;
  return Math.max(-1, Math.min(1, a.reduce((sum, value, i) => sum + value * b[i], 0) / denominator));
}
function uniqueEvidence(results) {
  const byKey = new Map();
  for (const r of results) for (const e of r.evidence) byKey.set(e.variable + "/" + e.year, e);
  return [...byKey.values()];
}
function result(value, evidence, reasonCode = null, reason = null) {
  if (value !== null && !Number.isFinite(value)) return {value:null,evidence,reasonCode:"non_finite",reason:"The result exceeds the numeric range."};
  return {value,evidence,reasonCode,reason};
}

export function evaluateFormula(compiled, series, years) {
  const program = programs.get(compiled);
  if (!program) fail("invalid_program", "Compile the saved expression before evaluating it.");
  const {root, used} = program;
  const inputs = new Map();
  const availableYears = new Set();
  for (const name of used.keys()) {
    const indexed = indexSeries(series && Object.hasOwn(series, name) ? series[name] : null, name);
    inputs.set(name, indexed);
    for (const year of indexed.keys()) availableYears.add(year);
  }
  let periods;
  if (years === undefined) {
    const sorted = [...availableYears].sort((a,b) => a-b);
    const span = sorted.length ? sorted.at(-1) - sorted[0] + 1 : 0;
    if (span > MAX_YEARS) fail("period_limit", "Choose up to " + MAX_YEARS + " output years.");
    periods = Array.from({length:span}, (_, i) => sorted[0] + i);
  } else {
    if (!Array.isArray(years) || years.length > MAX_YEARS) fail("period_limit", "Choose up to " + MAX_YEARS + " output years.");
    periods = [...new Set(years.map(yearNumber))].sort((a,b) => a-b);
  }
  const memo = new Map();
  function point(node, year) {
    if (!memo.has(node)) memo.set(node, new Map());
    const cache = memo.get(node);
    if (!cache.has(year)) cache.set(year, calculate(node, year));
    return cache.get(year);
  }
  function calculate(node, year) {
    const {op, args} = node;
    if (op === "literal") return result(node.number, []);
    if (op === "variable") {
      const row = inputs.get(node.name).get(year);
      const value = row?.value ?? null;
      const reason = value === null ? row?.reason || used.get(node.name).reason || "No published value for " + node.name + " in " + year + "." : null;
      const e = { ...row?.evidence, variable:node.name, year, inputValue:value, inputUnit:used.get(node.name).unit };
      if (reason) e.missingReason = reason;
      return result(value,[e],reason ? "missing_input" : null,reason);
    }
    if (op === "lag") return point(args[0], year - node.n);
    let parts;
    if (op === "change" || op === "pct_change") {
      parts = [point(args[0],year),point(args[0],year-node.n)];
    } else if (op === "moving_avg") {
      parts = Array.from({length:node.n}, (_,i) => point(args[0],year-i));
    } else if (op === "convolve") {
      parts = node.weights.flatMap((w,i) => w === 0 ? [] : [point(args[0],year-i)]);
    } else if (op === "rolling_corr") {
      parts = [args[0],args[1]].flatMap(arg => Array.from({length:node.n}, (_,i) => point(arg,year-i)));
    } else {
      parts = args.map(arg => point(arg,year));
    }
    const evidence = uniqueEvidence(parts);
    const missing = parts.find(r => r.value === null);
    if (missing) return result(null,evidence,missing.reasonCode,missing.reason);
    const values = parts.map(r => r.value), [a,b] = values;
    let value;
    switch (op) {
      case "+": value = a + b; break;
      case "-": case "change": value = a - b; break;
      case "*":
        value = a * b;
        value = Number.isFinite(value) ? value * node.factor : (a * node.factor) * b;
        break;
      case "/": case "pct_change":
        if (b === 0) return result(null,evidence,"zero_denominator",op === "/" ? "The denominator is zero." : "The base-year value is zero.");
        if (op === "/") value = (a / b) * node.factor;
        else value = (Number.isFinite(a - b) ? (a - b) / b : a / b - 1) * 100;
        break;
      case "negate": value = -a; break;
      case "positive": value = a; break;
      case "to_km": case "to_miles": case "to_km2": case "to_mi2":
      case "share": case "percent": case "permille": value = a * node.factor; break;
      case "moving_avg": value = values.reduce((sum,v) => sum + v / node.n,0); break;
      case "convolve": {
        let i = 0;
        value = node.weights.reduce((sum,w) => w === 0 ? sum : sum + w * values[i++],0);
        break;
      }
      case "rolling_corr":
        value = pearson(values.slice(0,node.n),values.slice(node.n));
        if (value === null) return result(null,evidence,"constant_series","Correlation is undefined when either window has zero variance.");
        break;
    }
    return result(value,evidence);
  }
  return {unit:compiled.unit,unitKey:compiled.unitKey,rows:periods.map(year => ({year,...point(root,year)}))};
}
