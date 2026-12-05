"""Corridor memberships for the viewer: python3 scripts/build_corridors.py [city ...]

Reads config/corridors/<city>.yaml (lon/lat spines) and web/data/<city>/cells.json, writes
web/data/<city>/corridors.json with, per corridor, the 1 km cells inside the band (weight falls from 1 on the
spine to 0 at the band edge) and a ring of surrounding cells (band edge to RING_KM beyond, weight falling with
distance) that the viewer uses for the "surroundings composite" factor. Scores themselves are NOT stored: the
viewer recomputes them live from the pillar arrays so every weight slider works."""
import json, sys
from pathlib import Path
import numpy as np, yaml

ROOT = Path(__file__).resolve().parents[1]
KL, KE = 110.574, 111.320
RING_KM = 3.5


def seg_dist(px, py, pts):
    d = np.full(px.shape, np.inf)
    for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
        vx, vy = bx - ax, by - ay
        L = vx * vx + vy * vy or 1e-9
        t = np.clip(((px - ax) * vx + (py - ay) * vy) / L, 0, 1)
        d = np.minimum(d, np.hypot(px - (ax + t * vx), py - (ay + t * vy)))
    return d


def build(city):
    cfg = yaml.safe_load((ROOT / f"config/corridors/{city}.yaml").read_text())
    base = ROOT / f"web/data/{city}"
    meta = json.loads((base / "meta.json").read_text())
    cells = json.loads((base / "cells.json").read_text())
    lon0, lat0 = meta["lonlat0"]
    cx, cy = np.array(cells["x"], float), np.array(cells["y"], float)
    valid = np.array(cells["valid"], bool)
    out = []
    for k in cfg["corridors"]:
        pts = [((lo - lon0) * KE * np.cos(np.radians(lat0)), (la - lat0) * KL) for lo, la in k["spine"]]
        hw = float(k["half_width_km"])
        d = seg_dist(cx, cy, pts)
        inside = np.where(valid & (d <= hw))[0]
        ring = np.where(valid & (d > hw) & (d <= hw + RING_KM))[0]
        out.append({
            "id": k["id"], "name": k["name"], "type": k["type"], "public": k.get("public", ""), "note": k.get("note", ""),
            "spine": [[round(x, 3), round(y, 3)] for x, y in pts], "hw": hw,
            "cells": [[int(i), round(float(1 - (d[i] / hw) ** 2 * 0.7), 3)] for i in inside],
            "ring": [[int(i), round(float(1 - (d[i] - hw) / (RING_KM + 0.5)), 3)] for i in ring],
        })
        print(f"{city:10s} {k['id']:24s} cells {len(inside):3d}  ring {len(ring):3d}")
        assert len(inside) >= 3, f"{k['id']} has fewer than 3 valid cells: check the spine"
    (base / "corridors.json").write_text(json.dumps({"city": city, "sources": cfg.get("sources", {}), "ring_km": RING_KM, "corridors": out}, separators=(",", ":")))


if __name__ == "__main__":
    for c in sys.argv[1:] or sorted(p.stem for p in (ROOT / "config/corridors").glob("*.yaml")):
        build(c)
