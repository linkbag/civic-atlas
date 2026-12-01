"""Stage acquisitions, validate data, and atomically select a complete snapshot."""
import argparse
import collections
import concurrent.futures
import contextlib
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ADAPTERS = ("census", "economy", "finance", "nyc", "trade", "permits", "municipal", "healthplaces")
DATA = ROOT / "dist" / "data"
WORK = ROOT / ".work"

def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()

def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(encode(value))

def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def digest(data):
    return hashlib.sha256(data).hexdigest()

def semantic_metadata(value):
    """Exclude transport times while retaining source URLs, content hashes and definitions."""
    if isinstance(value,dict):
        return {k:semantic_metadata(v) for k,v in sorted(value.items())
                if k not in {"retrievedAt","retrieved","generatedAt","attemptedAt","etag","lastModified"}}
    if isinstance(value,list):
        return [semantic_metadata(v) for v in value]
    return value

def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")

@contextlib.contextmanager
def lock():
    WORK.mkdir(exist_ok=True)
    with (WORK / "refresh.lock").open("a+b") as f:
        f.seek(0)
        if os.name == "nt":
            import msvcrt
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield

def collect(source_dir):
    geos, metrics, sources = {}, {}, {}
    by_geo, by_metric = collections.defaultdict(dict), collections.defaultdict(dict)
    audits, missing, valid = {}, 0, 0
    for adapter in ADAPTERS:
        bundle = read(source_dir / (adapter + ".json"))
        audits[adapter] = {k:v for k,v in bundle.items() if k not in ("series","metrics","sources","geographies")}
        for source in bundle["sources"]:
            if source["id"] in sources or not source["url"].startswith("https://"):
                raise ValueError(f"Invalid source {source['id']}")
            sources[source["id"]] = source
        for geo in bundle["geographies"]:
            gid = geo["id"]
            canonical = "nation" if gid == "US" else "state" if gid.startswith("state:") else "city" if gid.startswith("place:") else None
            if not re.fullmatch(r"US|state:[0-9]{2}|place:[0-9]{7}",gid):
                raise ValueError(f"Unexpected geography {gid}")
            merged = {**geo,**geos.get(gid,{}),"type":canonical}
            geos[gid] = merged
        for metric in bundle["metrics"]:
            mid = metric["id"]
            if not re.fullmatch(r"[a-z][a-z0-9_]*",mid) or mid in metrics or metric["source"] not in sources or not all(metric.get(k) for k in ("name","unit","description","category")):
                raise ValueError(f"Invalid metric {mid}")
            metrics[mid] = metric
        for series in bundle["series"]:
            gid, mid = series["geo"], series["metric"]
            if gid not in geos or mid not in metrics or mid in by_geo[gid]:
                raise ValueError(f"Unknown or duplicate series {gid} {mid}")
            points = series["points"]
            years = [p[0] for p in points]
            if any(type(y) is not int or not 1800<=y<=2200 for y in years):
                raise ValueError(f"Invalid reference year {gid}/{mid}")
            for key in ("ci95","moe"):
                if key in series and len(series[key])!=len(points):
                    raise ValueError(f"Misaligned {key} {gid}/{mid}")
            for i,margin in enumerate(series.get("moe",[])):
                if margin is not None and (type(margin) not in (int,float) or not math.isfinite(margin) or margin<0 or points[i][1] is None):
                    raise ValueError(f"Invalid margin {gid}/{mid}")
            for (_,value), bounds in zip(points,series.get("ci95",[])):
                if value is None and bounds==[None,None]:
                    continue
                if value is None or len(bounds)!=2 or any(type(x) not in (float,int) or not math.isfinite(x) for x in bounds) or not bounds[0]<=value<=bounds[1]:
                    raise ValueError(f"Invalid confidence interval {gid}/{mid}")
            if not years or years != sorted(set(years)):
                raise ValueError(f"Invalid years {gid} {mid}")
            for year, val in points:
                if val is None:
                    missing += 1
                elif type(val) not in (int,float) or not math.isfinite(val):
                    raise ValueError(f"Non-numeric observation {gid}/{mid}/{year}")
                else:
                    valid += 1
            record = {k:v for k,v in series.items() if k not in ("metric","geo")}
            record["points"] = [[int(y),v] for y,v in points]
            by_geo[gid][mid] = record
            by_metric[mid][gid] = record["points"]
    for gid,g in geos.items():
        g["metricCount"] = len(by_geo[gid])
        sources_with_values=collections.Counter(metrics[mid]["source"] for mid,r in by_geo[gid].items()
                                                if any(v is not None for _,v in r["points"]))
        g["sourceCounts"]=dict(sorted(sources_with_values.items()))
        g["availableMetricCount"]=sum(sources_with_values.values())
    for mid,m in metrics.items():
        records = by_metric[mid]
        available = [int(y) for pts in records.values() for y,v in pts if v is not None]
        m["scopeCounts"]=dict(collections.Counter(geos[gid]["type"] for gid,pts in records.items()
                                                 if any(v is not None for _,v in pts)))
        if not available:
            raise ValueError(f"Empty metric {mid}")
        m["firstYear"],m["lastYear"],m["geoCount"] = min(available),max(available),len(records)
    summary = dict(observations=valid, explicitGaps=missing, series=sum(map(len,by_geo.values())), states=sum(g["type"]=="state" for g in geos.values()),cities=sum(g["type"]=="city" for g in geos.values()), metrics=len(metrics),sources=len(sources))
    if summary["states"]!=51 or summary["cities"]<100 or len(metrics)<20 or "US" not in geos:
        raise ValueError(f"Incomplete national coverage {summary}")
    return dict(geographies=geos,metrics=metrics,sources=sources,summary=summary),by_geo,by_metric,audits

