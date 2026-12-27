"""Checks use the pinned source only. No GitHub or book requests."""
from pathlib import Path
import sys
import copy
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import upstream as u


class Checks(unittest.TestCase):
    def setUp(self):
        self.pin = u.verify(u.DEFAULT)
        self.name = "modules/web/src/utils/pageTurn.ts"

    def test_changed_as_well_as_missing_files(self):
        candidate = copy.deepcopy(self.pin)
        candidate["commit"] = "f" * 40
        candidate["watched"].pop(self.name)
        candidate["watched"][u.ANDROID + "data/AppDatabase.kt"] = "f" * 40
        text = u.report(self.pin, candidate)
        self.assertIn("暂停生成", text)
        self.assertIn("数据库和阅读进度", text)
        self.assertIn(self.name, text)
        with tempfile.TemporaryDirectory() as d, patch.object(u, "api") as api:
            path = Path(d) / "candidate"
            with self.assertRaises(ValueError):
                u.stage(candidate, path)
            api.assert_not_called()
            self.assertFalse(path.exists())

    def test_tag_does_not_move(self):
        tag = self.pin["tag"]
        release = dict(tag_name=tag, draft=False, prerelease=False)
        commit = dict(sha="0"*40, commit=dict(tree=dict(sha=self.pin["tree"])))
        with patch.object(u, "api", side_effect=[release, commit]):
            with self.assertRaisesRegex(ValueError, "tag moved"):
                u.resolve("latest", self.pin)

    def test_no_unsafe_paths_or_links(self):
        for name in ("../tools/run.py", "modules/web/../../secret", "modules/web/.git/config",
                     "modules/web/bad\nrecord", "/tmp/app", "modules/web/../README.md"):
            self.assertFalse(u.validate_path(name))
        for mode in ("120000", "160000"):
            with self.assertRaises(ValueError):
                u.tree_data(dict(truncated=False, tree=[dict(path=self.name, sha="a"*40, type="blob", mode=mode)]))

    def test_unverified_download_cannot_overwrite(self):
        with tempfile.TemporaryDirectory() as d, patch.object(u, "api") as api:
            path = Path(d) / "candidate"
            path.mkdir()
            with self.assertRaises(ValueError):
                u.stage(self.pin, path)
            api.assert_not_called()
            path.rmdir()
            api.return_value = dict(content="YWJj", size=3, encoding="base64")
            with self.assertRaisesRegex(ValueError, "Download mismatch"):
                u.stage(self.pin, path)
            self.assertEqual([], list(Path(d).iterdir()))

    def test_incomplete_tree(self):
        with self.assertRaisesRegex(ValueError, "Incomplete Git tree"):
            u.tree_data(dict(truncated=True, tree=[]))


if __name__ == "__main__":
    unittest.main()
