#!/usr/bin/env python3
"""Read-only release check and opt-in staging of Legado source files for review."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import urllib.request

REPO = "HapeLee/legado-with-MD3"
BASE = "https://api.github.com/repos/" + REPO
HOME = Path(__file__).resolve().parents[2]
DEFAULT = HOME / "third_party/legado"
ANDROID = "app/src/main/java/io/legado/app/"
AREAS = {
    "Android 规则引擎": ("model/analyzeRule/", "model/webBook/"),
    "书源管理及导入": ("ui/book/source/", "data/entities/BookSource.kt"),
    "数据库和阅读进度": ("data/AppDatabase.kt", "data/entities/Book.kt", "data/entities/BookProgress.kt"),
    "Android 阅读手势和排版": ("feature/reader/", "ui/book/read/"),
    "朗读": ("service/TTSReadAloudService.kt", "service/BaseReadAloudService.kt"),
    "应用初始化": ("App.kt", "ui/main/MainActivity.kt"),
}
VERSION = re.compile(r"v?[0-9]{1,4}(?:\.[0-9]{1,6}){1,4}(?:-[a-zA-Z0-9.]{1,20})?")
HASH = re.compile("[0-9a-f]{40}")
SAFE_PATH = re.compile(r"[a-zA-Z0-9._@/-]{1,250}")


def require(ok, cause):
    if not ok:
        raise ValueError(cause)


def tracked(path):
    if path in ("LICENSE", "README.md"):
        return "许可及说明"
    if path in ("app/build.gradle.kts", "gradle/libs.versions.toml", "app/src/main/AndroidManifest.xml"):
        return "安卓构建及清单"
    if path.startswith("modules/web/"):
        return "Web 模块"
    if path.startswith(ANDROID):
        for key, prefixes in AREAS.items():
            if path[len(ANDROID):].startswith(prefixes):
                return key
    return ""


def validate_path(path):
    return (SAFE_PATH.fullmatch(path) is not None and not path.startswith("/")
            and not set(path.split("/")) & {"", ".", "..", ".git"})


def tree_data(tree):
    require(tree.get("truncated") is False, "Incomplete Git tree")
    out = {}
    for item in tree["tree"]:
        path = item["path"]
        if item["type"] == "tree" or not tracked(path):
            continue
        require(validate_path(path) and item["mode"] in ("100644", "100755")
                and item["type"] == "blob" and HASH.fullmatch(item["sha"]),
                "Unexpected source filename, type or file mode. Review the tree manually.")
        require(path not in out, "Duplicate tree entry")
        out[path] = item["sha"]
    require("LICENSE" in out and any(p.startswith("modules/web/") for p in out), "Missing license or Web module")
    return dict(sorted(out.items()))


def blob_id(data):
    return hashlib.sha1(b"blob %d\0" % len(data) + data, usedforsecurity=False).hexdigest()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def make_pin(tag, commit, tree, paths):
    require(VERSION.fullmatch(tag) and HASH.fullmatch(commit) and HASH.fullmatch(tree["sha"]), "Bad version")
    objects = tree_data(tree)
    # Keep missing paths in the review. Blocking the staging step comes later.
    return dict(repository=REPO, tag=tag, commit=commit, tree=tree["sha"],
                originals=sorted(paths), watched=objects)


def pin_text(pin):
    return json.dumps(pin, ensure_ascii=False, indent=2) + "\n"


def verify(folder):
    pin = json.loads((folder / "UPSTREAM.json").read_text())
    require(pin["repository"] == REPO and VERSION.fullmatch(pin["tag"])
            and HASH.fullmatch(pin["commit"]) and HASH.fullmatch(pin["tree"]), "Invalid pin")
    names = pin["originals"]
    require(sorted(set(names)) == names and "LICENSE" in names and names, "Invalid file list")
    expected = []
    for name in names:
        require(validate_path(name) and tracked(name), "Invalid local file path")
        path = folder / name
        require(path.resolve().is_relative_to(folder.resolve()) and not path.is_symlink(), "Unsafe original")
        raw = path.read_bytes()
        require(blob_id(raw) == pin["watched"][name], "Original differs from pinned Git blob: " + name)
        expected.append(digest(raw) + "  ./" + name)
    manifest = (folder / "SHA256SUMS").read_text().splitlines()
    require(sorted(manifest) == sorted(expected), "SHA256SUMS mismatch")
    return pin


class RejectRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def api(path):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "Zhichi-Legado-check"}
    token = os.environ.get("LEGADO_READ_TOKEN")
    if token:
        headers["Authorization"] = "Bearer " + token
    request = urllib.request.Request(BASE + "/" + path, headers=headers)
    with urllib.request.build_opener(RejectRedirects()).open(request, timeout=35) as f:
        raw = f.read(10_000_001)
    require(len(raw) <= 10_000_000, "Overlarge GitHub response")
    return json.loads(raw)


def resolve(tag, old):
    route = "releases/latest" if tag == "latest" else "releases/tags/" + tag
    record = api(route)
    tag = record["tag_name"]
    require(VERSION.fullmatch(tag) and not record["draft"] and
            (not record["prerelease"] or route != "releases/latest") and
            (route == "releases/latest" or route.endswith("/" + tag)), "Unexpected release")
    commit = api("commits/" + tag)
    sha = commit["sha"]
    tree = commit["commit"]["tree"]["sha"]
    require(HASH.fullmatch(sha) and HASH.fullmatch(tree), "Invalid commit")
    require(tag != old["tag"] or (old["commit"] == sha and old["tree"] == tree), "Existing tag moved")
    data = api("git/trees/" + tree + "?recursive=1")
    require(data["sha"] == tree, "Tree mismatch")
    return make_pin(tag, sha, data, old["originals"])


def report(before, after):
    current = before["watched"]
    incoming = after["watched"]
    changed = [p for p in sorted(current.keys() | incoming.keys()) if current.get(p) != incoming.get(p)]
    used = [p for p in changed if p in before["originals"]]
    lines = ["## Legado MD3 版本核对", "",
             f"当前版本 {before['tag']}，候选版本 {after['tag']}。",
             f"[上游提交差异](https://github.com/{REPO}/compare/{before['commit']}...{after['commit']})", "",
             f"当前引用 {len(before['originals'])} 个原始文件，其中 {len(used)} 个变化。监控范围共 {len(changed)} 个文件变化。",
             "本流程只读取版本信息，不修改应用、不运行上游代码、不签名或发布。", ""]
    if before["commit"] == after["commit"]:
        lines.append("当前使用的提交与所选版本一致。")
    missing = [p for p in used if p not in incoming]
    if missing:
        lines += ["**候选版本缺少以下文件，暂停生成候选快照。需要先确认路径与替代实现。**",
                  *[f"- `{p}`" for p in missing], ""]
    if used:
        lines.append("### 需逐项复核的文件")
        lines.extend(f"- `{p}`" for p in used)
    if changed:
        lines += ["", "### 涉及的模块"]
        for key in sorted(set(map(tracked, changed))):
            files = [p for p in changed if tracked(p) == key]
            lines.append(f"- {key} · {len(files)} 个文件")
            for p in files[:8]:
                status = "新增" if p not in current else ("移除" if p not in incoming else "修改")
                lines.append(f"  - {status} `{p}`")
    return "\n".join(lines) + "\n"


def stage(pin, output):
    require(all(validate_path(p) and p in pin["watched"] and HASH.fullmatch(pin["watched"][p])
                for p in pin["originals"]), "Incomplete candidate. Review paths and mapping before staging.")
    require(not output.exists() and not output.is_symlink(), "Choose a new, empty destination")
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        folder = Path(tmp) / "candidate"
        folder.mkdir()
        hashes = []
        for path in pin["originals"]:
            sha = pin["watched"][path]
            record = api("git/blobs/" + sha)
            require(record["encoding"] == "base64" and record["size"] <= 2_000_000, "Invalid blob")
            raw = base64.b64decode("".join(record["content"].split()), validate=True)
            require(len(raw) == record["size"] and blob_id(raw) == sha, "Download mismatch")
            dst = folder / path
            dst.parent.mkdir(exist_ok=True, parents=True)
            dst.write_bytes(raw)
            hashes.append(digest(raw) + "  ./" + path)
        (folder / "SHA256SUMS").write_text("\n".join(hashes) + "\n")
        (folder / "UPSTREAM.json").write_text(pin_text(pin))
        verify(folder)
        require(not output.exists() and not output.is_symlink(), "Destination already exists")
        folder.rename(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", type=Path, default=DEFAULT)
    parser.add_argument("--check", metavar="TAG", help="latest or a numeric release tag")
    parser.add_argument("--stage", type=Path, help="write originals to a new directory for manual review")
    parser.add_argument("--summary", type=Path, help="append the report to a Markdown file")
    args = parser.parse_args()
    old = verify(args.snapshot)
    print("PASS", REPO, old["tag"], len(old["originals"]), "originals,", len(old["watched"]), "tracked")
    if not args.check:
        require(not args.stage and not args.summary, "Use --check for remote releases")
        return
    require(args.check == "latest" or VERSION.fullmatch(args.check), "Expected latest or numeric release")
    new = resolve(args.check, old)
    text = report(old, new)
    print(text)
    if args.summary:
        with args.summary.open("a", encoding="utf-8") as f:
            f.write(text)
    if args.stage:
        stage(new, args.stage)


if __name__ == "__main__":
    main()
