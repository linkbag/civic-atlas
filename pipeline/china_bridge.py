"""Build the unified atlas China catalogue from Jingwei's reviewed public ZIP.

    python -m pipeline.china_bridge /path/to/jingwei-macro/datasets/public-data.zip

Uses stdlib only. An upstream private/live SQLite database is not a build input.
"""
import argparse
import hashlib
import itertools
import json
import math
import os
import re
import shutil
import sqlite3
import tempfile
import zipfile
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

REVIEWED_ZIP_SHA256 = "f456aab8dc1f8c8112cf134d49a417fb1553ee345cfd42d933e7d55ea1bd3343"
OUTPUT = Path(__file__).resolve().parents[1] / "dist" / "world-data" / "china"
REPOSITORY = "https://github.com/linkbag/jingwei-macro"
ATTRIBUTION = REPOSITORY + "/blob/main/DATA-SOURCES.md"
TIER_SOURCE = "https://www.yicai.com/news/102638963.html"

# Jingwei's frozen 2025 study cohort. A directly administered municipality
# has both provincial and city roles and appears only once in the index.
PROVINCES = "北京 天津 河北 山西 内蒙古 辽宁 吉林 黑龙江 上海 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 广西 海南 重庆 四川 贵州 云南 西藏 陕西 甘肃 青海 宁夏 新疆 香港 澳门 台湾".split()
TIERS = {
    "一线": "北京 上海 广州 深圳",
    "新一线": "成都 杭州 重庆 武汉 苏州 西安 南京 长沙 郑州 天津 合肥 青岛 东莞 宁波 佛山",
    "二线": "济南 无锡 沈阳 昆明 福州 厦门 温州 石家庄 大连 哈尔滨 金华 泉州 南宁 长春 常州 南昌 南通 贵阳 嘉兴 徐州 惠州 太原 烟台 临沂 保定 台州 绍兴 珠海 洛阳 潍坊",
}
MUNICIPALITIES = {"北京","上海","天津","重庆"}
CITIES = {name:tier for tier,names in TIERS.items() for name in names.split()}

# Keep region identifiers in the source language. English labels support
# navigation; homophones have distinct labels and never act as join keys.
NAMES = dict(pair.split("=") for pair in """
北京=Beijing 天津=Tianjin 河北=Hebei 山西=Shanxi 内蒙古=Inner_Mongolia 辽宁=Liaoning 吉林=Jilin 黑龙江=Heilongjiang 上海=Shanghai 江苏=Jiangsu 浙江=Zhejiang 安徽=Anhui 福建=Fujian 江西=Jiangxi 山东=Shandong 河南=Henan 湖北=Hubei 湖南=Hunan 广东=Guangdong 广西=Guangxi 海南=Hainan 重庆=Chongqing 四川=Sichuan 贵州=Guizhou 云南=Yunnan 西藏=Tibet 陕西=Shaanxi 甘肃=Gansu 青海=Qinghai 宁夏=Ningxia 新疆=Xinjiang 香港=Hong_Kong 澳门=Macao 台湾=Taiwan
广州=Guangzhou 深圳=Shenzhen 成都=Chengdu 杭州=Hangzhou 武汉=Wuhan 苏州=Suzhou 西安=Xi'an 南京=Nanjing 长沙=Changsha 郑州=Zhengzhou 合肥=Hefei 青岛=Qingdao 东莞=Dongguan 宁波=Ningbo 佛山=Foshan 济南=Jinan 无锡=Wuxi 沈阳=Shenyang 昆明=Kunming 福州=Fuzhou 厦门=Xiamen 温州=Wenzhou 石家庄=Shijiazhuang 大连=Dalian 哈尔滨=Harbin 金华=Jinhua 泉州=Quanzhou 南宁=Nanning 长春=Changchun 常州=Changzhou 南昌=Nanchang 南通=Nantong 贵阳=Guiyang 嘉兴=Jiaxing 徐州=Xuzhou 惠州=Huizhou 太原=Taiyuan 烟台=Yantai 临沂=Linyi 保定=Baoding 台州=Taizhou_(Zhejiang) 绍兴=Shaoxing 珠海=Zhuhai 洛阳=Luoyang 潍坊=Weifang
三亚=Sanya 三门峡=Sanmenxia 东营=Dongying 中山=Zhongshan 丹东=Dandong 丽水=Lishui 乌鲁木齐=Urumqi 九江=Jiujiang 云浮=Yunfu 信阳=Xinyang 兰州=Lanzhou 包头=Baotou 北海=Beihai 南充=Nanchong 南阳=Nanyang 吉林市=Jilin_City 周口=Zhoukou 呼和浩特=Hohhot 唐山=Tangshan 商丘=Shangqiu 大理=Dali 威海=Weihai 安庆=Anqing 安阳=Anyang 定州=Dingzhou 宜昌=Yichang 宿迁=Suqian 岳阳=Yueyang 常德=Changde 平顶山=Pingdingshan 廊坊=Langfang 开封=Kaifeng 张家口=Zhangjiakou 德州=Dezhou 扬州=Yangzhou 承德=Chengde 拉萨=Lhasa 揭阳=Jieyang 新乡=Xinxiang 日照=Rizhao 枣庄=Zaozhuang 桂林=Guilin 梅州=Meizhou 汕头=Shantou 汕尾=Shanwei 江门=Jiangmen 沧州=Cangzhou 河源=Heyuan 泰安=Tai'an 泰州=Taizhou_(Jiangsu) 泸州=Luzhou 济宁=Jining 济源=Jiyuan 海口=Haikou 淄博=Zibo 淮安=Huai'an 清远=Qingyuan 湖州=Huzhou 湛江=Zhanjiang 滨州=Binzhou 漯河=Luohe 潮州=Chaozhou 濮阳=Puyang 焦作=Jiaozuo 牡丹江=Mudanjiang 盐城=Yancheng 秦皇岛=Qinhuangdao 聊城=Liaocheng 肇庆=Zhaoqing 舟山=Zhoushan 茂名=Maoming 莱芜=Laiwu 菏泽=Heze 蚌埠=Bengbu 衡水=Hengshui 衢州=Quzhou 襄阳=Xiangyang 西宁=Xining 许昌=Xuchang 赣州=Ganzhou 辛集=Xinji 连云港=Lianyungang 遵义=Zunyi 邢台=Xingtai 邯郸=Handan 银川=Yinchuan 锦州=Jinzhou 镇江=Zhenjiang 阳江=Yangjiang 雄安新区=Xiong'an_New_Area 鞍山=Anshan 韶关=Shaoguan 驻马店=Zhumadian 鹤壁=Hebi
""".split())

