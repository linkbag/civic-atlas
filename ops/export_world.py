"""Verify public U.S. and China releases, stage Pages, or export the combined site and tables."""
import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from ops import audit_snapshot, export_snapshot
from pipeline.china_bridge import REVIEWED_ZIP_SHA256

# Verified against every observation, definition and attribution in the reviewed
# source ZIP. Update deliberately when the public projection changes.
REVIEWED_INDEX_SHA256 = "1476649adaddb23325639f84d58ce32ca2413596f7d96f65e4b841f2eb1711da"
CHINA = Path("world-data/china")
require = audit_snapshot.require


def inspect_china(dist):
    public = dist/CHINA
    content = (public/"index.json").read_bytes()
    require(hashlib.sha256(content).hexdigest()==REVIEWED_INDEX_SHA256,"Unexpected China index fingerprint.")
    index = json.loads(content)
    require(index["distribution"]=="public" and index["release"]==REVIEWED_ZIP_SHA256,"Expected reviewed China release.")
    assets = {CHINA/"index.json"}
    for region in index["regions"]:
        digest=region["sha256"]
        require(re.fullmatch("[a-f0-9]{64}",digest) and region["shard"]=="geo/"+digest+".json","Invalid China shard name.")
        relative = CHINA/region["shard"]
        require(hashlib.sha256((dist/relative).read_bytes()).hexdigest()==digest,"China shard integrity failure.")
        assets.add(relative)
    actual={p.relative_to(dist) for p in (dist/"world-data").rglob("*") if p.is_file()}
    require(assets==actual,"Unexpected or missing files under dist/world-data.")
    return index, assets


def public_assets(dist):
    index, files = inspect_china(dist)
    active = json.loads((dist/"data/current.json").read_bytes())
    live = active["release"]
    require(re.fullmatch("[a-f0-9]{20}", live),"Invalid US release pointer.")
    files.add(Path("data/current.json"))
    for path in sorted((dist/"data/releases").iterdir()):
        require(path.is_dir() and re.fullmatch("[a-f0-9]{20}",path.name),"Unexpected U.S. release directory.")
        base=path.relative_to(dist)
        _,pointer,shards=audit_snapshot.snapshot(path)
        if path.name==live:
            require(active==pointer,"U.S. pointer differs from its manifest.")
        files.add(base/"manifest.json")
        files.update(base/s for s in shards)
    require(Path("data/releases",live,"manifest.json") in files,"Missing active U.S. release.")
    files.update(p.relative_to(dist) for p in dist.glob("*") if p.is_file() and
                 (p.name=="index.html" or re.fullmatch("[a-z][a-z0-9-]*\\.(js|css)",p.name)))
    files.update(Path("assets")/name for name in (
        "brand.svg","dm-sans-license.txt","dm-sans.woff2","map-license.txt",
        "source-serif-license.txt","source-serif.woff2","states.json"))
    actual={p.relative_to(dist) for p in dist.rglob("*") if p.is_file()}
    require(files==actual, "Unexpected or missing static files: "+str(sorted(map(str,files^actual))[:10]))
    require(not any(p.is_symlink() or (getattr(p,"is_junction",lambda:False)()) for p in dist.rglob("*")),
            "Static package contains an external filesystem link.")
    return index,live,sorted(files,key=lambda path:path.as_posix())


def china_table(dist,index,path):
    fields=["region","region_en","region_level","target_cohort","series_id","metric","unit","statistical_basis",
            "category","period","value","status","observation_id","publisher","source_title","source_url",
            "source_sha256","retrieved_at","older_snapshot","source_credit","source_terms","source_catalogue"]
    count=numeric=0
    with path.open("w",encoding="utf-8-sig",newline="") as out:
        w=csv.writer(out);w.writerow(fields)
        for region in index["regions"]:
            shard=json.loads((dist/CHINA/region["shard"]).read_bytes())
            for mid,rows in shard["series"].items():
                m=index["metrics"][mid]
                for period,v,sid,status,oid,sha,at,old in rows:
                    s=index["sources"][sid]
                    w.writerow([region["id"],region["nameEn"],region["level"],region["target"],mid,m["name"],m["unit"],
                                m["basis"],m["category"],period,v,status,oid,s["publisher"],s["title"],s["url"],sha,
                                at,old,s["credit"],s["terms"],s["catalogue"]])
                    numeric+=v is not None
                    count+=1
    require((count,numeric)==(index["summary"]["rows"],index["summary"]["numeric"]),"China CSV reconciliation failure.")


