#!/usr/bin/env python3
"""Pixel-level non-empty checks for the Dual-Rotor Dipole Lab screenshots.

Runs on screenshots/*.png. For each image it measures luminance variance,
sampled unique colours, and the fraction of pixels differing from the top-left
corner. Writes screenshots/pixel-report.json and exits non-zero on a blank image.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "screenshots"
report = {"screenshots": {}}
for p in sorted(SHOTS.glob("*.png")):
    im = Image.open(p).convert("RGB")
    a = np.asarray(im)[::2, ::2].astype(np.int16)
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    bg = a[0, 0]
    nonbg = (np.max(np.abs(a - bg), axis=2) > 12).mean() * 100
    flat = a.reshape(-1, 3)
    if flat.shape[0] > 250_000:
        flat = flat[:: max(1, flat.shape[0] // 250_000)]
    colors = np.unique(flat, axis=0).shape[0]
    dark_saturated = ((a.max(axis=2) - a.min(axis=2)) > 55).mean() * 100
    st = {
        "size": [im.width, im.height],
        "luminanceStd": round(float(lum.std()), 2),
        "nonBackgroundPct": round(float(nonbg), 2),
        "saturatedColourPct": round(float(dark_saturated), 2),
        "uniqueColorsSample": int(colors),
    }
    st["pass"] = bool(st["luminanceStd"] > 10 and colors > 150 and nonbg > 5 and dark_saturated > 0.2)
    report["screenshots"][p.name] = st
report["ok"] = all(s["pass"] for s in report["screenshots"].values())
(SHOTS / "pixel-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"ok": report["ok"], "screenshots": len(report["screenshots"]), **report["screenshots"]}, ensure_ascii=False, indent=2))
raise SystemExit(0 if report["ok"] else 1)
