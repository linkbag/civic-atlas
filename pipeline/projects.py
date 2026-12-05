"""Named local research projects. Human and copilot edits share the same revision journal."""
import hashlib
import json
import time
import uuid

from .census import stamp

SCHEMA = """
CREATE TABLE IF NOT EXISTS projects(
 id TEXT PRIMARY KEY, version INTEGER NOT NULL, document TEXT NOT NULL, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS project_changes(
 id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), fingerprint TEXT NOT NULL,
 base INTEGER NOT NULL, applied INTEGER, status TEXT NOT NULL, origin TEXT NOT NULL,
 before_doc TEXT NOT NULL, after_doc TEXT NOT NULL, created TEXT NOT NULL, turn TEXT REFERENCES turns(id));
CREATE INDEX IF NOT EXISTS project_change_order ON project_changes(project,created);
"""
LIMITS = {"title":160, "question":2500, "notes":9000}


def identifier(value):
    try:
        if str(uuid.UUID(value)) == value:
            return value
    except (ValueError, AttributeError, TypeError):
        pass
    raise ValueError("Invalid project or action ID.")


def string(value, limit, required=False):
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise ValueError("A project field is empty or exceeds its length limit.")
    return value.strip()


def dump(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(dump(value).encode()).hexdigest()


def snapshot(item):
    if item.get("kind") != "analysis" or not item.get("observations"):
        raise ValueError("Add an indicator using a calculation from this turn.")
    if not any(r["value"] is not None for r in item["observations"]):
        raise ValueError("This calculation returned only gaps. Choose a covered region or period.")
    return {k:item[k] for k in ("expression","regions","from","to","common","inputs","observations",
            "sources","comparison","comparisonZh","definitions","commonYears","latestCommon","periodCount","releases","atlasUrl") if k in item}


def project_binding(value):
    if value is None:
        return None
    if not isinstance(value, dict) or set(value) != {"id","version"} or type(value["version"]) is not int or value["version"] < 1:
        raise ValueError("Choose a saved project and its current revision.")
    return {"id":identifier(value["id"]), "version":value["version"]}


def apply_fields(before, patch, evidence, change_id):
    if not isinstance(patch, dict) or set(patch) - (LIMITS.keys() | {"add","remove","rename"}):
        raise ValueError("Unknown project field.")
    after = {**before, "cards":[dict(c) for c in before["cards"]]}
    for k, limit in LIMITS.items():
        if k in patch:
            after[k] = string(patch[k], limit, k == "title")
    cards = {c["id"]:c for c in after["cards"]}
    touched = set()
    for k in ("remove","rename","add"):
        entries = patch.get(k, [])
        if not isinstance(entries, list) or len(entries) > 24:
            raise ValueError("Select up to 24 project indicators.")
        for index, item in enumerate(entries):
            if k == "add":
                if not isinstance(item, dict) or set(item) != {"label","evidence"} or not isinstance(item["evidence"], str):
                    raise ValueError("Supply a label and a calculation reference.")
                analysis = snapshot(evidence.get(item["evidence"], {}))
                cid = str(uuid.uuid5(uuid.UUID(change_id), str(index)))
                cards[cid] = {"id":cid, "label":string(item["label"], 120, True), "analysis":analysis}
                continue
            if k == "rename" and (not isinstance(item,dict) or set(item) != {"id","label"}):
                raise ValueError("Supply an existing indicator ID and a new label.")
            cid = identifier(item if k == "remove" else item["id"])
            if cid not in cards or cid in touched:
                raise ValueError("This indicator is absent or selected twice.")
            touched.add(cid)
            if k == "remove":
                del cards[cid]
            else:
                cards[cid]["label"] = string(item["label"], 120, True)
    after["cards"] = list(cards.values())
    if len(cards) > 24:
        raise ValueError("A project holds up to 24 indicators.")
    return after


def short_card(card):
    a = card["analysis"]
    latest = {}
    for r in a["observations"]:
        if r["region"] not in latest or r["period"] > latest[r["region"]]["period"]:
            latest[r["region"]] = {k:r.get(k) for k in ("region","place","period","value","unit","sourceUrl")}
    return {"id":card["id"], "label":card["label"], "preview":list(latest.values()), **{k:a[k] for k in ("expression","regions","from","to","releases","atlasUrl") if k in a}}


def difference(before, after):
    fields = {k:{"before":before[k],"after":after[k]} for k in LIMITS if before[k] != after[k]}
    old = {c["id"]:c for c in before["cards"]}
    new = {c["id"]:c for c in after["cards"]}
    return {"fields":fields, "added":[short_card(c) for k,c in new.items() if k not in old],
            "removed":[short_card(c) for k,c in old.items() if k not in new],
            "renamed":[{"id":k,"before":old[k]["label"],"after":c["label"]} for k,c in new.items() if k in old and old[k]["label"] != c["label"]]}


class Projects:
    def __init__(self, store):
        self.store = store

    @staticmethod
    def row(db, pid):
        r = db.execute("SELECT * FROM projects WHERE id=?", (identifier(pid),)).fetchone()
        if r is None:
            raise KeyError("Unknown project.")
        return r

    @staticmethod
    def version(row, expected):
        from .private_store import Conflict
        if type(expected) is not int or row["version"] != expected:
            raise Conflict("This project changed. Reopen its current revision before editing.")

    def list(self):
        with self.store.db() as db:
            return [dict(r) for r in db.execute("""SELECT id,version,updated,json_extract(document,'$.title') AS title,
                      json_array_length(document,'$.cards') AS indicators FROM projects ORDER BY updated DESC,rowid DESC""")]

    def get(self, pid, history=True):
        with self.store.db() as db:
            db.execute("BEGIN")
            row = self.row(db, pid)
            result = {**json.loads(row["document"]), "id":pid, "version":row["version"], "updated":row["updated"]}
            if history:
                result["changes"] = [self.receipt(r, diff=True) for r in db.execute("""SELECT * FROM project_changes WHERE project=?
                    AND (status='pending' OR rowid IN (SELECT rowid FROM project_changes WHERE project=? ORDER BY rowid DESC LIMIT 30)) ORDER BY rowid DESC""",(pid,pid))]
            return result

    @staticmethod
    def receipt(row, diff=False):
        result = {"kind":"project_change","project":row["project"],"change":row["id"],"status":row["status"],
                  "origin":row["origin"],"base":row["base"],"version":row["applied"],"created":row["created"],
                  "atlasUrl":"#projects/"+row["project"]}
        if diff:
            result["diff"] = difference(json.loads(row["before_doc"]), json.loads(row["after_doc"]))
        return result

    def manual_replay(self, pid, cid, base, patch, create, identity):
        from .private_store import Conflict
        fingerprint = digest([pid,base,patch,create,False,"manual",None,identity])
        with self.store.db() as db:
            row = db.execute("SELECT * FROM project_changes WHERE id=?", (cid,)).fetchone()
            if row:
                if row["fingerprint"] != fingerprint:
                    raise Conflict("This action ID was used for a different edit.")
                return self.receipt(row)
        return None

    def change(self, pid, cid, base, patch, evidence, *, create=False, review=False, actor=None, identity=None):
        from .private_store import Conflict
        identifier(pid)
        identifier(cid)
        if type(base) is not int or base < 0 or (create and (base != 0 or review)):
            raise ValueError("Invalid project revision.")
        origin = "copilot" if actor else "manual"
        fingerprint = digest([pid,base,patch,create,review,origin,actor[0] if actor else None,identity])
        with self.store.db(write=True) as db:
            if actor:
                tid, step, tool = actor
                needed = "review" if review else "update"
                live = db.execute("""SELECT t.project_id FROM turns t JOIN steps s ON t.id=s.turn WHERE t.id=? AND s.id=? AND s.name=?
                       AND t.mode=? AND t.status='running' AND s.status='running' AND t.lease>=?""",
                       (tid,step,tool,needed,time.time())).fetchone()
                if not live or live[0] != (None if create else pid):
                    raise Conflict("This tool no longer has access to the selected project.")
            prior = db.execute("SELECT * FROM project_changes WHERE id=?", (cid,)).fetchone()
            if prior:
                if prior["fingerprint"] != fingerprint:
                    raise Conflict("This action ID was used for a different edit.")
                result = self.receipt(prior)
            else:
                if create:
                    if db.execute("SELECT 1 FROM projects WHERE id=?", (pid,)).fetchone():
                        raise Conflict("This project ID is already in use.")
                    before = {"title":"","question":"","notes":"","cards":[]}
                else:
                    row = self.row(db,pid)
                    self.version(row,base)
                    before = json.loads(row["document"])
                after = apply_fields(before,patch,evidence,cid)
                if not after["title"] or after == before:
                    raise ValueError("Supply a title or a change to a project field.")
                now = stamp()
                version = None if review else base+1
                if create:
                    db.execute("INSERT INTO projects VALUES(?,?,?,?)", (pid,version,dump(after),now))
                elif not review:
                    db.execute("UPDATE projects SET version=?,document=?,updated=? WHERE id=?", (version,dump(after),now,pid))
                db.execute("INSERT INTO project_changes VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                           (cid,pid,fingerprint,base,version,"pending" if review else "applied",origin,dump(before),dump(after),now,actor[0] if actor else None))
                result = self.receipt(db.execute("SELECT * FROM project_changes WHERE id=?", (cid,)).fetchone())
            if actor:
                self.store.step_done(actor[1],True,result,db)
            return result

    def transition(self, pid, cid, action):
        from .private_store import Conflict
        with self.store.db(write=True) as db:
            row = self.row(db,pid)
            change = db.execute("SELECT * FROM project_changes WHERE id=? AND project=?", (identifier(cid),pid)).fetchone()
            if not change:
                raise KeyError("Unknown project change.")
            target = {"apply":"applied","discard":"discarded","undo":"undone"}.get(action)
            if not target:
                raise ValueError("Unknown project action.")
            if change["status"] == target:
                return self.receipt(change)
            required = "applied" if action == "undo" else "pending"
            if change["status"] != required or (action == "undo" and change["base"] == 0):
                raise Conflict("This action is unavailable for the current change.")
            if action != "discard":
                self.version(row, change["applied"] if action == "undo" else change["base"])
                version = row["version"] + 1
                document = change["before_doc"] if action == "undo" else change["after_doc"]
                db.execute("UPDATE projects SET version=?,document=?,updated=? WHERE id=?", (version,document,stamp(),pid))
                if action == "apply":
                    db.execute("UPDATE project_changes SET applied=? WHERE id=?", (version,cid))
            db.execute("UPDATE project_changes SET status=? WHERE id=?", (target,cid))
            return self.receipt(db.execute("SELECT * FROM project_changes WHERE id=?", (cid,)).fetchone())