def stage_pages(dist, paths, output):
    if output.exists() and any(output.iterdir()):
        raise ValueError("Choose an empty Pages staging directory.")
    for rel in paths:
        dest=output/rel
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(dist/rel,dest)


def export(dist, index, live, paths, out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out) as td:
        temp=Path(td)
        us_archive,us_hash,_=export_snapshot.export(dist/"data",temp)
        china=temp/"china-observations.csv"
        china_table(dist,index,china)
        name=f"civic-atlas-world-{live}-{index['release'][:12]}.zip"
        path=temp/name
        receipt={}
        with zipfile.ZipFile(path,"w") as combined,zipfile.ZipFile(us_archive) as us:
            def member(name,body):
                require(name not in receipt,"Duplicate download member.")
                # Match Git's canonical checkout text on Windows, Linux and macOS.
                # Manifest-protected JSON and spreadsheet CSVs retain their bytes.
                if name.endswith((".html",".js",".css",".md",".txt",".svg")):
                    body=body.replace(b"\r\n",b"\n")
                receipt[name]=hashlib.sha256(body).hexdigest()
                export_snapshot.zip_member(combined,name,body)
            for rel in paths:
                # Keep the selected U.S. snapshot complete; Pages retains older releases.
                if rel.parts[:2]==("data","releases") and rel.parts[2]!=live:
                    continue
                member("dist/"+rel.as_posix(),(dist/rel).read_bytes())
            for table in (export_snapshot.ANNUAL,export_snapshot.MONITOR,export_snapshot.COVERAGE):
                member("tables/us-"+table,us.read(table))
            member("tables/china-observations.csv",china.read_bytes())
            member("DATA-SOURCES.md",(ROOT/"DATA-SOURCES.md").read_bytes())
            for doc in ("docs/WORLD-DATA.md","docs/CROSS-COUNTRY.md","docs/FORMULA-STUDIO.md",
                        "docs/REGIONAL-COMPARISON.md","docs/INTERACTION-AUDIT.md"):
                member(doc,(ROOT/doc).read_bytes())
            readme=("# Civic Atlas and Jingwei Macro\n\nServe the bundled dist directory from this folder:\n\n"
                    "    python -m http.server 8000 --bind 127.0.0.1 --directory dist\n\n"
                    "Open http://127.0.0.1:8000/ in your browser. Use the country switcher or formula studio. "
                    "The tables folder contains the full U.S. and China public observations in CSV. "
                    "docs/WORLD-DATA.md explains scope, units, evidence and source terms.\n\n"
                    "解压后在本目录运行上述命令。在浏览器打开本机网址，切换美国或中国，或在公式工作台计算衍生指标。"
                    "tables 目录提供完整的公开数据长表。\n")
            member("README.md",readme.encode())
        with zipfile.ZipFile(path) as packed:
            require(set(packed.namelist())==set(receipt),"Combined download has missing or unexpected files.")
            for name_in_zip,expected in receipt.items():
                with packed.open(name_in_zip) as stream:
                    require(hashlib.file_digest(stream,"sha256").hexdigest()==expected,"Combined download file integrity failure.")
        with path.open("rb") as stream:
            digest=hashlib.file_digest(stream,"sha256").hexdigest()
        sums=temp/"SHA256SUMS.txt"
        sums.write_bytes(f"{us_hash}  {us_archive.name}\n{digest}  {name}\n".encode("ascii"))
        os.replace(us_archive,out/us_archive.name)
        os.replace(path,out/name)
        os.replace(sums,out/sums.name)
        return out/name,digest


def main():
    p=argparse.ArgumentParser(description=__doc__)
    action=p.add_mutually_exclusive_group()
    action.add_argument("--check",action="store_true",help="Verify the included public releases and static files.")
    action.add_argument("--stage-pages",type=Path,metavar="EMPTY_DIRECTORY",help="Write verified public site assets for deployment.")
    action.add_argument("--output-dir",type=Path,help="Write the combined download, U.S. download and SHA256SUMS.txt.")
    args=p.parse_args()
    dist=ROOT/"dist"
    index,live,paths=public_assets(dist)
    for dest in (args.stage_pages,args.output_dir):
        if dest and dest.resolve().is_relative_to(dist.resolve()):
            p.error("Choose a workspace staging or download path outside dist.")
    if args.stage_pages:
        stage_pages(dist,paths,args.stage_pages)
    elif args.output_dir:
        path,digest=export(dist,index,live,paths,args.output_dir)
        print(f"{path.name} · SHA-256 {digest}")
    print(f"U.S. release {live}; China {index['summary']['rows']:,} reviewed observations; {len(paths):,} public site files.")


if __name__=="__main__":
    main()
