import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from ops import export_world


class WorldExportTests(unittest.TestCase):
    def test_public_gate_rejects_extra_files_and_damaged_regional_shard(self):
        with tempfile.TemporaryDirectory() as directory:
            dist = Path(directory)
            source = export_world.ROOT/"dist"/export_world.CHINA
            china = dist/export_world.CHINA
            (china/"geo").mkdir(parents=True)
            index = json.loads((source/"index.json").read_bytes())
            for relative in ["index.json", *(region["shard"] for region in index["regions"])]:
                path = china/relative
                try:
                    os.link(source/relative,path)
                except OSError:
                    path.write_bytes((source/relative).read_bytes())
            stray = china/"private.sqlite3"
            stray.touch()
            with self.assertRaisesRegex(ValueError,"Unexpected or missing"):
                export_world.inspect_china(dist)
            stray.unlink()
            damaged = china/index["regions"][0]["shard"]
            damaged.unlink()
            damaged.write_text("broken")
            with self.assertRaisesRegex(ValueError,"integrity failure"):
                export_world.inspect_china(dist)

    def test_failed_combined_export_preserves_existing_downloads_and_checksums(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            old_us = output/"us.zip"
            sums = output/"SHA256SUMS.txt"
            old_us.write_bytes(b"old US")
            sums.write_bytes(b"old checksums")
            def stage_us(_data,stage):
                path = stage/"us.zip"
                path.write_bytes(b"new US")
                (stage/"SHA256SUMS.txt").write_bytes(b"new checksums")
                return path,"new hash",{}
            with patch.object(export_world.export_snapshot,"export",side_effect=stage_us), \
                    patch.object(export_world,"china_table",side_effect=ValueError("incomplete China source")):
                with self.assertRaisesRegex(ValueError,"incomplete China"):
                    export_world.export(Path(directory),{},"demo",[],output)
            self.assertEqual(sums.read_bytes(),b"old checksums")
            self.assertEqual(old_us.read_bytes(),b"old US")
