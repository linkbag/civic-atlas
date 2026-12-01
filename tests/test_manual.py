"""Verify manual mode over the same HTTP entry points used by the workstation."""
import functools
import json
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import serve


class ManualServerTests(unittest.TestCase):
    def setUp(self):
        handler = functools.partial(serve.AtlasHandler, directory=str(serve.DIST))
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.server.ai_enabled = False
        self.server.model = "unused"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def get(self, path):
        with urllib.request.urlopen(self.origin + path, timeout=3) as response:
            return json.load(response)

    def test_no_provider_calls_and_release_available(self):
        with patch.object(serve, "ollama", side_effect=AssertionError("Model call in manual mode")) as provider:
            self.assertFalse(self.get("/api/runtime")["aiEnabled"])
            self.assertTrue(self.get("/api/runtime")["manualAcquisition"])
            self.assertTrue(self.get("/api/copilot/status")["disabled"])
            req = urllib.request.Request(self.origin + "/api/copilot/select", data=b"{}", headers={"Origin":self.origin})
            with self.assertRaises(urllib.error.HTTPError) as err:
                urllib.request.urlopen(req, timeout=3)
            self.assertEqual(err.exception.code, 403)
            self.assertGreater(self.get("/data/current.json")["observations"], 0)
            self.assertIn("running", self.get("/api/acquisition"))
            provider.assert_not_called()

    def test_open_manual_while_model_capable_server_owns_port(self):
        self.server.ai_enabled = True
        self.assertTrue(serve.matching_workstation(self.origin + "/", True))
        self.assertFalse(serve.matching_workstation(self.origin + "/", False))
        with tempfile.TemporaryDirectory() as tmp:
            result = Path(tmp)/"opened-url.txt"
            script = (
                "import sys, pathlib, serve; "
                "out=pathlib.Path(sys.argv.pop(1)); "
                "serve.webbrowser.open=lambda url:out.write_text(url); serve.main()"
            )
            args = [sys.executable, "-c", script, str(result), "--no-ai", "--open", "--port", str(self.server.server_port)]
            with subprocess.Popen(args, cwd=serve.DIST.parent, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as child:
                try:
                    deadline = time.monotonic() + 15
                    while not result.exists() and child.poll() is None and time.monotonic() < deadline:
                        time.sleep(.05)
                    url = result.read_text()
                    self.assertNotEqual(url, self.origin + "/")
                    self.assertTrue(serve.matching_workstation(url, False))
                    self.assertTrue(serve.matching_workstation(self.origin + "/", True))
                finally:
                    child.terminate()