# Optional navigation labels. The Chinese source label, reporting basis and
# exact original unit are always retained, independently of these display labels.
LABELS = {
    "地区生产总值":"Gross regional product","人均地区生产总值":"GDP per capita",
    "地区生产总值实际增速":"Real GDP growth","地区生产总值（现价本币）":"GDP (current local currency)",
    "地区生产总值（现价美元）":"GDP (current US dollars)","年末常住人口":"Year-end resident population",
    "常住人口":"Resident population","人口普查常住人口":"Census resident population",
    "年中人口":"Midyear population","年末户籍人口":"Year-end registered population",
    "出生人口":"Births","死亡人口":"Deaths","人口出生率":"Crude birth rate",
    "人口死亡率":"Crude death rate","人口自然增长率":"Rate of natural increase",
    "人口自然增加数":"Natural population increase","人口密度":"Population density",
    "结婚登记":"Registered marriages","离婚登记":"Registered divorces",
    "轨道交通运营里程":"Urban rail operating length","建成区面积":"Built-up area",
    "一般公共预算收入":"General public budget revenue","一般公共预算支出":"General public budget expenditure",
    "城镇登记失业率":"Urban registered unemployment rate","失业率":"Unemployment rate",
    "城镇化率":"Urbanization rate","居民人均可支配收入":"Disposable income per capita",
    "医院床位数":"Hospital beds","医生数":"Physicians","注册护士数":"Registered nurses",
    "总和生育率":"Total fertility rate","婴儿死亡率":"Infant mortality rate",
    "货物进口额":"Goods imports","货物出口额":"Goods exports",
    "第一产业增加值":"Primary sector value added","第二产业增加值":"Secondary sector value added",
    "第三产业增加值":"Tertiary sector value added","地方政府一般债务余额":"Outstanding local government general debt",
    "地方政府专项债务余额":"Outstanding local government special debt",
}
ROW_FIELDS = ["period","value","sourceId","status","observationId","hash","retrievedAt","olderSnapshot"]
HEX = re.compile(r"[0-9a-f]{64}")
PERIOD = re.compile(r"\d{4}(?:-(?:0[1-9]|1[0-2]|Q[1-4]))?")


def encode(obj):
    return json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(",",":"),allow_nan=False).encode()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def require(test, msg):
    if not test:
        raise ValueError(msg)


def safe_url(url):
    parsed = urlsplit(url)
    return parsed.scheme in ("http","https") and parsed.hostname and not parsed.username and not parsed.password


def checked_insert(mapping,key,record):
    if key in mapping:
        require(mapping[key] == record,"Two distinct records map to the same identifier.")
    else:
        mapping[key] = record