def build(source_dir, accept_loss=False):
    catalog, by_geo, by_metric, audits = collect(source_dir)
    pulse=read(source_dir/"pulse.json")
    monitor,monitor_summary=monitor_index(pulse,catalog)
    catalog["summary"].update(monitor_summary)
    for s in pulse.get("series",[]):
        if any(v is not None for _,v in s["points"]):
            catalog["geographies"][s["geo"]].setdefault("monitorMetrics",[]).append(s["metric"])
    audits["pulse"]=pulse.get("validation",{})
    destination = DATA / "releases"
    destination.mkdir(parents=True, exist_ok=True)
    ptr = DATA / "current.json"
    previous = read(ptr) if ptr.exists() else None
    fingerprint=hashlib.sha256(encode(semantic_metadata(catalog)))
    fingerprint.update(encode(semantic_metadata(pulse)))
    for gid,records in sorted(by_geo.items()):
        fingerprint.update(encode([gid,records]))
    content_hash=fingerprint.hexdigest()
    if previous and previous.get("contentHash")==content_hash:
        repairable={"geo/"+gid.replace(":","_")+".json":series for gid,series in by_geo.items()}
        repairable.update({"metric/"+mid+".json":series for mid,series in by_metric.items()})
        repairable.update({"catalog.json":catalog,"acquisition.json":audits,"pulse.json":pulse})
        verify_release(destination/previous["release"],previous,repairable)
        return previous
    # Validate and hash all shards before making a release visible.
    with tempfile.TemporaryDirectory(dir=destination,prefix=".stage-") as staging:
        temp = Path(staging)
        for gid, series in by_geo.items():
            dump(temp / "geo" / (gid.replace(":","_") + ".json"),series)
        for mid, series in by_metric.items():
            dump(temp / "metric" / (mid+".json"),series)
        dump(temp/"catalog.json",catalog)
        dump(temp/"acquisition.json",audits)
        dump(temp/"pulse.json",pulse)
        hashes = {p.relative_to(temp).as_posix():digest(p.read_bytes()) for p in sorted(temp.rglob("*.json"))}
        changes = dict(added=0,revised=0,removed=0)
        revisions = []
        monitor_changes={"added":len(monitor),"revised":0,"removed":0}
        if previous:
            verify_release(destination/previous["release"],previous)
            old = destination/previous["release"]
            if (old/"pulse.json").is_file():
                old_monitor,_=monitor_index(read(old/"pulse.json"),read(old/"catalog.json"))
                monitor_changes=dict(added=len(monitor.keys()-old_monitor.keys()),removed=len(old_monitor.keys()-monitor.keys()),
                                     revised=sum(monitor[k]!=old_monitor[k] for k in monitor.keys()&old_monitor.keys()))
                if monitor_changes["removed"] and not accept_loss:
                    raise ValueError(f"{monitor_changes['removed']} monitor observations would be removed. Review source changes.")
                revisions.extend(dict(geo=k[0],metric=k[1],period=k[2],before=v,after=monitor.get(k))
                                 for k,v in sorted(old_monitor.items()) if monitor.get(k)!=v)
            for mid in sorted(set(read(old/"catalog.json")["metrics"]) | set(by_metric)):
                previous_file = old/"metric"/(mid+".json")
                oldseries = read(previous_file) if previous_file.exists() else {}
                newseries = by_metric.get(mid,{})
                for gid in sorted(set(oldseries)|set(newseries)):
                    before = {y:v for y,v in oldseries.get(gid,[]) if v is not None}
                    after = {y:v for y,v in newseries.get(gid,[]) if v is not None}
                    changes["removed"]+=len(before.keys()-after.keys())
                    changes["added"]+=len(after.keys()-before.keys())
                    changes["revised"]+=sum(before[y]!=after[y] for y in before.keys()&after.keys())
                    revisions.extend(dict(geo=gid,metric=mid,year=y,before=before[y],after=after.get(y))
                                     for y in sorted(before) if before[y]!=after.get(y))
            if changes["removed"] and not accept_loss:
                raise ValueError(f"{changes['removed']} observations would be removed. Check source and rerun with --accept-loss if confirmed.")
        else:
            changes["added"]=catalog["summary"]["observations"]
        dump(temp/"revisions.json",revisions)
        hashes["revisions.json"]=digest(encode(revisions))
        rid=digest(encode([previous["release"] if previous else None,hashes]))[:20]
        target=destination/rid
        result = dict(release=rid,addressVersion=1,contentHash=content_hash,builtAt=now(),previous=previous["release"] if previous else None,changes=changes,monitorChanges=monitor_changes,**catalog["summary"])
        dump(temp/"manifest.json",dict(**result,sha256=hashes))
        if not target.exists():
            temp.rename(target)
        result = {k:v for k,v in read(target/"manifest.json").items() if k!="sha256"}
        pending = DATA / "current.tmp"
        dump(pending,result)
        os.replace(pending,ptr)
        return result

