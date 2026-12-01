"""Export an audited, standalone data release and two long-form observation tables."""
import argparse
from collections import Counter
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import tempfile
import zipfile

if __package__:
    from . import audit_snapshot
else:
    import audit_snapshot


ROOT = Path(__file__).resolve().parents[1]
ANNUAL = "annual-observations.csv"
MONITOR = "monitor-observations.csv"
COVERAGE = "coverage-by-geography.csv"
FIELDS = [
    "release", "geography_id", "geography_name", "geography_type", "state_abbr",
    "indicator_id", "indicator_name", "unit", "period", "frequency", "value",
    "availability", "source_id", "source_url", "canonical_record",
]
ANNUAL_FIELDS = FIELDS + ["moe_90", "ci_95_lower", "ci_95_upper", "source_flags",
                           "observation_note", "series_note"]
MONITOR_FIELDS = FIELDS + ["seasonal_adjustment", "source_series_id", "observation_note", "series_note"]


def digest(value):
    return hashlib.sha256(value).hexdigest()


def write_csv(path, fields, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\r\n")
        writer.writerow(fields)
        writer.writerows(rows)


def point(year, value, release, geo, metric, url, record):
    return [
        release, geo["id"], geo["name"], geo["type"], geo.get("state", geo.get("abbr")) if geo["type"] != "nation" else "",
        metric["id"], metric["name"], metric["unit"], year, metric.get("frequency", "Annual"), value,
        "unavailable" if value is None else "available", metric["source"], url, record,
    ]


def annual_rows(folder, release, catalog):
    for gid, geo in sorted(catalog["geographies"].items()):
        file = "geo/" + gid.replace(":", "_") + ".json"
        for mid, series in sorted(audit_snapshot.read(folder / file).items()):
            metric = catalog["metrics"][mid]
            source = catalog["sources"][metric["source"]]
            for i, (year, value) in enumerate(series["points"]):
                year_key = str(year)
                flags = [code for code, years in series.get("flags", {}).items() if year in years]
                notes = []
                continuity = source.get("continuity", {})
                if continuity.get("mode") == "retained":
                    notes.append(f"Retained from verified release {continuity['release']}. "
                                 f"Last source retrieval: {continuity['originalRetrievedAt']}.")
                if value is None:
                    reason = (series.get("gaps", {}).get(year_key) or series.get("missingReasons", {}).get(year_key)
                              or source.get("missingPeriods", {}).get(year_key) or "No value in the selected source release.")
                    notes.append(reason)
                if year in metric.get("breaks", []):
                    notes.append("Classification changes in this year.")
                notes.extend(source.get("footnotes", {}).get(code, code) for code in flags)
                url = source.get("yearUrls", {}).get(year_key) or metric.get("url") or source["url"]
                if mid in {"ma_city_spending", "ma_city_debt_service"} and year_key in source.get("yearUrls", {}):
                    url += "&islAmountType=Expenditures"
                eref = f"data/releases/{release}/{file}#/{mid}/points/{i}"
                bounds = series["ci95"][i] if "ci95" in series else [None, None]
                yield point(year, value, release, geo, metric, url, eref) + [
                    series["moe"][i] if "moe" in series else None, *bounds,
                    "|".join(flags), " ".join(notes), series.get("note"),
                ]


def monitor_rows(release, catalog, pulse):
    metrics = {metric["id"]: metric for metric in pulse["metrics"]}
    sources = {source["id"]: source for source in pulse["sources"]}
    for idx, series in enumerate(pulse["series"]):
        metric = metrics[series["metric"]]
        source = sources[metric["source"]]
        geo = catalog["geographies"][series["geo"]]
        for i, (period, value) in enumerate(series["points"]):
            url = source["url"]
            if any(start <= period <= end for start, end in series.get("partnerCoverage", [])):
                url = series["partnerUrl"]
            note = series.get("footnotes", {}).get(period, "")
            for previous in series.get("retainedReleases", []):
                if any(start <= period <= end for start, end in previous["periods"]):
                    note = f"{note} Retained from verified release {previous['release']} after an API quota limit.".strip()
                    break
            ref = f"data/releases/{release}/pulse.json#/series/{idx}/points/{i}"
            yield point(period, value, release, geo, metric, url, ref) + [
                metric.get("adjustment"), series.get("sourceSeriesId"), note,
                series.get("note"),
            ]


def readme(release, counts):
    annual, annual_gaps = counts["observations"], counts["explicitGaps"]
    monitor, monitor_gaps = counts["monitorObservations"], counts["monitorGaps"]
    states, cities = counts["states"], counts["cities"]
    return f"""# Civic Atlas · U.S. data snapshot / 美国公共数据快照

Release / 版本 \u0060{release}\u0060

| File / 文件 | Contents / 内容 |
| --- | --- |
| annual-observations.csv | {annual:,} published annual values and {annual_gaps:,} explicit missing slots / {annual:,} 个已公布年度值及 {annual_gaps:,} 个明确缺失项 |
| monitor-observations.csv | {monitor:,} published monthly or quarterly values and {monitor_gaps:,} explicit missing slots / {monitor:,} 个月度或季度观测值及 {monitor_gaps:,} 个明确缺失项 |
| coverage-by-geography.csv | United States, {states} state jurisdictions including DC, {cities} Census places / 美国全国、含哥伦比亚特区在内的 {states} 个州级辖区及 {cities} 个普查地方 |
| data/current.json | Original release pointer / 原始版本指针 |
| data/releases/{release}/ | Verified original JSON files, definitions, receipts, revisions and per-file SHA-256 digests / 已核验的原始 JSON、指标定义、采集记录、修订和各文件 SHA-256 |

## Use the tables

Use geography_id, indicator_id and period as identifiers within each table. Preserve FIPS leading zeroes by retaining the geography ID as text. Numeric zero is a reported value. Blank value with availability set to unavailable marks an explicit gap. A geography–indicator pair with no published series has no rows. Consult the coverage table for applicability.

Annual periods follow each indicator's calendar, fiscal, or underlying survey year. Open catalog.json for definitions, price bases, classifications, geographic boundaries and source URLs. The monitor retains the agency's period and seasonal adjustment. Compare compatible units, definitions and geographic levels. moe_90 is the ACS 90% margin of error in the indicator's units (percentage points for percentage estimates). ci_95_lower and ci_95_upper are model-based CDC interval endpoints. An empty uncertainty field means unavailable or inapplicable.

canonical_record names a JSON file inside this archive followed by an RFC 6901 pointer to the original [period, value] array. The parent series contains the original flags and metadata. source_url provides a publisher, indicator or year-specific link. acquisition.json and pulse.json retain the detailed source receipts. CSV files use UTF-8 with a byte-order mark for spreadsheet compatibility. SHA256SUMS.txt is distributed alongside the ZIP.

## 使用说明

两张观测表均可按地理代码 geography_id、指标代码 indicator_id 和期间 period 关联。地理代码应按文本读入，以保留 FIPS 前导零。数值 0 是有效观测。value 为空且 availability 为 unavailable 表示该期明确缺失。一个地区与指标组合若没有公布序列，表中便没有对应行，可查覆盖表。

年度值采用各指标规定的日历年、财政年或调查年。指标定义、价格基期、分类、地理范围和来源见 catalog.json。月度和季度表保留原始期间及季节调整口径。跨地区或跨期比较时应核对这些定义。moe_90 为 ACS 的 90% 置信误差幅度，比例指标以百分点计。ci_95_lower 与 ci_95_upper 为 CDC 模型的 95% 区间端点。误差字段留空表示缺失或不适用。

canonical_record 由压缩包内的文件路径和 RFC 6901 JSON 指针组成，定位到原始的 [期间, 数值]。所属序列中保留原始脚注与元数据。source_url 指向发布机构或对应的指标、年度来源。采集明细见 acquisition.json 与 pulse.json。CSV 采用带字节顺序标记的 UTF-8，可直接用于电子表格。压缩包的 SHA-256 校验值见随附的 SHA256SUMS.txt。
"""


def zip_member(zf, name, contents):
    # Fixed timestamps, file modes and ordering also make repeat exports reproducible.
    entry = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
    entry.create_system = 3
    entry.external_attr = 0o100644 << 16
    zf.writestr(entry, contents, compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)


def verify_tables(zf, counts, uncertainty):
    for name, numeric, missing in [(ANNUAL, counts["observations"], counts["explicitGaps"]),
                                    (MONITOR, counts["monitorObservations"], counts["monitorGaps"])]:
        observed = Counter()
        with zf.open(name) as member, io.TextIOWrapper(member, encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                nonempty = row["value"] != ""
                expected = "available" if nonempty else "unavailable"
                audit_snapshot.require(row["availability"] == expected, f"Inconsistent availability in {name}")
                observed[expected] += 1
                if name == ANNUAL:
                    observed["moe"] += int(bool(row["moe_90"]))
                    observed["ci95"] += int(bool(row["ci_95_lower"]) and bool(row["ci_95_upper"]))
        audit_snapshot.require((observed["available"], observed["unavailable"]) == (numeric, missing),
                               f"CSV row counts differ from release in {name}")
        if name == ANNUAL:
            audit_snapshot.require(observed["moe"] == uncertainty["moe"] and observed["ci95"] == uncertainty["ci95"],
                                   "Annual export lost uncertainty bounds")


def export(data_dir, output_dir):
    pointer = (data_dir/"current.json").read_bytes()
    release = json.loads(pointer)["release"]
    audit_snapshot.require(re.fullmatch(r"[0-9a-f]{20}", release), "Invalid release identifier")
    folder = data_dir/"releases"/release
    rid, rows, sources, counts, uncertainty, _ = audit_snapshot.audit(folder)
    manifest_bytes = (folder/"manifest.json").read_bytes()
    manifest = json.loads(manifest_bytes)
    hashes = manifest.pop("sha256")
    audit_snapshot.require(rid == release and json.loads(pointer) == manifest, "Pointer and snapshot disagree")
    catalog = audit_snapshot.read(folder/"catalog.json")
    pulse = audit_snapshot.read(folder/"pulse.json")
    output_dir.mkdir(parents=True, exist_ok=True)
    name = "civic-atlas-"+release+".zip"
    with tempfile.TemporaryDirectory(dir=output_dir) as temp:
        stage = Path(temp)
        write_csv(stage/ANNUAL, ANNUAL_FIELDS, annual_rows(folder, release, catalog))
        write_csv(stage/MONITOR, MONITOR_FIELDS, monitor_rows(release, catalog, pulse))
        audit_snapshot.export_csv(stage/COVERAGE, rows, sources)
        original = {"data/current.json": digest(pointer), f"data/releases/{release}/manifest.json": digest(manifest_bytes)}
        with zipfile.ZipFile(stage/name, "w") as zf:
            zip_member(zf, "README.md", readme(release, counts).encode())
            for table in (ANNUAL, MONITOR, COVERAGE):
                zip_member(zf, table, (stage/table).read_bytes())
            zip_member(zf, "data/current.json", pointer)
            prefix = f"data/releases/{release}/"
            zip_member(zf, prefix+"manifest.json", manifest_bytes)
            for path, sha in sorted(hashes.items()):
                original[prefix+path] = sha
                zip_member(zf, prefix+path, (folder/path).read_bytes())
        with zipfile.ZipFile(stage/name) as zf:
            audit_snapshot.require(zf.testzip() is None, "Archive CRC check failed")
            audit_snapshot.require(set(zf.namelist()) == set(original) | {"README.md", ANNUAL, MONITOR, COVERAGE},
                                   "Archive member list incomplete")
            for path, sha in original.items():
                audit_snapshot.require(digest(zf.read(path)) == sha, "Archived digest mismatch: "+path)
            verify_tables(zf, counts, uncertainty)
            with zf.open(COVERAGE) as f, io.TextIOWrapper(f, "utf-8-sig", newline="") as stream:
                gids = [r["geo"] for r in csv.DictReader(stream)]
                audit_snapshot.require(len(gids) == len(rows) and set(gids) == set(rows), "Coverage CSV differs from release")
        sha = digest((stage/name).read_bytes())
        checksums = stage/"SHA256SUMS.txt"
        checksums.write_bytes((sha+"  "+name+"\n").encode("ascii"))
        (stage/name).replace(output_dir/name)
        checksums.replace(output_dir/checksums.name)
    return output_dir/name, sha, counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ROOT/"dist/data")
    parser.add_argument("--output-dir", type=Path, default=ROOT/".work/public-downloads")
    args = parser.parse_args()
    path, sha, counts = export(args.data_dir,args.output_dir)
    print(f"{path.name}  {path.stat().st_size:,} bytes\nSHA256 {sha}")
    print(f"Annual {counts['observations']:,} numeric + {counts['explicitGaps']:,} gaps, "
          f"monitor {counts['monitorObservations']:,} numeric + {counts['monitorGaps']:,} gaps")