def project(db, stage, release, local_credits=None):
    require(db.execute("PRAGMA quick_check").fetchone()[0]=="ok","The release database failed its integrity check.")
    if local_credits is None:
        approved = db.execute("SELECT value FROM settings WHERE name='public_distribution_version'").fetchone()
        require(approved and approved[0]=="1","Expected a reviewed Jingwei public distribution.")
        rights_fields = "rights.credit,rights.terms,rights.catalogue,rights.mode"
        rights_join = "JOIN public_data_rights rights ON rights.source_url=s.url AND rights.mode IN ('facts_only','open_original')"
    else:
        # A private acquisition DB has no public_data_rights table.
        rights_fields = "o.publisher AS credit,'' AS terms,o.source_url AS catalogue,'private_local' AS mode"
        rights_join = ""
    num_rows, num_values = db.execute("SELECT count(*),count(value) FROM observations").fetchone()
    query = f"""
        SELECT o.id,o.region,o.metric,o.category,o.unit,o.basis,o.period,o.value,o.status,
               o.source_url,o.source_title,o.publisher,o.hash,o.retrieved_at,
               {rights_fields},
               (o.hash<>s.hash AND rolling.url IS NULL) older
        FROM observations o
        JOIN sources s ON s.url=o.source_url
        {rights_join}
        LEFT JOIN rolling_sources rolling ON rolling.url=o.source_url
        ORDER BY o.region,o.metric,o.unit,o.basis,o.period,o.id
    """
    metrics,sources,versions = {},{},{}
    names = set()
    regions = []
    summary = Counter()
    counts_by_metric = defaultdict(Counter)
    statuses = Counter()
    geodir = stage/"geo"
    geodir.mkdir()
    for name,records in itertools.groupby(db.execute(query),lambda row:row["region"]):
        series = defaultdict(list)
        for r in records:
            metric,category,unit,basis = (r[k] for k in ("metric","category","unit","basis"))
            mid = "cn_"+sha(encode([metric,category,unit,basis]))[:16]
            if mid not in metrics:
                metrics[mid] = dict(id=mid,name=metric,nameEn=LABELS.get(metric,""),category=category,unit=unit,basis=basis)
            else:
                require([metrics[mid][k] for k in ("name","category","unit","basis")] == [metric,category,unit,basis],"Metric key collision.")
            url,title,publisher = (r[k] for k in ("source_url","source_title","publisher"))
            version = (url,title,publisher)
            if version not in versions:
                require(safe_url(url),"Invalid source URL in the release.")
                require(not r["catalogue"] or safe_url(r["catalogue"]),"Invalid catalogue attribution URL.")
                sid = "s"+sha(encode(version))[:16]
                source = dict(url=url,title=title,publisher=publisher,credit=r["credit"],
                              terms=r["terms"],catalogue=r["catalogue"],rights=r["mode"])
                if local_credits and url in local_credits:
                    source.update({k:local_credits[url][k] for k in ("credit","terms","catalogue")})
                checked_insert(sources,sid,source)
                versions[version] = sid
            sid = versions[version]
            valid = r["value"] is not None
            require(not valid or math.isfinite(r["value"]),"Invalid observation value.")
            require(PERIOD.fullmatch(r["period"]),"Unknown period format: "+r["period"])
            require(HEX.fullmatch(r["hash"]),"Invalid observation receipt.")
            series[mid].append([r["period"],r["value"],sid,r["status"],r["id"],r["hash"],r["retrieved_at"],bool(r["older"])])
            counts_by_metric[mid].update(rows=1,numeric=int(valid))
            statuses[r["status"]] += 1
            names.add(metric)
        for mid in series:
            counts_by_metric[mid]["regions"] += 1
        allrows = [r for rows in series.values() for r in rows]
        count = len(allrows)
        numeric = sum(r[1] is not None for r in allrows)
        summary.update(rows=count,numeric=numeric,gaps=count-numeric)
        data = encode(dict(region=name,series=series))
        digest = sha(data)
        path = "geo/"+digest+".json"
        (stage/path).write_bytes(data)
        tier = CITIES.get(name,"")
        province = name in PROVINCES
        years = [int(r[0][:4]) for r in allrows]
        regions.append(dict(id=name,name=name,nameEn=NAMES.get(name,name).replace("_"," "),level="province" if province else "city" if tier else "supplemental",
                            municipality=name in MUNICIPALITIES,tier=tier,target=province or bool(tier),
                            rows=count,numeric=numeric,gaps=count-numeric,firstYear=min(years),lastYear=max(years),
                            shard=path,sha256=digest))
    require(summary["rows"]==num_rows and summary["numeric"]==num_values and num_rows>0,
            "One or more observations lacks a unique approved rights record.")
    for mid,c in counts_by_metric.items():
        metrics[mid].update(c)
    summary.update(regions=len(regions),targetRegions=sum(r["target"] for r in regions),metrics=len(names),
                   series=len(metrics),sources=len({s["url"] for s in sources.values()}))
    return dict(schemaVersion=1,release=release,distribution="public" if local_credits is None else "private-local",
                summary=summary,statuses=statuses,regions=regions,metrics=metrics,sources=sources,
                rowFields=ROW_FIELDS,attribution=ATTRIBUTION,tierSource=TIER_SOURCE,
                generatedAt=db.execute("SELECT MAX(retrieved_at) FROM observations").fetchone()[0])


