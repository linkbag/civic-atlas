"""Exercise the local acquisition endpoint against the real cross-process release lock."""
import errno
import json
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from pipeline import jobs, release


LOCK_HOLDER = """
import sys
from pathlib import Path
from pipeline import release
release.WORK = Path(sys.argv[1])
with release.lock():
    print('locked', flush=True)
    sys.stdin.readline()
"""


class AcquisitionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        for setting in (patch.object(release, "WORK", self.work), patch.object(jobs, "process", None)):
            setting.start()
            self.addCleanup(setting.stop)

    def request(self, method, headers=None):
        handler = Mock(path="/api/acquisition", command=method, headers=headers or {})
        self.assertTrue(jobs.handle(handler))
        handler.reply.assert_called_once()
        return handler.reply.call_args.args

    def test_real_external_lock_blocks_refresh_and_preserves_last_result(self):
        result = {"status": "ok", "release": "last-good"}
        logfile = self.work / "refresh.jsonl"
        original = json.dumps(result).encode() + b'\n{"status":"fai'
        logfile.write_bytes(original)
        with subprocess.Popen(
            [sys.executable, "-u", "-c", LOCK_HOLDER, str(self.work)], cwd=release.ROOT,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        ) as child:
            ready = threading.Event()
            def read_ready():
                if child.stdout.readline().strip() == "locked":
                    ready.set()
            reader = threading.Thread(target=read_ready, daemon=True)
            reader.start()
            try:
                self.assertTrue(ready.wait(10), "Separate process did not obtain release.lock()")
                with patch.object(jobs.subprocess, "Popen") as spawn:
                    expected = {"running": True, "last": result, "scope": "Local workspace"}
                    self.assertEqual(self.request("GET"), (200, expected))
                    self.assertEqual(self.request("POST"), (409, expected))
                    spawn.assert_not_called()
                self.assertFalse((self.work / "acquisition.log").exists())
                self.assertEqual(logfile.read_bytes(), original)
            finally:
                child.stdin.write("\n")
                child.stdin.flush()
                reader.join(timeout=5)
                child.wait(timeout=10)
        self.assertEqual(child.returncode, 0)
        self.assertTrue((self.work / "refresh.lock").exists())
        self.assertEqual(self.request("GET"), (200, {**expected, "running": False}))

    def test_local_refresh_tracks_child_and_reads_its_terminal_record(self):
        self.assertEqual(self.request("GET")[1]["last"], None)
        with patch.object(jobs.subprocess, "Popen") as spawn:
            spawn.return_value.poll.return_value = None
            code, response = self.request("POST")
            self.assertEqual(code, 202)
            self.assertTrue(response["running"])
            self.assertEqual(self.request("POST"), (409, response))
            spawn.assert_called_once()
            self.assertEqual(spawn.call_args.args[0], [sys.executable, str(release.ROOT / "pipeline" / "release.py")])
            spawn.return_value.poll.return_value = 1
            result = {"status": "failed", "reason": "sample error"}
            (self.work / "refresh.jsonl").write_text(json.dumps(result) + "\n", encoding="utf-8")
            self.assertEqual(self.request("GET")[1], {"running": False, "last": result, "scope": "Local workspace"})

    def test_last_result_survives_long_torn_record_and_non_job_json(self):
        result = {"status": "ok", "release": "latest", "detail": "x" * 36000}
        logfile = self.work / "refresh.jsonl"
        logfile.write_bytes(json.dumps(result).encode() + b'\n[]\n{"status":"started"}\n' + b'z' * 70000)
        self.assertEqual(jobs.last_result(), result)

    def test_lock_path_failure_does_not_spawn_or_report_idle(self):
        denied = PermissionError(errno.EACCES, "Denied", str(self.work / "refresh.lock"))
        with patch.object(release, "lock", side_effect=denied), patch.object(jobs.subprocess, "Popen") as spawn:
            self.assertEqual(self.request("GET")[0], 503)
            self.assertEqual(self.request("POST")[0], 503)
            spawn.assert_not_called()

    def test_post_with_body_preserves_fixed_acquisition_action(self):
        with patch.object(jobs.subprocess, "Popen") as spawn:
            self.assertEqual(self.request("POST", {"Content-Length": "1"})[0], 400)
            self.assertEqual(self.request("POST", {"Transfer-Encoding": "chunked"})[0], 400)
            spawn.assert_not_called()


if __name__ == "__main__":
    unittest.main()
