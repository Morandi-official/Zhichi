#!/usr/bin/env python3
"""离线核对 Legado 主题。仅显式传入 --write 时才更新 web/legado-themes.js。"""

import argparse
import base64
import hashlib
import json
import re
import struct
import sys
import zlib
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
SOURCE = "modules/web/src"
CONFIG = f"{SOURCE}/config/themeConfig.ts"
TEXTURES = f"{SOURCE}/assets/imgs/themes"
TARGET = "web/legado-themes.js"
LAYERS = ("body", "content", "popup")
NAMES = [f"{key}_{i}" for i in (0, 1, 2, 3, 5, 6) for key in LAYERS]
# Keep the original adaptation date. Generation must be reproducible offline.
HEADER = """/*
 * SPDX-License-Identifier: GPL-3.0-only
 * Legado with MD3 by HapeLee and contributors, based on gedoor/legado.
 * https://github.com/HapeLee/legado-with-MD3/tree/{tag}/modules/web/src
 * Adapted 2026-12-27 from config/themeConfig.ts. Each original 50x50 PNG
 * under assets/imgs/themes is embedded unmodified for offline use.
 */"""


def version(snapshot, override):
    if override is None:
        path = snapshot / "UPSTREAM.json"
        if not path.is_file():
            raise ValueError("缺少 third_party/legado/UPSTREAM.json，请用 --version 指定上游标签")
        metadata = json.loads(path.read_text(encoding="utf-8"))
        override = metadata.get("tag") if isinstance(metadata, dict) else None
    if not isinstance(override, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,95}", override):
        raise ValueError("上游版本标签无效，请检查 UPSTREAM.json 的 tag 或 --version")
    return override


def read_snapshot(snapshot):
    files = {CONFIG: (snapshot / CONFIG).read_bytes()}
    images = snapshot / TEXTURES
    actual = {p.name for p in images.iterdir() if p.suffix.lower() == ".png"}
    expected = {f"{name}.png" for name in NAMES}
    if actual != expected:
        raise ValueError("上游纹理目录与预期的 18 张 PNG 不一致，差异为 " + ", ".join(sorted(actual ^ expected)))
    for name in NAMES:
        path = f"{TEXTURES}/{name}.png"
        files[path] = (snapshot / path).read_bytes()

    sums = snapshot / "SHA256SUMS"
    if sums.exists():
        hashes = {}
        for line in sums.read_text(encoding="utf-8").splitlines():
            match = re.fullmatch(r"([0-9A-Fa-f]{64}) [ *](?:\./)?(.+)", line)
            if match and match[2] in files:
                if match[2] in hashes:
                    raise ValueError(f"SHA256SUMS 记录重复，文件为 {match[2]}")
                hashes[match[2]] = match[1].lower()
        for path, data in files.items():
            if hashes.get(path) != hashlib.sha256(data).hexdigest():
                raise ValueError(f"SHA256SUMS 缺少记录或校验失败，文件为 {path}")
    return files


def theme_lines(data):
    # Only emit known literal CSS forms. Never evaluate or splice arbitrary TypeScript.
    lines = iter(line.strip() for line in data.decode("utf-8").splitlines() if line.strip())

    def expect(value):
        if next(lines, None) != value:
            raise ValueError(f"themeConfig.ts 结构不兼容，预期 {value}")

    for name in NAMES:
        expect(f"import {name} from '../assets/imgs/themes/{name}.png'")
    expect("const settings = {")
    expect("themes: [")
    out = ["export const themes=["]
    for i in range(7):
        expect("{")
        out.append("  {")
        for key in LAYERS:
            tail = " repeat'," if i == 4 else f" url(' + {key}_{i} + ') repeat',"
            line = next(lines, "")
            match = re.fullmatch(key + r": '(#[0-9a-fA-F]{6})" + re.escape(tail), line)
            if not match:
                raise ValueError(f"themeConfig.ts 第 {i + 1} 组 {key} 颜色或纹理引用不兼容")
            out.append(f"    {key}: '{match[1]}{tail}")
        expect("},")
        out.append("  },")
    expect("],")
    expect("fonts: [")
    for line in lines:
        if line == "],":
            break
        if not re.fullmatch(r"'[^']+',", line):
            raise ValueError("themeConfig.ts 的 fonts 结构不兼容")
    expect("}")
    expect("export default settings")
    if next(lines, None) is not None:
        raise ValueError("themeConfig.ts 包含未识别的附加内容")
    return out + ["];"]


def check_png(name, data):
    error = ValueError(f"{name}.png 不是兼容的 50×50 PNG 或文件已损坏")
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise error
    pos, has_data = 8, False
    while pos + 12 <= len(data):
        length, kind = struct.unpack_from(">I4s", data, pos)
        end = pos + 8 + length
        if end + 4 > len(data) or zlib.crc32(data[pos + 4:end]) != struct.unpack_from(">I", data, end)[0]:
            raise error
        if pos == 8 and (kind != b"IHDR" or length != 13 or struct.unpack_from(">II", data, pos + 8) != (50, 50)):
            raise error
        if kind == b"IDAT" and length:
            has_data = True
        pos = end + 4
        if kind == b"IEND" and length == 0 and has_data and pos == len(data):
            return
    raise error


def render(files, tag):
    themes = theme_lines(files[CONFIG])
    lines = [HEADER.format(tag=tag)]
    for name in NAMES:
        data = files[f"{TEXTURES}/{name}.png"]
        check_png(name, data)
        encoded = base64.b64encode(data).decode("ascii")
        lines.append(f"const {name}='data:image/png;base64,{encoded}';")
    return ("\n".join(lines + [""] + themes) + "\n").encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--root", type=Path, default=ROOT, help="项目根目录")
    parser.add_argument("--version", help="上游标签，省略时读取 third_party/legado/UPSTREAM.json")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="逐字节检查现有文件（默认）")
    mode.add_argument("--write", action="store_true", help=f"重新生成 {TARGET}")
    args = parser.parse_args()
    root = args.root.resolve()
    snapshot, target = root / "third_party/legado", root / TARGET
    try:
        tag = version(snapshot, args.version)
        expected = render(read_snapshot(snapshot), tag)
        if args.write:
            if target.parent.is_symlink() or target.is_symlink() or (
                    target.exists() and (not target.is_file() or target.stat().st_nlink > 1)):
                raise ValueError(f"拒绝通过链接或特殊文件写入 {TARGET}")
            target.write_bytes(expected)
        if target.read_bytes() != expected:
            raise ValueError(f"{TARGET} 与上游快照不一致，请先检查差异，再显式使用 --write")
    except (ValueError, OSError) as exc:
        print(f"主题校验失败，{exc}", file=sys.stderr)
        return 1
    print(f"Legado {tag} 的 7 种主题、18 张纹理与 {TARGET} 逐字节一致，共 {len(expected)} 字节")
    return 0


if __name__ == "__main__":
    sys.exit(main())