def build(bundle, destination, expected_sha256=REVIEWED_ZIP_SHA256):
    bundle,destination = Path(bundle),Path(destination)
    require(HEX.fullmatch(expected_sha256),"Expected a specific reviewed SHA-256.")
    with bundle.open("rb") as file:
        checksum = hashlib.file_digest(file,"sha256").hexdigest()
        require(checksum==expected_sha256,"The archive differs from the selected reviewed release.")
        file.seek(0)
        destination.parent.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(dir=destination.parent,prefix=".jingwei-") as tmp:
            stage = Path(tmp)
            with zipfile.ZipFile(file) as archive:
                require(archive.namelist().count("macro.sqlite3")==1,"Missing or duplicate public database.")
                with archive.open("macro.sqlite3") as source, (stage/"public.sqlite").open("wb") as target:
                    shutil.copyfileobj(source,target)
            uri = (stage/"public.sqlite").absolute().as_uri()+"?mode=ro&immutable=1"
            with closing(sqlite3.connect(uri,uri=True)) as db:
                db.row_factory = sqlite3.Row
                index = project(db,stage,checksum)
            (stage/"index.json").write_bytes(encode(index))
            (destination/"geo").mkdir(parents=True,exist_ok=True)
            for f in (stage/"geo").iterdir():
                final = destination/"geo"/f.name
                if not final.is_file() or sha(final.read_bytes())!=f.stem:
                    os.replace(f,final)
            os.replace(stage/"index.json",destination/"index.json")
            return index["summary"]


def sync_local(database, directory):
    """Project a single committed read snapshot of a local acquisition DB.

    Return its index. Readers open directory/current.json then resolve
    directory/{release}/index.json and directory/{release}/{region.shard}.
    The API owner selects both paths; request bodies must not supply either.
    """
    directory = Path(directory).resolve()
    database = Path(database).resolve(strict=True)
    require(not directory.is_relative_to(OUTPUT.parents[1].resolve()),
            "Private snapshots must stay outside dist.")
    directory.mkdir(parents=True,exist_ok=True)
    # Serialize pointer updates across both local servers and CLI invocations.
    # Process exit releases the SQLite writer lock, including after interruption.
    with closing(sqlite3.connect(directory/".sync.sqlite3",timeout=30)) as lock:
        lock.execute("BEGIN IMMEDIATE")
        return _sync_local_locked(database,directory)


def _sync_local_locked(database,directory):
    # Attribution is reused by URL only. The private snapshot retains its
    # private distribution status even when individual URLs have public terms.
    with (OUTPUT/"index.json").open(encoding="utf8") as f:
        public = json.load(f)
    credits = {s["url"]:s for s in public["sources"].values()}
    with tempfile.TemporaryDirectory(dir=directory,prefix=".sync-") as tmp:
        stage = Path(tmp)/"snapshot"
        stage.mkdir()
        with closing(sqlite3.connect(database.as_uri()+"?mode=ro",uri=True,timeout=15)) as db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA query_only=ON")
            db.execute("BEGIN")
            index = project(db,stage,"",credits)
        index["release"] = sha(encode(index))
        release = index["release"]
        index_bytes = encode(index)
        (stage/"index.json").write_bytes(index_bytes)
        destination = directory/release
        try:
            stage.rename(destination)
        except OSError:
            # Another caller, or an earlier sync of exactly the same data, won.
            if not destination.is_dir():
                raise
            require((destination/"index.json").read_bytes()==index_bytes,"Conflicting local release index.")
            for region in index["regions"]:
                target = destination/region["shard"]
                if not target.is_file() or sha(target.read_bytes())!=region["sha256"]:
                    os.replace(stage/region["shard"],target)
        pointer = Path(tmp)/"current.json"
        pointer.write_bytes(encode(dict(release=release,summary=index["summary"])))
        os.replace(pointer,directory/"current.json")
    return index


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle",type=Path,help="The reviewed Jingwei public-data.zip")
    parser.add_argument("--out",type=Path,default=OUTPUT)
    parser.add_argument("--sha256",default=REVIEWED_ZIP_SHA256,help="Selected reviewed ZIP fingerprint")
    args = parser.parse_args()
    print(json.dumps(build(args.bundle,args.out,args.sha256),sort_keys=True))
