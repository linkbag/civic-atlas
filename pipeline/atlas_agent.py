"""Private, evidence-backed tools shared by the global copilot and Formula Studio."""
import json
import re
import shutil
import subprocess
from pathlib import Path

ROUTES = {"world", "us", "china", "studio"}
MODULE = Path(__file__).with_name("atlas_query.mjs")


def context(payload):
    raw = payload.get("workspace") or {}
    if not isinstance(raw, dict) or raw.get("view", "us") not in ROUTES:
        raise ValueError("Unknown atlas workspace.")
    out = {"view": raw.get("view", "us")}
    for key, limit in (("page", 40), ("label", 130), ("expression", 1000), ("name", 90),
                       ("from", 4), ("to", 4), ("indicator", 140), ("period", 30), ("chinaRelease", 64)):
        value = raw.get(key, "")
        if not isinstance(value, str) or len(value) > limit:
            raise ValueError("Invalid workspace selection.")
        if value:
            out[key] = value
    for key in ("regions", "userInputs"):
        values = raw.get(key, [])
        if not isinstance(values, list) or len(values) > 8 or any(not isinstance(v, str) or len(v) > 140 for v in values):
            raise ValueError("Invalid regional or input selection.")
        out[key] = list(dict.fromkeys(values))
    out["common"] = raw.get("common") is True
    out["draft"] = raw.get("draft") is True
    return out


def validate_imports(payload):
    items = payload.get("imports", [])
    if not isinstance(items, list) or len(items) > 4 or any(not isinstance(v, str) for v in items):
        raise ValueError("Choose up to four imported formula inputs.")
    if sum(len(v.encode("utf-8")) for v in items) > 120_000:
        raise ValueError("Selected imports exceed the private analysis limit.")
    return items


def tool_specs(spec, write=False):
    string, strings = {"type":"string"}, {"type":"array","items":{"type":"string"}}
    if write:
        return [
            spec("save_indicator", "Save a successfully calculated indicator in the private Formula Studio library. Use the calculation evidence ID from this turn and a descriptive name. Updates require the current version from list_saved_indicators.",
                 {"evidence":string,"name":string,"version":{"type":"integer"}}, ["evidence","name"]),
            spec("collect_china","On explicit request start one named official-source collector in the installed Jingwei ledger. Consult china_collection_status for exact adapter names. Check completion and sync_china before claiming updated atlas values.",{"adapter":string}),
            spec("sync_china", "On explicit request synchronize the configured local Jingwei observation ledger into a verified atlas release. A running receipt means pending collection/synchronization.", {}),
        ]
    return [
        spec("inspect_workspace", "Read the current workspace, selected region IDs, current expression including unsaved edits, dates and active input choices."),
        spec("catalog_search", "Search both countries' regions, source agencies or indicators by English/Chinese name. Return exact Atlas IDs; region_id filters indicators to that region. Use canonical indicators such as population or gdp for comparisons.",
             {"kind":{"type":"string","enum":["regions","indicators","sources"]},"query":string,"country":{"type":"string","enum":["US","CN"]},"region_id":string},["kind","query"]),
        spec("read_atlas_series", "Read exact source observations, units, gaps, and provenance in the unified China / US catalog. Use canonical or country-prefixed indicator IDs from catalog_search.",
             {"region_id":string,"indicator_id":string,"periods":strings},["region_id","indicator_id"]),
        spec("calculate_indicator", "Evaluate an annual formula with the real Formula Studio engine. Resolve regional IDs first. Use inspect_workspace for the active draft. Never estimate unavailable values. Supported functions include lag, pct_change, moving_avg, convolve, rolling_corr, percent, permille. Inspect comparison reasons and units.",
             {"expression":string,"regions":strings,"name":string,"from":string,"to":string,"common":{"type":"boolean"}},["expression","regions"]),
        spec("list_saved_indicators", "List private indicators saved from verified calculations, including versions and Formula Studio links."),
        spec("china_collection_status","Inspect configured Jingwei collectors, active collection jobs and recent receipts. This opens the configured local Jingwei console."),
        spec("china_sync_status", "Read the Jingwei ledger synchronization status, configured state, and active snapshot."),
    ]


def active_china_index(session):
    china = getattr(session, "china", None)
    if china and (url := china.index_url()):
        rid = url.split("/")[-2]
        if not re.fullmatch("[0-9a-f]{64}", rid):
            raise ValueError("Invalid China release.")
        return china.workspace / rid / "index.json"
    return session.root.parent / "world-data/china/index.json"


def run_query(session, method, args):
    node = shutil.which("node")
    if not node:
        raise ValueError("Install Node.js 22 or newer to run private cross-workspace calculations.")
    index = active_china_index(session)
    selected = args.get("regions", [])
    if not isinstance(selected, list) or len(selected)>8 or any(not isinstance(v,str) for v in selected):
        raise ValueError("Choose up to eight atlas regions.")
    selected = selected + [args.get("region_id","")]
    overlay = session.store.catalog()
    geos = {g[3:]: session.store.geography(g[3:]) for g in selected
            if isinstance(g,str) and g.startswith("US:") and g[3:] in overlay["coverage"]}
    packet = {"method":method,"args":args,"release":session.request["release"],"dataDir":str(session.root.resolve()),
              "chinaIndex":str(index),"chinaRelease":session.request["workspace"].get("chinaRelease"),
              "overlay":overlay,"privateGeos":geos,"imports":session.request.get("imports",[])}
    try:
        process = subprocess.run([node, str(MODULE)],input=json.dumps(packet, ensure_ascii=False),
                                 capture_output=True,text=True,encoding="utf-8",timeout=30)
        output = json.loads(process.stdout)
    except (OSError, subprocess.TimeoutExpired, ValueError) as exc:
        raise ValueError("The shared analysis engine was unavailable. Retry the calculation in Formula Studio.") from exc
    if "error" in output or process.returncode:
        raise ValueError(str(output.get("error","Calculation failed."))[:350])
    return output["result"]