def verify_release(folder,pointer,repairable=None):
    manifest=read(folder/"manifest.json")
    hashes=manifest["sha256"]
    if {k:v for k,v in manifest.items() if k!="sha256"}!=pointer or (pointer.get("addressVersion")==1 and digest(encode([pointer.get("previous"),hashes]))[:20]!=pointer["release"]):
        raise ValueError("Release manifest does not match its content address")
    for name,expected in hashes.items():
        path=folder/name
        if not path.is_file() or digest(path.read_bytes())!=expected:
            if repairable is not None and name in repairable:
                payload=encode(repairable[name])
                if digest(payload)==expected:
                    path.parent.mkdir(parents=True,exist_ok=True)
                    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as staging:
                        staging.write(payload)
                    os.replace(staging.name,path)
                    continue
            raise ValueError(f"Release integrity check failed for {name}. Restore this file from the saved source version before refreshing.")

def monitor_index(bundle,catalog):
    metrics={m["id"]:m for m in bundle["metrics"]}
    if len(metrics)!=len(bundle["metrics"]): raise ValueError("Duplicate monitor indicator")
    observed={}
    keys=set()
    missing=0
    for series in bundle["series"]:
        gid,mid=series["geo"],series["metric"]
        if gid not in catalog["geographies"] or mid not in metrics or (gid,mid) in keys:
            raise ValueError(f"Invalid monitor series {gid}/{mid}")
        keys.add((gid,mid))
        periods=[p[0] for p in series["points"]]
        if not periods or periods!=sorted(set(periods)):
            raise ValueError(f"Invalid monitor periods for {gid}/{mid}")
        for period,value in series["points"]:
            frequency=metrics[mid].get("frequency","").lower()
            suffix=r"Q[1-4]" if "quarter" in frequency else r"(?:0[1-9]|1[0-2])" if "month" in frequency else None
            if not suffix or not re.fullmatch(r"[0-9]{4}-"+suffix,period):
                raise ValueError(f"Unknown subannual period {period}")
            if value is None:
                missing+=1
            elif type(value) in (float,int) and math.isfinite(value):
                observed[gid,mid,period]=value
            else:
                raise ValueError(f"Invalid monitor observation for {gid}/{mid}/{period}")
    state_ids={g for g in catalog["geographies"] if g.startswith("state:")}
    for mid in metrics:
        gids={g for g,m in keys if m==mid}
        state_subset=gids & state_ids
        if state_subset and state_subset!=state_ids:
            raise ValueError(f"Incomplete state monitor for {mid}")
        if mid=="unemployment_nsa_city_monthly" and any(not g.startswith("place:") for g in gids):
            raise ValueError("City rate must use a Census place")
    if len({gid for gid,_ in keys if gid.startswith("state:")})!=51 or len(metrics)<2:
        raise ValueError("Incomplete state monitor")
    return observed,dict(monitorObservations=len(observed),monitorMetrics=len(metrics),monitorGaps=missing)

