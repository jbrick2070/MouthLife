#!/usr/bin/env python3
"""Puts the cities' models into the app, without what only the VR edition reads.

    city_kits.py <src/quest/assets/ride> <the app's ride folder>

The app target's "City models" build phase runs this. A city's picture is copied as it is. Its kit (MLK1, laid out as
scripts/quest/convertRide.mjs describes) leaves out the middle copies, "<name>_mid_far"; every model kept is the same
bytes. A new city needs its files in the phase's input and output lists too; ModelFileTests checks both.
"""
import json
import shutil
import struct
import sys
from pathlib import Path

CITIES = [
    "toronto", "new_orleans", "tokyo", "accra", "orbit_aurora",
    "geyser_reef", "lantern_canals", "prism_vault",
]


def padded(data):
    return data + bytes(-len(data) % 4)


def without_middle_copies(kit):
    if kit[:4] != b"MLK1":
        raise ValueError("not an MLK1 file")
    table = struct.unpack_from("<I", kit, 4)[0]
    base = len(padded(kit[: 8 + table]))
    entries, bodies, offset = [], [], 0
    for entry in json.loads(kit[8 : 8 + table]):
        if entry["name"].endswith("_mid_far"):
            continue
        body = kit[base + entry["offset"] : base + entry["offset"] + entry["bytes"]]
        entries.append({**entry, "offset": offset})
        bodies.append(padded(body))
        offset += len(bodies[-1])
    text = json.dumps(entries, separators=(",", ":")).encode()
    return padded(b"MLK1" + struct.pack("<I", len(text)) + text) + b"".join(bodies)


def main(source, target):
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)
    for city in CITIES:
        (target / f"{city}.mlk").write_bytes(without_middle_copies((source / f"{city}.mlk").read_bytes()))
        shutil.copyfile(source / f"{city}.webp", target / f"{city}.webp")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
