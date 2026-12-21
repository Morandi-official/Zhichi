#!/usr/bin/env python3
"""Extract the supplied Unity 5.3 aircraft bundle locally, without running game code.

Tested on Linux x86_64 with Python 3.12. In a local virtual environment run
    python -m pip install UnityPy==1.25.4 fmod_toolkit==0.1.3 archspec
    python tools/zh/air/extract.py /path/to/main.unity3d lab/air-raw
Keep both input and unpacked assets out of source control. Copy only the
runtime PNGs and WAVs you use into web/art/air for a private local build.
"""
import argparse
import hashlib
import re
from pathlib import Path

import UnityPy

EXPECTED = "3cf15fa2228b823c0bb5c0eb24fef998ddb89fd44ba3dbbed1ae2153172deee6"


def extract(source, output):
    data = source.read_bytes()
    if hashlib.sha256(data).hexdigest() != EXPECTED:
        raise ValueError("Expected the original wechat_aircraft/main.unity3d bundle")
    images, clips = {}, {}
    for obj in UnityPy.load(data).objects:
        kind = obj.type.name
        if kind not in {"Texture2D", "Sprite", "AudioClip"}:
            continue
        asset = obj.read()
        if kind == "AudioClip":
            clips.update(asset.samples)
        elif kind == "Texture2D":
            if asset.m_Width and not asset.m_Name.startswith("SpriteAtlas"):
                images[asset.m_Name + ".png"] = asset.image
        elif re.fullmatch(r"enemy0(_down[1-4])?", asset.m_Name):
            # Small fighter and explosion frames share an atlas.
            images[asset.m_Name + ".png"] = asset.image

    if (len(images), len(clips)) != (31, 6):
        raise ValueError("Incomplete extraction, check UnityPy and FMOD dependencies")
    if any(not re.fullmatch(r"[A-Za-z0-9_]+\.(png|wav)", n) for n in (*images, *clips)):
        raise ValueError("Unexpected asset name")
    output.mkdir(parents=True, exist_ok=True)
    for name, image in images.items():
        image.save(output / name)
    for name, audio in clips.items():
        (output / name).write_bytes(audio)
    print(f"{len(images)} PNG + {len(clips)} WAV -> {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    extract(args.source, args.output)
