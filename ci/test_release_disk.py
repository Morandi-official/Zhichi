"""Local-only controller tests, no keys, GitHub access, or live SDK calls."""
import base64
import hashlib
import os
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag

sys.path.insert(0, str(Path(__file__).resolve().parent))
import release_disk as disk


class TestDelivery(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.work, self.apk, basis = root / "work", root / "new.apk", root / "base.apk"
        common = os.urandom(512 * 1024)
        for path in (self.apk, basis):
            with ZipFile(path, "w") as z:
                if path == self.apk:
                    z.writestr("inserted.bin", os.urandom(16400))
                z.writestr("common.bin", common)
                z.writestr("changed.bin", os.urandom(8123))
        self.basis = root / ("ZhiChi-Test-1.8.4-ci.97-" + disk.sha(basis)[:8] + ".apk")
        basis.rename(self.basis)
        self.name = "ZhiChi-Test-2.0.0-ci.207-" + disk.sha(self.apk)[:8] + ".apk"
        self.env = patch.dict(os.environ, {"ALIYUN_SWAS_ACCESS_KEY_ID": "fake",
               "ALIYUN_SWAS_ACCESS_KEY_SECRET": "fake", "ZHICHI_BUILD_TOKEN": "fake",
               "ZHICHI_INSTANCE_ID": "f" * 32}, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.sent = patch.object(disk, "send").start()
        self.api = patch.object(disk, "api").start()
        self.gh = patch.object(disk, "gh").start()
        self.url = patch.object(disk, "address", return_value="https://example.invalid/x").start()
        patch.object(disk.time, "sleep").start()
        self.addCleanup(patch.stopall)

    def call(self):
        disk.deliver(self.apk, self.basis, self.work, self.name)

    def test_private_stable_and_test_names(self):
        name = "ZhiChi-1.9.0-160-" + disk.sha(self.apk)[:8] + ".apk"
        self.assertRegex(name, "^" + disk.NAME + "$")
        self.assertRegex(self.name, "^" + disk.NAME + "$")
        for bad in ("../"+name, name.replace("1.9.0", "1.9.1"), name.replace("-160-", "-ci.160-"),
                    name.replace("-160-", "-1-"), name.replace(".apk", ".apk.bak")):
            with self.assertRaises(disk.DeliveryError):
                disk.deliver(self.apk,self.basis,self.work,bad)
        self.sent.assert_not_called()
        self.api.assert_not_called()
        self.sent.side_effect = ["present", "download-verified"]
        disk.deliver(self.apk,self.basis,self.work,name)

    def test_delta_and_encryption(self):
        digest = disk.sha(self.apk)
        data = disk.delta(self.apk, self.basis, digest)
        self.assertLess(len(data), self.apk.stat().st_size // 3)
        old = self.basis.read_bytes()
        rebuilt, pos = bytearray(), 0
        while pos < len(data):
            at, n = struct.unpack_from(">II", data, pos)
            pos += 8
            rebuilt.extend(old[at:at+n] if at else data[pos:pos+n])
            pos += 0 if at else n
        self.assertEqual(rebuilt, self.apk.read_bytes())
        key = rsa.generate_private_key(65537, 3072)
        public = key.public_key().public_bytes(serialization.Encoding.PEM,
                  serialization.PublicFormat.SubjectPublicKeyInfo).decode()
        blob = disk.seal(data, public, digest)
        secret = key.decrypt(blob[:384], padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),
                                                      algorithm=hashes.SHA256(), label=None))
        aes = AESGCM(secret)
        self.assertEqual(aes.decrypt(blob[384:396], blob[396:], digest.encode()), data)
        with self.assertRaises(InvalidTag):
            aes.decrypt(blob[384:396], blob[396:], b"wrong")
        with self.assertRaises(disk.DeliveryError):
            disk.delta(self.apk, self.basis, "0" * 64)

    def test_shell_body_limits(self):
        stage = "/opt/duo-arcade/tmp-media-" + "0" * 14
        prefix = disk.prefix(stage, self.name, disk.BASE_NAME, disk.BASE_HASH)
        for command in (disk.receive(stage, "x" * 2350, 20501888, 128, 192),
                        disk.reconstruct(prefix, disk.sha(self.apk), 205001888, "a" * 64, 206),
                        disk.removal(stage)):
            self.assertLess(len(command.encode()) + 70, 4050)
            compile(command.split("'\n", 1)[1].rsplit("\n", 1)[0], "command", "exec")
        self.assertEqual(disk.decode(base64.b64encode(b"download-verified").decode()), "download-verified")

    def test_resume_after_verification_failure(self):
        self.sent.side_effect = ["present"] + [OSError("bad")] * 3 + ["present", "download-verified"]
        with self.assertRaisesRegex(disk.DeliveryError, "verification pending"):
            self.call()
        self.basis.unlink()
        self.call()
        self.gh.assert_not_called()
        self.api.assert_not_called()
        self.assertEqual([a.args[0] for a in self.sent.call_args_list],
                         ["test-presence", "package-verify", "package-verify", "package-verify",
                          "test-presence", "package-verify"])

    def test_invalid_or_unsafe_inputs(self):
        for name in ["../../x.apk", self.name + "\n", self.name.replace("2.0.0", "2;0.0"),
                     self.name[:-12] + "01234567.apk"]:
            with self.assertRaises(disk.DeliveryError):
                disk.deliver(self.apk, self.basis, self.work, name)
        self.work.mkdir()
        self.work.chmod(0o755)
        with self.assertRaisesRegex(disk.DeliveryError, "private"):
            self.call()
        self.sent.assert_not_called()

    def test_private_draft_guard(self):
        tag = "private-transfer-012345abcdef"
        state = dict(id=10, sha=disk.sha(self.apk), tag=tag,
                     server=hashlib.sha256(b"f" * 32).hexdigest(),
                     stage="/opt/duo-arcade/tmp-media-" + "0" * 14, cipher="0" * 64)
        self.work.mkdir(mode=0o700)
        journal = self.work / "transfer.json"
        disk.save(journal, state)
        wrong = dict(id=10, tag_name=tag, prerelease=True, draft=False, assets=[])
        self.api.return_value = [wrong]
        with self.assertRaisesRegex(disk.DeliveryError, "cleanup"):
            self.call()
        self.assertTrue(journal.exists())
        self.assertEqual(self.api.call_count, 1)
        self.sent.assert_not_called()

    def test_complete_mocked_transfer_and_idempotent_resume(self):
        key = rsa.generate_private_key(65537, 3072)
        public = key.public_key().public_bytes(serialization.Encoding.PEM,
                  serialization.PublicFormat.SubjectPublicKeyInfo).decode()
        draft = dict(id=42, author={"login": "Morandi-official"}, name=disk.DRAFT,
                     prerelease=True, draft=True, assets=[])
        def api(path, *args):
            if path == "releases":
                self.assertEqual(args[1], "POST")
                draft["tag_name"] = args[3].split("=", 1)[1]
                return draft
            if path == "releases?per_page=100":
                return [draft]
            self.assertEqual(path, "releases/42")
            if args:
                self.assertEqual(args, ("-X", "DELETE"))
                draft["gone"] = True
                return None
            return draft
        def upload(*args):
            self.assertEqual(args[:3], ("release", "upload", draft["tag_name"]))
            blob = Path(args[3])
            self.assertEqual(blob.name, "delta.gcm")
            self.assertNotIn(self.apk.read_bytes()[:256], blob.read_bytes())
            draft["assets"].append(dict(id=56, name=blob.name, digest="sha256:" + disk.sha(blob)))
        self.api.side_effect = api
        self.gh.side_effect = upload
        self.sent.side_effect = ["absent", public, "1", "Verified " + self.name, "stage-gone",
                                 "download-verified", "present", "download-verified"]
        self.call()
        self.call()
        self.assertTrue(draft["gone"])
        self.assertEqual(self.gh.call_count, 1)
        self.assertFalse(list(self.work.iterdir()))

    def test_transport_failure(self):
        self.sent.side_effect = ["absent", RuntimeError("sensitive"), "stage-gone"]
        with self.assertRaises(disk.DeliveryError) as error:
            self.call()
        self.assertNotIn("sensitive", str(error.exception))
        self.assertFalse((self.work / "transfer.json").exists())
        self.gh.assert_not_called()
        self.api.assert_not_called()


if __name__ == "__main__":
    unittest.main()
