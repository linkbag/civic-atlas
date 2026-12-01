"""One fixed, same-machine acquisition action. Server validates host and Origin."""
import errno
import json
import os
import subprocess
import sys
import threading
from urllib.parse import urlsplit

from . import release

guard = threading.Lock()
process = None


def running():
    if process is not None and process.poll() is None:
        return True
    try:
        # The persistent file also exists when idle. Test its OS lock, shared by
        # CLI, scheduled and browser-initiated releases, then close immediately.
        with release.lock():
            return False
    except OSError as exc:
        if exc.filename is None and exc.errno in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
            return True
        raise


def last_result():
    try:
        stream = (release.WORK / "refresh.jsonl").open("rb")
    except FileNotFoundError:
        return None
    with stream:
        position = stream.seek(0, os.SEEK_END)
        partial = b""
        while position:
            size = min(position, 32768)
            position -= size
            stream.seek(position)
            lines = (stream.read(size) + partial).split(b"\n")
            partial = lines.pop(0) if position else b""
            for line in reversed(lines):
                try:
                    result = json.loads(line)
                except ValueError:
                    continue
                if isinstance(result, dict) and result.get("status") in ("ok", "failed"):
                    return result
    return None


def status():
    return {"running": running(), "last": last_result(), "scope": "Local workspace"}


def coordinate(command):
    global process
    with guard:
        current = status()
        if command == "GET":
            return 200, current
        if current["running"]:
            return 409, current
        with (release.WORK / "acquisition.log").open("ab") as log:
            process = subprocess.Popen(
                [sys.executable, str(release.ROOT / "pipeline" / "release.py")],
                cwd=release.ROOT, stdout=log, stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        return 202, status()


def handle(handler):
    if urlsplit(handler.path).path != "/api/acquisition":
        return False
    if handler.command not in ("GET", "POST"):
        handler.reply(405, {"error": "Unsupported action."})
    elif handler.command == "POST" and (
        handler.headers.get("Content-Length", "0") != "0" or handler.headers.get("Transfer-Encoding")
    ):
        handler.reply(400, {"error": "This action takes no parameters."})
    else:
        try:
            response = coordinate(handler.command)
        except OSError:
            response = 503, {"error": "Could not access the local acquisition workspace or start its refresh."}
        handler.reply(*response)
    return True
