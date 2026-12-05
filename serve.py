"""Serve Civic Atlas, the manual collector, and explicitly enabled loopback copilots."""
import argparse
import errno
import functools
import hashlib
import json
import os
import re
import socket
import threading
import urllib.error
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
from pipeline import jobs, world_workstation, model_providers
from pipeline.private_copilot import DEFAULT_MODEL, MiMo, Workbench, valid_id
from pipeline.private_store import Conflict

DIST = Path(__file__).resolve().parent / "dist"
WORKSPACE_ID = hashlib.sha256(str(DIST.parent).encode("utf-8")).hexdigest()[:24]
from pipeline import project_actions
from pipeline.projects import Projects, identifier

WORKSTATION_API = 5
OLLAMA = "http://127.0.0.1:11434"
MODEL_LOCK = threading.BoundedSemaphore(1)


def ollama(endpoint, payload=None, timeout=3):
    body = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(OLLAMA + endpoint, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as result:
        return json.load(result)


def snapshot():
    release = json.loads((DIST / "data/current.json").read_text("utf8"))["release"]
    if not re.fullmatch(r"[0-9a-f]{20}", release):
        raise ValueError("Invalid release pointer")
    return release, json.loads((DIST / "data/releases" / release / "catalog.json").read_text("utf8"))


def model_selection(model, question, ids, metrics):
    available = [{"id": i, "indicator": metrics[i]["name"], "definition": metrics[i]["description"][:220]}
                 for i in ids]
    schema = {"type": "object", "properties": {"indicators": {"type": "array", "minItems": 1, "maxItems": 3,
              "items": {"type": "string", "enum": ids}}}, "required": ["indicators"], "additionalProperties": False}
    prompt = "Select up to three indicator IDs most relevant to the research question. Prefer complementary evidence. Return JSON with only an indicators array."
    result = ollama("/api/chat", {"model": model, "stream": False, "format": schema,
        "messages": [{"role": "system", "content": prompt},
                     {"role": "user", "content": json.dumps({"question": question, "available": available})}],
        "options": {"temperature": 0, "num_predict": 100, "num_ctx": 4096}, "keep_alive": "5m"}, timeout=90)
    selected = json.loads(result["message"]["content"]).get("indicators")
    if not isinstance(selected, list) or not 1 <= len(selected) <= 3 or any(i not in ids for i in selected):
        raise ValueError("Model did not select valid indicators")
    return list(dict.fromkeys(selected))


class AtlasServer(ThreadingHTTPServer):
    # A cold dashboard loads several ES modules and regional data shards concurrently.
    request_queue_size = 64

    def server_bind(self):
        # Windows SO_REUSEADDR permits two listeners on the same port. An
        # exclusive bind keeps a manual-mode launch attached to its own server.
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.allow_reuse_address = False
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class AtlasHandler(SimpleHTTPRequestHandler):
    def allowed_host(self):
        hosts = {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}
        return self.headers.get("Host") in hosts

    def reply(self, status, obj):
        # Closing a socket with a small unread POST body can discard the HTTP
        # response on Windows. Finish bounded requests before returning errors.
        if status>=400 and self.command=="POST" and not getattr(self,"body_read",False):
            length=self.headers.get("Content-Length","0")
            self.close_connection=True
            if not self.headers.get("Transfer-Encoding") and re.fullmatch(r"[0-9]{1,5}",length) and 0<int(length)<=20000:
                self.connection.settimeout(1)
                try:
                    self.rfile.read(int(length))
                except OSError:
                    pass
        buf = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(buf)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(buf)

    def do_GET(self):
        if not self.allowed_host():
            return self.reply(403, {"error": "Use the local atlas origin."})
        path = urlsplit(self.path).path
        if path == "/api/runtime":
            return self.reply(200, {"workstation": True, "workstationApi": WORKSTATION_API, "aiEnabled": self.server.ai_enabled,
                                    "projectEditor": bool(getattr(self.server,"project_bench",None) or getattr(self.server,"bench",None)),
                                    "projectReadOnly": getattr(self.server,"project_readonly",False), "manualAcquisition": True, "chinaInstance":getattr(getattr(self.server,"china",None),"identity",None), "chinaIndexUrl": self.server.china.index_url() if getattr(self.server,"china",None) else None, "workspaceId": WORKSPACE_ID,
                                    "provider": getattr(self.server, "provider", "ollama") if self.server.ai_enabled else None,
                                    "privateWorkspace": getattr(self.server, "private_id", None)})
        if path == "/api/projects" or path.startswith("/api/projects/"):
            return self.project_request(path)
        if path.startswith("/api/china/"):
            if self.headers.get("Sec-Fetch-Site") == "cross-site":
                return self.reply(403, {"error":"Use the local atlas origin."})
            if path=="/api/china/status":
                return self.reply(200,self.server.china.status())
            match = re.fullmatch(r"/api/china/releases/([a-f0-9]{64})/(index\.json|geo/[a-f0-9]{64}\.json)",path)
            if match:
                file = self.server.china.workspace/match[1]/match[2]
                if file.is_file():
                    body = file.read_bytes()
                    self.send_response(200)
                    self.send_header("Content-Type","application/json; charset=utf-8")
                    self.send_header("Content-Length",str(len(body)))
                    self.send_header("Cache-Control","private, no-store")
                    self.end_headers()
                    self.wfile.write(body)
                    return
            return self.reply(404,{"error":"Unknown local China release file."})
        if path.startswith("/api/private/"):
            return self.private_request(path)
        if jobs.handle(self):
            return
        if path != "/api/copilot/status":
            return super().do_GET()
        if not self.server.ai_enabled:
            return self.reply(200, {"available": False, "disabled": True, "model": None})
        if getattr(self.server, "bench", None):
            return self.reply(200, {"available": True, "provider": self.server.provider, "model": self.server.bench.client.model})
        try:
            tags = {m["name"] for m in ollama("/api/tags")["models"]}
            return self.reply(200, {"available": self.server.model in tags, "model": self.server.model})
        except (OSError, ValueError, KeyError):
            return self.reply(200, {"available": False, "model": self.server.model})

    def do_POST(self):
        if not self.allowed_host() or self.headers.get("Origin") != "http://" + self.headers.get("Host", ""):
            return self.reply(403, {"error": "Only same-origin requests are accepted."})
        if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin"):
            return self.reply(403, {"error": "Only same-origin requests are accepted."})
        path = urlsplit(self.path).path
        if path == "/api/projects" or path.startswith("/api/projects/"):
            return self.project_request(path)
        if path in ("/api/china/sync","/api/china/console"):
            try:
                if self.headers.get("Content-Length","0")!="0" or self.headers.get("Transfer-Encoding"):
                    return self.reply(400,{"error":"This action takes no parameters."})
                if path.endswith("/sync"):
                    return self.reply(202,self.server.china.sync())
                return self.reply(200,{"url":self.server.china.console()})
            except (ValueError,OSError) as error:
                return self.reply(409,{"error":str(error)})
        if path.startswith("/api/private/"):
            return self.private_request(path)
        if jobs.handle(self):
            return
        if urlsplit(self.path).path != "/api/copilot/select":
            return self.reply(404, {"error": "Unknown endpoint."})
        if not self.server.ai_enabled:
            return self.reply(403, {"error": "AI is disabled on this workstation."})
        if getattr(self.server, "bench", None):
            return self.reply(409, {"error": "Use the private research workspace."})
        if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
            return self.reply(415, {"error": "Send a JSON research question."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= 8192:
                return self.reply(413, {"error": "Request size exceeds the limit."})
            self.connection.settimeout(10)
            self.body_read=True
            payload = json.loads(self.rfile.read(size))
            question = payload["question"]
            ids = payload["ids"]
            if not isinstance(question, str) or not 1 <= len(question.strip()) <= 600:
                raise ValueError()
            if not isinstance(ids, list) or not 1 <= len(ids) <= 20 or not all(isinstance(i, str) for i in ids):
                raise ValueError()
        except (KeyError, TypeError, ValueError, OSError):
            return self.reply(400, {"error": "Invalid research question or candidate list."})
        try:
            release, catalog = snapshot()
            if payload.get("release") != release:
                return self.reply(409, {"error": "The release changed. Reload to use the current evidence."})
            metrics = catalog["metrics"]
            if "fields" in payload:
                fields = payload["fields"]
                if (not isinstance(fields,list) or len(fields)!=len(ids) or
                    any(not isinstance(f,dict) or f.get("id")!=i or
                        not all(isinstance(f.get(k),str) and len(f[k])<=250 for k in ("name","description"))
                        for f,i in zip(fields,ids))):
                    return self.reply(400,{"error":"Invalid catalog choices."})
                metrics = {f["id"]:f for f in fields}
            if any(i not in metrics for i in ids):
                return self.reply(400, {"error": "Unknown indicator."})
        except (OSError, KeyError, ValueError):
            return self.reply(503, {"error": "Local release unavailable."})
        if not MODEL_LOCK.acquire(blocking=False):
            return self.reply(429, {"error": "Local model is busy. Try again shortly."})
        try:
            selected = model_selection(self.server.model, question.strip(), ids, metrics)
            return self.reply(200, {"indicators": selected, "model": self.server.model, "release": release})
        except (OSError, KeyError, ValueError, TypeError):
            return self.reply(503, {"error": "The local model could not return a verified selection."})
        finally:
            MODEL_LOCK.release()

    def project_request(self, path):
        bench = getattr(self.server,"project_bench",None) or getattr(self.server,"bench",None)
        if not bench or self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.reply(403, {"error":"Open projects on the local workstation."})
        repo = Projects(bench.store)
        parts = path.strip("/").split("/")[2:]
        try:
            if self.command == "GET":
                if not parts:
                    return self.reply(200,repo.list())
                if len(parts) == 1:
                    return self.reply(200,repo.get(identifier(parts[0])))
            elif self.command == "POST":
                if getattr(self.server,"project_readonly",False):
                    return self.reply(403,{"error":"This workstation is read-only."})
                if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
                    return self.reply(415,{"error":"Send a JSON project action."})
                size = int(self.headers.get("Content-Length","0"))
                if not 1 <= size <= 180000:
                    return self.reply(413,{"error":"Project request exceeds its size limit."})
                self.connection.settimeout(15)
                self.body_read = True
                body = json.loads(self.rfile.read(size))
                if len(parts)==2 and parts[1] in ("create","edit"):
                    result = project_actions.manual(bench,identifier(parts[0]),body,parts[1]=="create")
                    return self.reply(200,result)
                if len(parts)==4 and parts[1]=="changes" and body=={}:
                    return self.reply(200,repo.transition(parts[0],parts[2],parts[3]))
            return self.reply(404,{"error":"Unknown project action."})
        except Conflict as error:
            return self.reply(409,{"error":str(error)})
        except KeyError:
            return self.reply(404,{"error":"Project or change not found."})
        except (TypeError,UnicodeError,ValueError) as error:
            return self.reply(400,{"error":str(error)[:250] or "Invalid project action."})
        except OSError:
            return self.reply(503,{"error":"Could not access the local project."})

    def private_request(self, path):
        bench = getattr(self.server, "bench", None)
        if not bench or (self.command != "GET" and not self.server.ai_enabled):
            return self.reply(403, {"error": "Start the private workstation to open this workspace."})
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.reply(403, {"error": "The private workspace requires its local origin."})
        store = bench.store
        try:
            cancel = re.fullmatch(r"/api/private/turns/([a-f0-9-]{36})/cancel",path)
            if self.command == "POST" and (path in ("/api/private/turns","/api/private/formula") or cancel):
                if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
                    return self.reply(415, {"error": "Send a JSON research request."})
                size = int(self.headers.get("Content-Length", "0"))
                if not 1 <= size <= (260000 if path.endswith("/turns") else 20000):
                    return self.reply(413, {"error": "Research request exceeds the size limit."})
                self.connection.settimeout(15)
                self.body_read=True
                payload = json.loads(self.rfile.read(size))
                if cancel:
                    if payload != {} or not valid_id(cancel[1]):
                        raise ValueError("Invalid cancellation.")
                    return self.reply(200,store.cancel(cancel[1]))
                if path.endswith("/formula"):
                    if not isinstance(payload,dict):
                        raise ValueError("Invalid formula request.")
                    if not MODEL_LOCK.acquire(blocking=False):
                        return self.reply(429,{"error":"Another formula draft is running."})
                    try:
                        return self.reply(200,world_workstation.draft(bench.selected_client(payload),payload))
                    except world_workstation.ProviderError as error:
                        return self.reply(503,{"error":str(error)})
                    finally:
                        MODEL_LOCK.release()
                return self.reply(202, bench.submit(payload))
            if self.command != "GET":
                return self.reply(405, {"error": "Unsupported private action."})
            if path == "/api/private/providers":
                if not self.server.ai_enabled or not bench.providers:
                    return self.reply(403, {"error":"Private provider selection is disabled."})
                return self.reply(200,bench.providers.catalog())
            if path == "/api/private/catalog":
                return self.reply(200, store.catalog())
            if export := re.fullmatch(r"/api/private/export/(private_acs_[bc]\d{5}_\d{3})\.csv",path):
                mid = export[1]
                body = store.metric_csv(mid)
                self.send_response(200)
                self.send_header("Content-Type","text/csv; charset=utf-8")
                self.send_header("Content-Disposition",f'attachment; filename="{mid}.csv"')
                self.send_header("Content-Length",str(len(body)))
                self.send_header("Cache-Control","no-store")
                self.end_headers()
                self.wfile.write(body)
                return
            if path == "/api/private/briefs":
                return self.reply(200, store.briefs())
            if path == "/api/private/formulas":
                return self.reply(200,store.formulas())
            if path == "/api/private/threads":
                return self.reply(200, store.threads())
            if path.startswith("/api/private/briefs/"):
                version = parse_qs(urlsplit(self.path).query).get("version", [None])[0]
                return self.reply(200, store.briefs(int(path.rsplit("/",1)[1]),int(version) if version is not None else None))
            if path == "/api/private/history":
                thread = parse_qs(urlsplit(self.path).query).get("thread", [""])[0]
                if not valid_id(thread):
                    raise ValueError("Invalid conversation ID.")
                return self.reply(200, store.history(thread))
            item = unquote(path.rsplit("/", 1)[-1])
            if path.startswith("/api/private/turns/") and valid_id(item):
                return self.reply(200, store.turn(item))
            if path.startswith("/api/private/geo/") and re.fullmatch(r"US|state:\d{2}|place:\d{7}",item):
                return self.reply(200, store.geography(item))
            if path.startswith("/api/private/metric/") and re.fullmatch(r"private_acs_[bc]\d{5}_\d{3}",item):
                return self.reply(200, store.metric(item))
            return self.reply(404, {"error":"Unknown private record."})
        except model_providers.SelectionError as error:
            return self.reply(400, {"error":str(error)})
        except Conflict as error:
            return self.reply(409, {"error":str(error)})
        except (ValueError,TypeError):
            return self.reply(400, {"error":"Invalid private research request or record."})
        except KeyError:
            return self.reply(404, {"error":"Private record not found."})
        except OSError:
            return self.reply(503, {"error":"Could not access the local research workspace."})

_ANY_CHINA_INSTANCE = object()


def matching_workstation(url, ai_enabled, private_id=None, china_instance=_ANY_CHINA_INSTANCE):
    try:
        with urllib.request.urlopen(url + "api/runtime", timeout=2) as r:
            runtime = json.load(r)
        return (runtime.get("workspaceId") == WORKSPACE_ID and runtime.get("aiEnabled") is ai_enabled
                and runtime.get("privateWorkspace") == private_id
                and (china_instance is _ANY_CHINA_INSTANCE or
                     (runtime.get("workstationApi") == WORKSTATION_API and runtime.get("chinaInstance") == china_instance)))
    except (ValueError, OSError, AttributeError):
        return False


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=int, default=8878)
    p.add_argument("--open", action="store_true", help="Open the local atlas in the default browser.")
    p.add_argument("--model", default="qwen2.5:1.5b", help="Installed local Ollama model tag.")
    modes = p.add_mutually_exclusive_group()
    modes.add_argument("--no-ai", action="store_true", help="Run the manual workstation with all model providers disabled.")
    modes.add_argument("--private-ai", action="store_true", help="Enable configured private model providers.")
    modes.add_argument("--mimo", action="store_true", help="Enable the private Xiaomi MiMo research workstation.")
    modes.add_argument("--private-view", action="store_true", help="Browse saved private observations and briefs without a model or key.")
    p.add_argument("--providers-file", type=Path, help="Private provider settings, default .work/providers.json.")
    p.add_argument("--mimo-key-file", type=Path, help="External file containing a Xiaomi MiMo API key.")
    p.add_argument("--mimo-model", default=DEFAULT_MODEL)
    p.add_argument("--private-dir", type=Path, default=DIST.parent/".work"/"private-research")
    p.add_argument("--jingwei-root", type=Path, help="Installed Jingwei workstation containing data/macro.sqlite3")
    args = p.parse_args()
    china_root=args.jingwei_root or os.environ.get("JINGWEI_ROOT")
    china_settings=DIST.parent/".work"/"jingwei-settings.json"
    if not china_root and china_settings.is_file():
        china_root=json.loads(china_settings.read_text(encoding="utf-8-sig")).get("root")
    private_id = None
    bench = None
    if args.mimo_key_file and not args.mimo:
        p.error("--mimo-key-file requires --mimo.")
    if args.providers_file and not args.private_ai:
        p.error("--providers-file requires --private-ai.")
    directory = args.private_dir.resolve()
    if directory.is_relative_to(DIST.resolve()):
        p.error("Keep private research outside the static site directory.")
    if args.private_view:
        bench = Workbench(directory, DIST/"data", None)
        private_id = hashlib.sha256(str(directory).encode()).hexdigest()[:24]
    if args.private_ai or args.mimo:
        work = DIST.parent/".work"
        try:
            legacy = {}
            if (work/"mimo-settings.json").is_file():
                legacy = model_providers.config_json(work/"mimo-settings.json")
            if key_file := args.mimo_key_file or os.environ.get("CIVIC_ATLAS_MIMO_KEY_FILE"):
                legacy["keyFile"] = str(Path(key_file).resolve())
            legacy["model"] = args.mimo_model
            cfg = args.providers_file or os.environ.get("CIVIC_ATLAS_PROVIDERS_FILE") or work/"providers.json"
            if (args.providers_file or os.environ.get("CIVIC_ATLAS_PROVIDERS_FILE")) and not Path(cfg).is_file():
                p.error("The specified provider settings file is missing.")
            providers = model_providers.load_providers(cfg,DIST,legacy=legacy,only_mimo=args.mimo)
            if not providers.clients:
                p.error("Configure a provider API key or keyFile in .work/providers.json. Use --no-ai for manual analysis.")
            bench = Workbench(directory,DIST/"data",providers)
            private_id = hashlib.sha256((str(directory)+providers.identity).encode()).hexdigest()[:24]
        except (ValueError,OSError,model_providers.ProviderError) as error:
            p.error(str(error))
    handler = functools.partial(AtlasHandler, directory=str(DIST))
    landing = "#research/data" if args.private_view else "#world" if bench else ""
    ai_enabled = not (args.no_ai or args.private_view)
    for port in range(args.port,min(args.port+5,65536)):
        try:
            service=AtlasServer(("127.0.0.1",port),handler)
            break
        except OSError as err:
            port_conflict = err.errno in (errno.EADDRINUSE, 10048) or getattr(err, "winerror", None) == 10013
            if not args.open or not port_conflict:
                raise
            url=f"http://127.0.0.1:{port}/"
            if matching_workstation(url, ai_enabled, private_id, world_workstation.ChinaWorkspace.instance_id(china_root)):
                webbrowser.open(url + landing)
                return
    else:
        service = AtlasServer(("127.0.0.1", 0), handler)
    with service as server:
        server.china = world_workstation.ChinaWorkspace(china_root,DIST.parent/".work"/"world-china",ai_enabled)
        if bench:
            bench.china = server.china
        server.project_bench = bench or Workbench(directory,DIST/"data",None)
        server.project_bench.china = server.china
        server.project_readonly = args.private_view
        server.model = args.model
        server.ai_enabled = ai_enabled
        server.bench = bench
        server.provider = bench.providers.default if bench and bench.providers else "ollama"
        server.private_id = private_id
        url = f"http://127.0.0.1:{server.server_port}/" + landing
        if args.open:
            threading.Timer(0.4,webbrowser.open,args=(url,)).start()
        print(f"Civic Atlas: http://127.0.0.1:{server.server_port}/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
