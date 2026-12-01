"""Serve Civic Atlas and its optional Ollama evidence selector on loopback."""
import argparse
import errno
import functools
import hashlib
import json
import re
import socket
import threading
import urllib.error
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from pipeline import jobs

DIST = Path(__file__).resolve().parent / "dist"
WORKSPACE_ID = hashlib.sha256(str(DIST.parent).encode("utf-8")).hexdigest()[:24]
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
            return self.reply(200, {"workstation": True, "aiEnabled": self.server.ai_enabled,
                                    "manualAcquisition": True, "workspaceId": WORKSPACE_ID})
        if jobs.handle(self):
            return
        if path != "/api/copilot/status":
            return super().do_GET()
        if not self.server.ai_enabled:
            return self.reply(200, {"available": False, "disabled": True, "model": None})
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
        if jobs.handle(self):
            return
        if urlsplit(self.path).path != "/api/copilot/select":
            return self.reply(404, {"error": "Unknown endpoint."})
        if not self.server.ai_enabled:
            return self.reply(403, {"error": "AI is disabled on this workstation."})
        if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
            return self.reply(415, {"error": "Send a JSON research question."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= 8192:
                return self.reply(413, {"error": "Request size exceeds the limit."})
            self.connection.settimeout(10)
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


def matching_workstation(url, ai_enabled):
    try:
        with urllib.request.urlopen(url + "api/runtime", timeout=2) as r:
            runtime = json.load(r)
        return runtime.get("workspaceId") == WORKSPACE_ID and runtime.get("aiEnabled") is ai_enabled
    except (ValueError, OSError, AttributeError):
        return False


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=int, default=8878)
    p.add_argument("--open", action="store_true", help="Open the local atlas in the default browser.")
    p.add_argument("--model", default="qwen2.5:1.5b", help="Installed local Ollama model tag.")
    p.add_argument("--no-ai", action="store_true", help="Run the manual workstation with all model providers disabled.")
    args = p.parse_args()
    handler = functools.partial(AtlasHandler, directory=str(DIST))
    url=f"http://127.0.0.1:{args.port}/"
    try:
        service=AtlasServer(("127.0.0.1",args.port),handler)
    except OSError as err:
        port_conflict = err.errno in (errno.EADDRINUSE, 10048) or getattr(err, "winerror", None) == 10013
        if not args.open or not port_conflict:
            raise
        if matching_workstation(url, not args.no_ai):
            webbrowser.open(url)
            return
        service = AtlasServer(("127.0.0.1", 0), handler)
    with service as server:
        server.model = args.model
        server.ai_enabled = not args.no_ai
        url = f"http://127.0.0.1:{server.server_port}/"
        if args.open:
            threading.Timer(0.4,webbrowser.open,args=(url,)).start()
        print(f"Civic Atlas: http://127.0.0.1:{server.server_port}/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
