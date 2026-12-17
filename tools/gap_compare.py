#!/usr/bin/env python3
"""Compose the four Δx test frames into a labelled one-row comparison sheet.

Reads screenshots/qa-report.json (gapCompare + desktop rects) and the four
screenshots/gap-compare-{10,28,60,160}.png frames produced by tools/qa.mjs.
The live G结构 / P隐 / 预估怠速 readout on each field card is outlined; values
in the footer come from the QA measurements, not from hand-written numbers.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "screenshots"
REPORT = json.loads((SHOTS / "qa-report.json").read_text(encoding="utf-8"))
GAPS = [10, 28, 60, 160]
BG = (234, 241, 251)
INK = (14, 29, 53)
SUB = (63, 85, 118)
CARD = (12, 24, 45)
GOLD = (255, 201, 125)
ACCENTS = [(89, 174, 255), (76, 227, 255), (255, 195, 101), (255, 142, 93)]


def font(size: int, bold: bool = False):
    paths = [
        r"C:\Windows\Fonts\msyhbd.ttc" if bold else r"C:\Windows\Fonts\msyh.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc" if bold else "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for p in paths:
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default()


margin, gap, plaque_h, plaque_gap = 36, 18, 46, 8
entries = {int(k): v for k, v in REPORT["gapCompare"].items()}
missing = [g for g in GAPS if g not in entries]
if missing:
    raise SystemExit(f"Missing gapCompare entries in qa-report.json: {missing}")

card_w = max(int(round(float(entries[g]["dock"]["width"]))) for g in GAPS)
card_h = max(math.ceil(float(entries[g]["dock"]["height"])) for g in GAPS)
title_h = 146
top = title_h
width = margin * 2 + card_w * len(GAPS) + gap * (len(GAPS) - 1)
card_top = top + plaque_h + plaque_gap
footer_h = 134
height = card_top + card_h + footer_h + 18
img = Image.new("RGB", (width, height), BG)
draw = ImageDraw.Draw(img)

# header
draw.rectangle((0, 0, width, 9), fill=(34, 72, 135))
draw.text((margin, 24), "Δx 四联对照 · 从磁路结构到假说怠速", font=font(42, True), fill=INK)
draw.text((margin + 2, 86), "同一 8/8 · 全180° · Br 1.30 T · c=12 mN·m·s/rad · 暂停在 ω=0；每张图卡右上角直接读出 G结构 / 动态 P隐(ω=0) / 预估怠速。", font=font(19), fill=SUB)

for col, g in enumerate(GAPS):
    e = entries[g]
    x = margin + col * (card_w + gap)
    accent = ACCENTS[col]
    # label plaque above the actual field-card screenshot
    draw.rounded_rectangle((x, top, x + card_w, top + plaque_h), radius=12, fill=CARD, outline=(53, 86, 132), width=1)
    draw.rounded_rectangle((x + 15, top + 13, x + 21, top + plaque_h - 13), radius=3, fill=accent)
    draw.text((x + 34, top + 5), f"Δx = {g} mm", font=font(29, True), fill=(241, 248, 255))
    if g == 28:
        label = "默认"
        f = font(16, True)
        tw = draw.textlength(label, font=f)
        bx = x + card_w - tw - 40
        draw.rounded_rectangle((bx, top + 10, x + card_w - 14, top + plaque_h - 9), radius=9, fill=(255, 185, 95))
        draw.text((bx + 14, top + 10), label, font=f, fill=(40, 25, 9))

    shot = Image.open(SHOTS / f"gap-compare-{g}.png").convert("RGB")
    dock = e["dock"]
    d = (round(float(dock["x"])), round(float(dock["y"])), round(float(dock["x"]) + float(dock["width"])), round(float(dock["y"]) + float(dock["height"])))
    card = shot.crop(d).resize((card_w, card_h), Image.Resampling.LANCZOS)
    y = card_top
    img.paste(card, (x, y))

    # outline the live card readout so it is easy to find at a glance
    rb = e.get("readoutBox", {})
    if rb:
        box = (x + round(rb["x"]) - 4, y + round(rb["y"]) - 4, x + round(rb["x"]) + round(rb["w"]) + 4, y + round(rb["y"]) + round(rb["h"]) + 4)
        draw.rounded_rectangle(box, radius=9, outline=GOLD, width=2)

    # concise numeric annotation on the cards themselves (top-right area is already the live UI readout)
    text1 = f"G结构 {e['G']:.3f}   P隐 {e['P_mW']:.1f} mW   怠速 {e['idleRpm']:.2f} rpm"
    tw = draw.textlength(text1, font=font(19, True))
    draw.rounded_rectangle((x + 14, y + card_h - 44, x + card_w - 14, y + card_h - 8), radius=10, fill=(7, 18, 36))
    draw.text((x + card_w - tw - 27, y + card_h - 43), text1, font=font(19, True), fill=(255, 214, 158))

# footer — values/semantics are measured, not an energy claim
fy = card_top + card_h + 20
draw.line((margin, fy, width - margin, fy), fill=(164, 189, 223), width=1)
line1 = "动态基准：P隐=P0,eff=P0*·G结构·S(ω)，P0*=68 mW；S=(1+3u²)/(2(1+u²))，u=ω/ω_ref，ω_ref=22.240186 rpm。本图 ω=0 → S=0.50。"
line2 = "Δx → G结构 → 动态 P隐 → 与 c 平衡并自洽求解 S(ω) 的假说怠速。该自激模型是人为唯象假设，不是从 Kryon 文本推导，也不是永动机证据。"
draw.text((margin, fy + 13), line1, font=font(18), fill=INK)
draw.text((margin, fy + 44), line2, font=font(18, True), fill=(121, 58, 20))

out = SHOTS / "gap-compare-4panel.png"
img.save(out, optimize=True)
print(json.dumps({"ok": True, "file": str(out.relative_to(ROOT)), "size": [width, height], "rows": [{"gap_mm": g, **{k: entries[g][k] for k in ("G", "P_mW", "idleRpm")}} for g in GAPS]}, ensure_ascii=False))
