"""Local-only access to an operator-selected Jingwei installation and formula drafting."""
import hashlib
import http.client
import json
import os
import re
import socket
import sqlite3
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

from .private_copilot import ProviderError, spec

# The reviewed public Jingwei build predates the status API version field.
# Normalize checkout line endings before recognizing this exact program.
PUBLIC_LEGACY_APP_SHA256 = "be8a2e19d64b07551ed4e8920a96b5a38c1b0e30f1b89c77396b1e70f4b5ff02"

FORMULA_HELP = ("Use exact available identifiers, parentheses, decimal constants and + - * /. "
                "Functions: lag(x,n), change(x,n), pct_change(x,n), moving_avg(x,n), "
                "convolve(x,w0,w1,...), rolling_corr(x,y,n), percent(x), share(x), permille(x). "
                "For physical quantities, to_km(x) and to_miles(x) accept lengths, "
                "to_km2(a) and to_mi2(a) accept areas in m/km/ft/mi or their squares. "
                "For rail density convert the length and footprint separately before dividing. "
                "Annual lags use calendar years. GDP is output, not labor productivity. "
                "Treat correlations as descriptive. Never invent a missing input. "
                "If the inputs cannot support the request, return an empty expression and explain why.")
DRAFT_TOOL = spec("draft_indicator", FORMULA_HELP, {k:{"type":"string"} for k in ("name","expression","note")})
FORMULA_FUNCTIONS = {"lag","change","pct_change","moving_avg","convolve","rolling_corr","share","percent","permille",
                     "to_km","to_miles","to_km2","to_mi2"}
FORMULA_TOKEN = re.compile(r"\s+|(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?|[a-zA-Z_][a-zA-Z0-9_]*|[+*/(),-]")


def draft(client, payload):
    text = payload.get("question")
    fields = payload.get("variables")
    if not isinstance(text,str) or not 1 <= len(text.strip()) <= 1400 or not isinstance(fields,list) or not 1 <= len(fields) <= 80:
        raise ValueError("Choose source variables and enter a question of up to 1,400 characters.")
    inputs = []
    identifiers = set()
    for item in fields:
        identifier = item.get("id") if isinstance(item,dict) else None
        if (not isinstance(identifier,str) or not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_]{0,99}",identifier)
                or identifier in identifiers):
            raise ValueError("Invalid input variable.")
        identifiers.add(identifier)
        inputs.append({k:str(item.get(k,""))[:160] for k in ("id","name","unit")})
    messages = [{"role":"system","content":"Call draft_indicator to return a reproducible indicator for Civic Atlas. "+FORMULA_HELP},
                {"role":"user","content":json.dumps({"question":text,"inputs":inputs,
                            "language":"zh-CN" if payload.get("locale")=="zh-CN" else "en"},ensure_ascii=False)}]
    msg = client.reply(messages,[DRAFT_TOOL],require_tool=True)
    if not msg.get("tool_calls") and isinstance(msg.get("content"),str) and msg["content"].strip():
        messages.extend([{"role":"assistant","content":msg["content"][:1600]},
                         {"role":"user","content":"Return the formula with the native draft_indicator tool."}])
        msg = client.reply(messages,[DRAFT_TOOL],require_tool=True)
    try:
        call = msg["tool_calls"][0]["function"]
        result = json.loads(call["arguments"])
        if call["name"] != "draft_indicator" or not all(isinstance(result[k],str) for k in ("name","expression","note")):
            raise ValueError()
        expression=result["expression"]
        if len(expression)>1000:
            raise ValueError()
        at=0
        while at < len(expression):
            token=FORMULA_TOKEN.match(expression,at)
            if not token:
                raise ValueError()
            word=token.group()
            if (word[0].isalpha() or word[0]=="_") and word not in identifiers | FORMULA_FUNCTIONS:
                raise ValueError()
            at=token.end()
    except (IndexError,KeyError,TypeError,ValueError):
        raise ProviderError("The selected model could not produce a structured formula. Try a more specific question.") from None
    return {k:result[k][:1000] for k in ("name","expression","note")}


