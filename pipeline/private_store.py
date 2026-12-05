"""Transactional workstation records. Public release files are immutable inputs."""
import csv
import io
import hashlib
import json
import sqlite3
import time
from collections import defaultdict
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qsl, urlencode

from .census import stamp
from . import projects


def packed(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


class Conflict(ValueError):
    pass


class Store:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        self.file = self.directory / "research.sqlite3"
        with self.db() as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS turns (
                    id TEXT PRIMARY KEY, thread TEXT NOT NULL, question TEXT NOT NULL, mode TEXT NOT NULL,
                    locale TEXT NOT NULL, release TEXT NOT NULL, created TEXT NOT NULL, lease REAL NOT NULL,
                    status TEXT NOT NULL, answer TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT ''
                );
                CREATE INDEX IF NOT EXISTS thread_order ON turns(thread,created);
                CREATE TABLE IF NOT EXISTS steps (
                    id INTEGER PRIMARY KEY, turn TEXT NOT NULL REFERENCES turns(id), name TEXT NOT NULL,
                    args TEXT NOT NULL, status TEXT NOT NULL, result TEXT NOT NULL DEFAULT '{}'
                );
                CREATE TABLE IF NOT EXISTS indicators (id TEXT PRIMARY KEY, definition TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS observations (
                    metric TEXT NOT NULL REFERENCES indicators(id), geo TEXT NOT NULL, year INTEGER NOT NULL,
                    value REAL, row_json TEXT NOT NULL, PRIMARY KEY(metric,geo,year)
                );
                CREATE INDEX IF NOT EXISTS observations_by_geo ON observations(geo,metric,year);
                CREATE TABLE IF NOT EXISTS changes (
                    id INTEGER PRIMARY KEY, turn TEXT NOT NULL REFERENCES turns(id), metric TEXT NOT NULL,
                    geo TEXT NOT NULL, year INTEGER NOT NULL, previous TEXT, current TEXT NOT NULL, checked TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS briefs (
                    id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE, body TEXT NOT NULL, evidence TEXT NOT NULL,
                    version INTEGER NOT NULL, updated TEXT NOT NULL, turn TEXT NOT NULL REFERENCES turns(id)
                );
                CREATE TABLE IF NOT EXISTS formulas (
                    name TEXT PRIMARY KEY, version INTEGER NOT NULL, record TEXT NOT NULL, turn TEXT NOT NULL REFERENCES turns(id)
                );
                CREATE TABLE IF NOT EXISTS brief_versions (
                    brief INTEGER NOT NULL, version INTEGER NOT NULL, record TEXT NOT NULL, PRIMARY KEY(brief,version)
                );
            """)
            db.executescript(projects.SCHEMA)
            db.execute("BEGIN IMMEDIATE")
            if "context_hash" not in {col[1] for col in db.execute("PRAGMA table_info(turns)")}:
                db.execute("ALTER TABLE turns ADD COLUMN context_hash TEXT NOT NULL DEFAULT ''")

            columns = {col[1] for col in db.execute("PRAGMA table_info(turns)")}
            for col in ("provider","model","route","project_id"):
                if col not in columns:
                    db.execute("ALTER TABLE turns ADD COLUMN "+col+" TEXT")
            if "provider" not in columns:
                db.execute("UPDATE turns SET provider='mimo',route='default' WHERE mode IN ('research','update') AND provider IS NULL")

    @contextmanager
    def db(self, write=False):
        conn = sqlite3.connect(self.file, timeout=15)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            if write:
                conn.execute("BEGIN IMMEDIATE")
            yield conn
            conn.commit()
        finally:
            conn.close()

    @staticmethod
    def recover(conn):
        conn.execute("""UPDATE turns SET status='interrupted',error='The worker stopped before completing this turn.'
                        WHERE status='running' AND lease < ?""", (time.time(),))
        conn.execute("""UPDATE steps SET status='failed',result=? WHERE status='running' AND
                         turn IN (SELECT id FROM turns WHERE status='interrupted')""",
                     (packed({"error":"The worker stopped during this step."}),))

    def start(self, request):
        fields = [request[k] for k in ("id","thread","question","mode","locale","release")]
        identity = [request.get("workspace"), request.get("imports"),request.get("context","")]
        binding = request.get("project")
        if binding:
            identity.append(binding)
        if request.get("newProject"):
            identity.append("create_project")
        fields.append(hashlib.sha256(packed(identity).encode("utf-8")).hexdigest())
        fields.extend(request.get(k) for k in ("provider","model","route"))
        with self.db(write=True) as db:
            previous = db.execute("SELECT id,thread,question,mode,locale,release,context_hash,provider,model,route FROM turns WHERE id=?",fields[:1]).fetchone()
            if previous:
                if (list(previous)[:6] != fields[:6] or (previous["context_hash"] and previous["context_hash"] != fields[6])
                        or (previous["model"] is not None and list(previous)[7:] != fields[7:])
                        or (previous["provider"] and fields[7] and previous["provider"] != fields[7])):
                    raise Conflict("This request ID already identifies a different turn.")
                return False
            if binding:
                projects.Projects.version(projects.Projects.row(db,binding["id"]),binding["version"])
            self.recover(db)
            if db.execute("SELECT 1 FROM turns WHERE status='running'").fetchone():
                raise Conflict("A private research turn is already running.")
            db.execute("INSERT INTO turns(id,thread,question,mode,locale,release,context_hash,provider,model,route,project_id,created,lease,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                       (*fields,binding["id"] if binding else None,stamp(),time.time()+600,"running"))
            return True

    def step(self, turn, name, args):
        with self.db(write=True) as db:
            alive = db.execute("UPDATE turns SET lease=? WHERE id=? AND status='running'", (time.time()+600,turn))
            if not alive.rowcount:
                raise Conflict("This research turn is no longer active.")
            return db.execute("INSERT INTO steps(turn,name,args,status) VALUES(?,?,?,'running')",
                              (turn,name,packed(args))).lastrowid

    def step_done(self, step, ok, result, db=None):
        if db is None:
            with self.db(write=True) as conn:
                self.step_done(step,ok,result,conn)
                return
        db.execute("UPDATE steps SET status=?,result=? WHERE id=? AND status='running'",("ok" if ok else "failed",packed(result),step))

    def finish(self, turn, status, answer="", error=""):
        with self.db(write=True) as db:
            db.execute("UPDATE turns SET status=?,answer=?,error=? WHERE id=? AND status='running'",
                       (status,answer,error,turn))
            db.execute("UPDATE steps SET status='failed',result=? WHERE turn=? AND status='running'",
                       (packed({"error":"The worker stopped before recording a result."}),turn))

    def cancel(self, turn):
        with self.db(write=True) as db:
            active = db.execute("UPDATE turns SET status='cancelled' WHERE id=? AND status='running'",(turn,)).rowcount
            if active:
                db.execute("UPDATE steps SET status='failed',result=? WHERE turn=? AND status='running'",
                           (packed({"error":"Stopped by user before this step completed."}),turn))
        return self.turn(turn)

    def renew(self, turn):
        with self.db(write=True) as db:
            db.execute("UPDATE turns SET lease=? WHERE id=? AND status='running'", (time.time()+600,turn))

    @staticmethod
    def active_write(db, turn, step, name):
        active = db.execute("""SELECT 1 FROM steps s JOIN turns t ON t.id=s.turn
            WHERE s.id=? AND t.id=? AND s.name=? AND t.mode IN ('update','manual') AND
                  s.status='running' AND t.status='running' AND t.lease>=?""", (step,turn,name,time.time()))
        if active.fetchone() is None:
            raise Conflict("This action no longer belongs to an active update turn.")

    def turn(self, tid):
        with self.db() as db:
            row = db.execute("SELECT * FROM turns WHERE id=?",(tid,)).fetchone()
            if not row:
                raise KeyError("Unknown turn.")
            out = dict(row)
            out.pop("lease")
            out.pop("context_hash", None)
            if out["status"] == "running" and row["lease"] < time.time():
                out.update(status="interrupted", error="The worker stopped before completing this turn.")
            out["steps"] = [dict(name=s["name"],args=json.loads(s["args"]),status=s["status"],result=json.loads(s["result"]))
                            for s in db.execute("SELECT * FROM steps WHERE turn=? ORDER BY id",(tid,))]
            if out["status"] == "interrupted":
                for step in out["steps"]:
                    if step["status"] == "running":
                        step.update(status="failed",result={"error":"The worker stopped during this step."})
            if out["status"] in ("completed","incomplete") and not any(s["status"]=="ok" for s in out["steps"]):
                out.update(status="incomplete", answer=("本轮没有取得可核验的证据或写入凭据。请重试。"
                           if out["locale"]=="zh-CN" else "No verified evidence or write receipt was returned in this turn. Retry the request."))
            return out

    def history(self, thread, limit=14, *, provider=None, route=None, project_id=None):
        query = "SELECT id FROM turns WHERE thread=?"
        params = [thread]
        if provider is not None:
            query += " AND provider=? AND route=?"
            params.extend([provider,route])
            query += " AND project_id IS ?"
            params.append(project_id)
        with self.db() as db:
            ids = [r[0] for r in db.execute(query+" ORDER BY rowid DESC LIMIT ?",(*params,limit))]
        return [self.turn(tid) for tid in reversed(ids)]

    def threads(self):
        with self.db() as db:
            return [dict(r) for r in db.execute("""SELECT t.thread,t.question,t.created FROM turns t
                    JOIN (SELECT max(rowid) AS last FROM turns GROUP BY thread) h ON t.rowid=h.last
                    ORDER BY t.rowid DESC LIMIT 60""")]

    def save_observations(self, candidate, turn, step):
        definition = candidate["definition"]
        mid = "private_acs_" + definition["variable"].lower()
        counts = dict(added=0, revised=0, unchanged=0)
        checked = stamp()
        with self.db(write=True) as db:
            self.active_write(db, turn, step, "save_observations")
            previous = db.execute("SELECT definition FROM indicators WHERE id=?",(mid,)).fetchone()
            if previous and json.loads(previous[0]) != definition:
                raise ValueError("Stored indicator definition differs from this source edition.")
            db.execute("INSERT OR IGNORE INTO indicators VALUES(?,?)",(mid,packed(definition)))
            for r in candidate["rows"]:
                key = (mid,r["geo"],r["year"])
                existing = db.execute("SELECT row_json FROM observations WHERE metric=? AND geo=? AND year=?",key).fetchone()
                old = json.loads(existing[0]) if existing else None
                if old and old["value"] is not None and r["value"] is None:
                    raise ValueError("An existing value would become missing. The import was rolled back.")
                value = packed(r)
                same = old is not None and all(v==old.get(k) for k,v in r.items() if k!="retrievedAt")
                if same:
                    counts["unchanged"] += 1
                    continue
                db.execute("""INSERT INTO observations VALUES(?,?,?,?,?) ON CONFLICT(metric,geo,year)
                              DO UPDATE SET value=excluded.value,row_json=excluded.row_json""", (*key,r["value"],value))
                db.execute("INSERT INTO changes(turn,metric,geo,year,previous,current,checked) VALUES(?,?,?,?,?,?,?)",
                           (turn,*key,existing[0] if existing else None,value,checked))
                counts["revised" if old else "added"] += 1
            result = dict(**counts, metric=mid, variable=definition["variable"], checkedAt=checked,
                          geo=candidate["rows"][0]["geo"], name=self.indicator_name(definition))
            self.step_done(step,True,result,db)
        return result

    @staticmethod
    def indicator_name(d):
        return d["title"] if d["line"].lower() == "total" else d["title"] + " · " + d["line"]

    def catalog(self):
        with self.db() as db:
            db.execute("BEGIN")
            revision = db.execute("SELECT COALESCE(max(id),0) FROM changes").fetchone()[0]
            definitions = {r[0]:json.loads(r[1]) for r in db.execute("SELECT * FROM indicators")}
            grouped = db.execute("""SELECT metric,geo,min(year),max(year),count(*),count(value)
                                    FROM observations GROUP BY metric,geo""").fetchall()
        metrics, coverage = {}, {}
        for mid,gid,first,last,count,numeric in grouped:
            d = definitions[mid]
            if mid not in metrics:
                metrics[mid] = dict(id=mid,name=self.indicator_name(d),description=d["title"]+". "+d["line"]+". Universe: "+d["universe"]+".",
                                    category=d["category"],unit=d["unit"],source="private_acs",table=d["table"],
                                    method="ACS 1-year direct estimate "+d["variable"]+".", frequency="Annual",
                                    geoCount=0,firstYear=first,lastYear=last,scopeCounts={},private=True)
            m = metrics[mid]
            m.update(firstYear=min(m["firstYear"],first), lastYear=max(m["lastYear"],last),geoCount=m["geoCount"]+1)
            scope = "nation" if gid=="US" else "state" if gid.startswith("state:") else "city"
            if numeric:
                m["scopeCounts"][scope] = m["scopeCounts"].get(scope,0)+1
            m["url"] = f"https://data.census.gov/table/ACSDT1Y{m['lastYear']}.{d['table']}"
            c = coverage.setdefault(gid,{"series":0,"available":0})
            c["series"] += 1
            c["available"] += int(numeric>0)
        return {"metrics":metrics,"coverage":coverage,"revision":revision}

    def records(self, mid=None, gid=None):
        column, selector = ("metric",mid) if mid else ("geo",gid)
        with self.db() as db:
            return [(r["metric"],json.loads(r["row_json"])) for r in db.execute(
                f"SELECT metric,row_json FROM observations WHERE {column}=? ORDER BY metric,geo,year",(selector,))]

    def geography(self, gid):
        out = {}
        for mid,r in self.records(gid=gid):
            s = out.setdefault(mid,dict(points=[],moe=[],missingReasons={},privateReceipts={}))
            y = r["year"]
            s["points"].append([y,r["value"]])
            s["moe"].append(r["moe"])
            if r["gap"]:
                s["missingReasons"][str(y)] = r["gap"]
            s["privateReceipts"][str(y)] = {k:r[k] for k in ("sourceUrl","url","sha256","retrievedAt","definitionUrl","definitionSha256")}
        return out

    def metric(self, mid):
        out = defaultdict(list)
        for _,r in self.records(mid=mid):
            out[r["geo"]].append([r["year"],r["value"]])
        return out

    def metric_csv(self, mid):
        rows = self.records(mid=mid)
        if not rows:
            raise KeyError("Unknown private indicator.")
        with self.db() as db:
            definition = json.loads(db.execute("SELECT definition FROM indicators WHERE id=?",(mid,)).fetchone()[0])
        output = io.StringIO(newline="")
        writer = csv.writer(output)
        writer.writerow(["geography_id","geography","year","variable","indicator","unit","value","moe_90","gap",
                         "source_url","file_url","file_sha256","retrieved_at","definition_url","definition_sha256"])
        for _,r in rows:
            writer.writerow([r["geo"],r["place"],r["year"],definition["variable"],self.indicator_name(definition),
                             definition["unit"],r["value"],r["moe"],r["gap"],r["sourceUrl"],r["url"],r["sha256"],
                             r["retrievedAt"],r["definitionUrl"],r["definitionSha256"]])
        return output.getvalue().encode("utf-8-sig")

    def save_brief(self, title, body, evidence, turn, step, brief_id=None, version=None):
        with self.db(write=True) as db:
            now = stamp()
            self.active_write(db, turn, step, "save_brief")
            if brief_id is None:
                if db.execute("SELECT 1 FROM briefs WHERE title=?",(title,)).fetchone():
                    raise ValueError("A brief with this title exists. Read it and update its ID and version.")
                version = 1
                brief_id = db.execute("INSERT INTO briefs(title,body,evidence,version,updated,turn) VALUES(?,?,?,?,?,?)",
                                      (title,body,packed(evidence),version,now,turn)).lastrowid
            else:
                prior = db.execute("SELECT * FROM briefs WHERE id=?",(brief_id,)).fetchone()
                if not prior or prior["version"] != version:
                    raise Conflict("Read the current brief version before updating it.")
                if db.execute("SELECT 1 FROM briefs WHERE title=? AND id<>?", (title,brief_id)).fetchone():
                    raise ValueError("Another saved brief already uses this title.")
                version += 1
                db.execute("UPDATE briefs SET title=?,body=?,evidence=?,version=?,updated=?,turn=? WHERE id=?",
                           (title,body,packed(evidence),version,now,turn,brief_id))
            result = dict(id=brief_id,title=title,version=version,updated=now)
            db.execute("INSERT INTO brief_versions VALUES(?,?,?)",(brief_id,version,packed({**result,"body":body,"evidence":evidence})))
            self.step_done(step,True,result,db)
        return result

    def briefs(self, brief_id=None, version=None):
        with self.db() as db:
            if brief_id is not None:
                r = db.execute("SELECT * FROM briefs WHERE id=?",(brief_id,)).fetchone()
                if not r:
                    raise ValueError("Unknown saved brief.")
                if version is not None:
                    saved = db.execute("SELECT record FROM brief_versions WHERE brief=? AND version=?", (brief_id,version)).fetchone()
                    if not saved:
                        raise ValueError("Unknown saved revision.")
                    return {**json.loads(saved[0]),"latestVersion":r["version"]}
                return {**dict(r),"evidence":json.loads(r["evidence"]),"latestVersion":r["version"]}
            return [dict(r) for r in db.execute("SELECT id,title,version,updated FROM briefs ORDER BY updated DESC,id DESC")]

    def save_formula(self, name, analysis, turn, step, version=None):
        with self.db(write=True) as db:
            self.active_write(db,turn,step,"save_indicator")
            row = db.execute("SELECT version FROM formulas WHERE name=?", (name,)).fetchone()
            current = row["version"] if row else None
            if (version is not None and type(version) is not int) or current != version:
                raise Conflict("Read the current indicator version before updating this name.")
            params = [(k,v) for k,v in parse_qsl(analysis["atlasUrl"].partition("?")[2]) if k!="n"]
            url = "#lab?"+urlencode(params+[("n",name)])
            record = {"name":name,"expression":analysis["expression"],"regions":analysis["regions"],
                      "common":analysis["common"],"from":analysis.get("from") or "","to":analysis.get("to") or "",
                      "version":(version or 0)+1,"releases":analysis["releases"],"updated":stamp(),
                      "atlasUrl":url,"userInputs":[i for i in analysis["inputs"] if i.startswith("user_")],
                      "evidence":analysis["ref"],"turn":turn}
            db.execute("INSERT OR REPLACE INTO formulas VALUES(?,?,?,?)",(name,record["version"],packed(record),turn))
            self.step_done(step,True,record,db)
            return record

    def formulas(self):
        with self.db() as db:
            return [json.loads(r[0]) for r in db.execute("SELECT record FROM formulas ORDER BY rowid DESC")]
