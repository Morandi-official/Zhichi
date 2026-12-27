"""Offline reproduction check for the embedded reader. Provide the APK as an argument."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent


def packed(name):
    path = ROOT / "web" / ("reader-" + name + ".js")
    source = path.read_text(encoding="utf8")
    if not source.startswith("export default "):
        raise ValueError(f"Expected a JSON module in {path.name}")
    return json.loads(source[len("export default "):])


def require(test, why):
    if not test:
        raise ValueError(why)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk", type=Path)
    args = parser.parse_args()
    stats = json.loads((HERE / "bundle/stats.json").read_text())
    origins = json.loads((HERE / "bundle/index.json").read_text())["origins"]
    rules = packed("catalog")
    licenses = packed("notices")
    require(len(rules) == len(origins) == stats["count"], "Catalog count")
    require(sum(row["enabled"] is True for row in rules) == stats["enabled"], "Enabled count")
    require(len(set(r["bookSourceUrl"] for r in rules)) == len(rules), "Duplicate URLs")
    for row, origin in zip(rules, origins):
        require(urlsplit(row["bookSourceUrl"]).hostname == origin[0], "Origin mismatch")
    for repo in stats["byRepository"]:
        require(repo in licenses["text"], "Missing repository notice")
    rebuilt = HERE / "bundle/bookSources.json.gz"
    if rebuilt.is_file():
        raw = gzip.decompress(rebuilt.read_bytes())
        require(hashlib.sha256(raw).hexdigest() == stats["sha256"], "Rebuild hash")
        require(json.loads(raw) == rules, "Rebuilt data differs from embedded module")
    with ZipFile(args.apk) as apk:
        for name, expected in (("catalog", rules), ("notices", licenses)):
            item = "assets/reader/" + name + ".json"
            require(apk.namelist().count(item) == 1, "Missing or duplicate asset")
            require(apk.getinfo(item).file_size <= 12 * 1024 * 1024, "Asset too large")
            require(json.loads(apk.read(item)) == expected, "APK asset mismatch")
    print(f"PASS {len(rules)} sources, {stats['enabled']} active, {len(stats['byRepository'])} repositories")


if __name__ == "__main__":
    main()