class ChinaWorkspace:
    console_ports = range(8896,8906)

    @staticmethod
    def instance_id(root):
        if not root:
            return None
        database = (Path(root)/"data"/"macro.sqlite3").resolve()
        return hashlib.sha256(os.path.normcase(str(database)).encode("utf8")).hexdigest()[:24]

    def __init__(self, root, workspace, ai_enabled):
        self.root = Path(root).resolve() if root else None
        self.identity = self.instance_id(self.root)
        self.workspace = Path(workspace)/(self.identity or "unconfigured")
        self.ai_enabled = ai_enabled
        self.lock = threading.Lock()
        self.open_lock = threading.Lock()
        self.error = ""
        self.database = self.root/"data"/"macro.sqlite3" if self.root else None

    def index_url(self):
        if not self.identity:
            return None
        pointer = self.workspace/"current.json"
        try:
            release = json.loads(pointer.read_bytes()).get("release")
        except (OSError,ValueError,AttributeError):
            return None
        if isinstance(release,str) and re.fullmatch("[a-f0-9]{64}",release) and (self.workspace/release/"index.json").is_file():
            return f"/api/china/releases/{release}/index.json"
        return None

    def status(self):
        return {"configured":bool(self.database and self.database.is_file()),"running":self.lock.locked(),
                "error":self.error,"indexUrl":self.index_url()}

    def sync(self):
        if not self.database or not self.database.is_file():
            raise ValueError("Configure an installed Jingwei ledger using --jingwei-root.")
        if self.lock.acquire(blocking=False):
            self.error = ""
            def worker():
                try:
                    from .china_bridge import sync_local
                    sync_local(self.database,self.workspace)
                except Exception as exc:
                    self.error = f"China synchronization failed ({type(exc).__name__}). The previous snapshot is available."
                finally:
                    self.lock.release()
            threading.Thread(target=worker,daemon=True).start()
        return self.status()

    def console(self):
        if not self.database or not self.database.is_file():
            raise ValueError("Configure an installed Jingwei workstation using --jingwei-root.")
        try:
            program = (self.root/"app.py").read_text(encoding="utf-8-sig")
            version_line = re.search(r"^LOCAL_API_VERSION\s*=\s*(\d+)\s*$",program,re.M)
            if version_line:
                api_version = int(version_line[1])
            elif hashlib.sha256(program.encode("utf-8")).hexdigest()==PUBLIC_LEGACY_APP_SHA256:
                api_version = None
            else:
                raise ValueError()
        except (OSError,ValueError):
            raise ValueError("Cannot identify the installed Jingwei console API version.") from None
        class LocalOnly(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args):
                return None
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}),LocalOnly())

        def read_status(url):
            with opener.open(url,timeout=1) as response:
                body=response.read(131073)
            if len(body)>131072:
                raise ValueError("Oversized Jingwei status.")
            return json.loads(body)

        def matching(port):
            url=f"http://127.0.0.1:{port}"
            try:
                with socket.create_connection(("127.0.0.1",port),timeout=.12):
                    pass
                info=read_status(url+"/api/status")
                if (not isinstance(info,dict) or info.get("app")!="cn-macro-observatory" or
                        info.get("instance")!=self.identity or info.get("api_version")!=api_version):
                    return None
                if not self.ai_enabled:
                    model=read_status(url+"/api/copilot/status")
                    if not isinstance(model,dict) or model.get("enabled") is not False:
                        return None
            except (OSError,ValueError,http.client.HTTPException,RecursionError):
                return None
            return url

        def available(port):
            with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as listener:
                if hasattr(socket,"SO_EXCLUSIVEADDRUSE"):
                    listener.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
                try:
                    listener.bind(("127.0.0.1",port))
                except OSError:
                    return False
                return True

        with self.open_lock:
            free=[]
            for port in self.console_ports:
                if available(port):
                    free.append(port)
                elif found := matching(port):
                    return found
            python = self.root/(".venv/Scripts/python.exe" if os.name=="nt" else ".venv/bin/python")
            if not python.is_file():
                raise ValueError("Start the installed Jingwei workstation in the selected AI mode, then reconnect.")
            env = {**os.environ,"MACRO_NO_BROWSER":"1","MACRO_DATA_DIR":str(self.database.parent)}
            if not self.ai_enabled:
                env["MACRO_AI_DISABLED"]="1"
            for port in free:
                # Native start_local.py reuses a matching database regardless of
                # model mode. A targeted launch leaves existing consoles alive.
                process=subprocess.Popen([str(python),str(self.root/"app.py"),"serve","--port",str(port)],
                                         cwd=self.root,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                                         stdin=subprocess.DEVNULL,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
                deadline=time.monotonic()+8
                while time.monotonic()<deadline:
                    time.sleep(.2)
                    if found := matching(port):
                        return found
                    if process.poll() is not None:
                        if available(port):
                            raise ValueError("The Jingwei console could not start. Check its local installation.")
                        break
                else:
                    raise ValueError("The Jingwei console is still starting. Reconnect in a moment.")
        raise ValueError("No available port for a matching Jingwei console.")

    def collection(self, adapter=None):
        """Only a known local console and its advertised adapters can start collection."""
        url = self.console()
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args):
                return None
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        def request(path, body=None):
            req = urllib.request.Request(url+path,data=body,headers={"Content-Type":"application/json","Origin":url})
            with opener.open(req,timeout=10) as res:
                content=res.read(131073)
            if len(content)>131072:
                raise ValueError("Oversized Jingwei response.")
            return json.loads(content)
        status = request("/api/status")
        names = status.get("adapters",[])
        result = {"kind":"china_collection","scope":"workstation","adapters":names,"running":bool(status.get("running")),
                  "active":status.get("active",[])[:10],"atlasUrl":"#china-sources"}
        if self.database and self.database.is_file():
            from contextlib import closing
            with closing(sqlite3.connect(self.database.as_uri()+"?mode=ro",uri=True,timeout=3)) as db:
                db.row_factory=sqlite3.Row
                columns={r[1] for r in db.execute("PRAGMA table_info(runs)")}
                fields=[key for key in ("id","adapter","status","started_at","finished_at","added","updated","emitted","issues") if key in columns]
                if {"id","status","adapter"}.issubset(fields):
                    result["lastRuns"]=[dict(r) for r in db.execute("SELECT "+",".join(fields)+" FROM runs ORDER BY id DESC LIMIT 6")]
        if adapter is not None:
            if not isinstance(adapter,str) or not re.fullmatch("[a-z_]{2,32}",adapter) or adapter not in names:
                raise ValueError("Choose a collector listed by china_collection_status.")
            receipt = request("/api/refresh",json.dumps({"adapter":adapter}).encode())
            result.update(adapter=adapter,started=receipt.get("started") is True,running=receipt.get("running") is True)
        return result
