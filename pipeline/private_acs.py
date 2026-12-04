"""Search official ACS table shells and acquire identified cells for private research."""
import csv
import hashlib
import io
import json
import re

from . import census


# Each supported table has one measurement unit for all its estimate lines.
# Labels, hierarchy, universe, and numeric data come from the requested edition.
TABLES = {
    "B01002": ("Population", "years"), "B08201": ("Housing", "households"),
    "B08301": ("Labor", "workers"), "C08301": ("Labor", "workers"),
    "B08303": ("Labor", "workers"), "B11001": ("Population", "households"),
    "B11003": ("Population", "families"), "B15003": ("Population", "people"),
    "B17001": ("Economy", "people"), "B19001": ("Economy", "households"),
    "B19013": ("Economy", "USD"), "B19113": ("Economy", "USD"), "B20002": ("Labor", "USD"),
    "B23025": ("Labor", "people"), "B25001": ("Housing", "units"), "B25002": ("Housing", "units"),
    "B25003": ("Housing", "units"), "B25010": ("Housing", "people per household"),
    "B25018": ("Housing", "rooms"), "B25024": ("Housing", "units"), "B25034": ("Housing", "units"),
    "B25038": ("Housing", "units"), "B25044": ("Housing", "units"), "B25058": ("Housing", "USD"),
    "B25064": ("Housing", "USD"), "B25070": ("Housing", "units"), "B25071": ("Housing", "%"),
    "B25077": ("Housing", "USD"), "B25106": ("Housing", "units"), "B28002": ("Economy", "households"),
}
WORD = re.compile(r"[a-z0-9_]+")
VARIABLE = re.compile(r"([BC]\d{5})_(\d{3})")


def tokens(text):
    return set(WORD.findall(text.lower())) - {"the", "of", "by", "in", "to", "and", "a", "for", "with"}


def period_title(text):
    # Only replace the price reference in currency tables. Age/cohort years in
    # row labels can be part of the definition and must never be normalized.
    return re.sub(r"\b20\d{2}(?= inflation-adjusted dollars)", "survey-year", text, flags=re.I)


def shell_url(year):
    return f"{census.ACS}{year}/table-based-SF/documentation/ACS{year}1YR_Table_Shells.txt"


def parse_shells(body):
    reader = csv.DictReader(io.StringIO(body.decode("utf-8-sig")), delimiter="|")
    required = {"Unique ID", "Table ID", "Label", "Indent", "Universe", "Title"}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("Unrecognized Census table shell.")
    variables, parents = {}, []
    previous = None
    for row in reader:
        table = row["Table ID"]
        if previous != table:
            parents = []
            previous = table
        code = row["Unique ID"]
        if table not in TABLES:
            continue
        depth = int(row["Indent"])
        label = row["Label"].strip().rstrip(":")
        if depth > len(parents) or depth < 0 or code in variables or not label:
            raise ValueError("Unexpected Census variable hierarchy.")
        parents = parents[:depth] + [label]
        if not code:
            continue
        if not VARIABLE.fullmatch(code) or not code.startswith(table + "_"):
            raise ValueError("Unexpected Census variable identifier.")
        category, unit = TABLES[table]
        path = " / ".join(parents[1:] if len(parents) > 1 and parents[0].lower() == "total" else parents)
        variables[code] = dict(variable=code, table=table, title=row["Title"].strip(),
                               line=path, universe=row["Universe"].strip(), category=category, unit=unit)
    if not variables:
        raise ValueError("No supported Census definitions were found.")
    return variables