def acquire(name, directory, offline, retain_unavailable_ma=False):
    command = [sys.executable,str(ROOT/"pipeline"/(name+".py")),"--output",str(directory/(name+".json"))]
    if name in {"healthplaces","permits","municipal","pulse"}:
        command.extend(["--cohort",str(directory/"census.json")])
    if offline:
        command.append("--offline")
    if name == "municipal" and retain_unavailable_ma:
        command.append("--retain-unavailable-ma")
    outcome = subprocess.run(command,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,errors="replace",timeout=1800)
    if outcome.returncode:
        raise RuntimeError(f"{name} failed: {outcome.stdout[-1200:]}")
    print(name+" acquired",flush=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-dir",type=Path,help="Validate existing adapter JSON files instead of downloading.")
    parser.add_argument("--offline",action="store_true",help="Replay the checksummed acquisition cache.")
    parser.add_argument("--retain-unavailable-ma",action="store_true",
                        help="Allow a verified prior Massachusetts Schedule A extract when the official export is unavailable.")
    parser.add_argument("--accept-loss",action="store_true",help="Accept confirmed removals from the previous release.")
    args=parser.parse_args()
    started=now()
    with lock():
        try:
            if args.from_dir:
                result=build(args.from_dir,args.accept_loss)
            else:
                with tempfile.TemporaryDirectory(dir=WORK,prefix="fetch-") as staging:
                    directory=Path(staging)
                    acquire("census",directory,args.offline)
                    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
                        list(pool.map(lambda name:acquire(name,directory,args.offline,args.retain_unavailable_ma),(*ADAPTERS[1:],"pulse")))
                    result=build(directory,args.accept_loss)
                    archive=WORK/"bundles"/result["release"]
                    if not archive.exists():
                        shutil.copytree(directory,archive)
            log=dict(started=started,finished=now(),status="ok",**result)
        except Exception as err:
            log=dict(started=started,finished=now(),status="failed",reason=str(err))
            raise
        finally:
            with (WORK/"refresh.jsonl").open("a",encoding="utf-8") as f:
                f.write(encode(log).decode()+"\n")
    print(json.dumps(result,indent=2))

if __name__=="__main__":
    main()