class CensusResearch:
    def __init__(self, cache, catalog, offline=False):
        self.bulk = census.Bulk(cache, offline)
        self.last_year = catalog["metrics"]["population"]["lastYear"]
        self.geographies = catalog["geographies"]
        self.shells = {}

    def edition(self, year):
        if type(year) is not int or not 2021 <= year <= self.last_year:
            raise ValueError(f"Private ACS table imports support 2021–{self.last_year}.")
        if year not in self.shells:
            self.shells[year] = parse_shells(self.bulk.fetch(shell_url(year)))
        return self.shells[year]

    def search(self, query, year):
        if not isinstance(query, str) or not 1 <= len(query.strip()) <= 180:
            raise ValueError("Supply an English Census topic, table code, or variable ID.")
        source = self.edition(year)
        words = tokens(query)
        def score(v):
            code = v["variable"].lower()
            title, line = tokens(v["title"]), tokens(v["line"])
            overlap = words & (title | line | tokens(v["universe"]))
            if not overlap and code not in words and v["table"].lower() not in words:
                return 0
            return (1000 * (code in words) + 100 * (v["table"].lower() in words)
                    + 8 * len(words & line) + 4 * len(words & title) + len(overlap)
                    + 2 * (len(overlap) == len(words)))
        ranked = sorted(((score(v),v) for v in source.values()), key=lambda pair:(-pair[0],pair[1]["variable"]))
        return {"year":year, "sourceUrl":shell_url(year), "matches":[v for s,v in ranked[:14] if s>0],
                "supportedTables":len(TABLES)}

    def collect(self, variable, geography_ids, years):
        if not isinstance(variable,str) or not (match := VARIABLE.fullmatch(variable)) or match[1] not in TABLES:
            raise ValueError("Use a supported exact variable ID from the Census table search.")
        cohorts = {"all_states":"state", "all_cities":"city", "all_geographies":None}
        if isinstance(geography_ids,list) and len(geography_ids)==1 and isinstance(geography_ids[0],str) and geography_ids[0] in cohorts:
            kind = cohorts[geography_ids[0]]
            geography_ids = [gid for gid,g in self.geographies.items() if kind is None or g["type"]==kind]
        elif (not isinstance(geography_ids,list) or not 1 <= len(geography_ids) <= 12
                or any(not isinstance(g,str) or g not in self.geographies for g in geography_ids)):
            raise ValueError("Choose 1–12 exact geography IDs or one atlas cohort: all_states, all_cities, all_geographies.")
        if not isinstance(years,list) or not 1 <= len(years) <= 6 or any(type(y) is not int for y in years):
            raise ValueError("Choose 1–6 annual editions.")
        table, line = match[1], int(match[2])
        result, signature = [], None
        for year in sorted(set(years)):
            record = self.edition(year).get(variable)
            if not record:
                raise ValueError(f"Census did not list this variable in {year}.")
            meaning = {k:period_title(v) for k,v in record.items()}
            if signature and signature != meaning:
                raise ValueError("The Census definition changed between these editions. Review the years separately.")
            signature = meaning
            url = census.acs_url(year, table)
            rows = census.table_rows(self.bulk.fetch(url), table, year)
            estimate, margin = (census.column(table,line,kind,year) for kind in ("E","M"))
            if not {estimate,margin}.issubset(rows["0100000US"]):
                raise ValueError("Source columns do not match the selected estimate.")
            indicator = census.Indicator(variable,record["line"],record["category"],record["unit"],table,"",(line,))
            receipt = self.bulk.receipts[url]
            for gid in sorted(set(geography_ids)):
                fips = gid.split(":")[-1]
                code = ("0100000US" if gid == "US" else "0400000US"+fips if gid.startswith("state:")
                        else "1600000US"+fips)
                value, moe, gap = census.estimate(rows.get(code),indicator,year)
                result.append(dict(geo=gid, place=self.geographies[gid]["name"], year=year, value=value, moe=moe,
                                   gap=gap, url=url, sha256=receipt["sha256"], retrievedAt=receipt["retrievedAt"],
                                   definitionUrl=shell_url(year), definitionSha256=self.bulk.receipts[shell_url(year)]["sha256"],
                                   sourceUrl=f"https://data.census.gov/table/ACSDT1Y{year}.{table}"))
        content = {"definition":signature, "rows":result}
        content["candidate"] = hashlib.sha256(json.dumps(content, sort_keys=True).encode()).hexdigest()[:24]
        return content
