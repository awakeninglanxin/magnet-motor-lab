#!/usr/bin/env python3
"""Refresh derived evidence reports from the real QA outputs.

Run after `node tools/qa.mjs` and `python tools/pixel_check.py`:
    python tools/report_sync.py
It reads only files inside this checkout and never edits source or screenshots.
"""
from __future__ import annotations

import csv
import io
import json
import os
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
QA = ROOT / "screenshots" / "qa-report.json"
OUT = ROOT / "_check"


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")


def sync_package(qa):
    p = ROOT / "_check" / "qa-package-test.zip"
    out = {"file": "qa-package-test.zip", "size": os.path.getsize(p)}
    with zipfile.ZipFile(p) as z:
        out["testzip"] = z.testzip()
        out["names"] = z.namelist()
        manifest = json.loads(z.read("manifest.json").decode("utf-8"))
        out["appVersion"] = manifest.get("appVersion")
        out["files"] = manifest.get("files")
        out["csvRows"] = {
            n: len(list(csv.reader(io.StringIO(z.read(n).decode("utf-8-sig"))))) - 1
            for n in z.namelist() if n.endswith(".csv")
        }
        params = z.read("current-parameters.csv").decode("utf-8-sig").splitlines()
        out["newParameterRows"] = [line for line in params if any(k in line for k in ("layoutMode", "ocHeight", "ocSlot", "ocStatorDamping"))]
    write_json(OUT / "package_report.json", out)
    return out


def gif_stat(path, meta, label):
    im = Image.open(path)
    frames = []
    for i in range(im.n_frames):
        im.seek(i)
        frames.append(np.asarray(im.convert("RGB")).astype(np.int16))

    def diffs(sl):
        return [round(float(np.abs(frames[i][sl] - frames[(i + 1) % len(frames)][sl]).mean()), 4) for i in range(len(frames))]

    top = diffs(slice(0, 240))
    bottom = diffs(slice(240, 360))
    return {
        "label": label,
        "file": str(path.relative_to(ROOT)).replace("\\", "/"),
        "sizeBytes": os.path.getsize(path),
        "width": im.width,
        "height": im.height,
        "frames": im.n_frames,
        "delayMs": im.info.get("duration"),
        "loop": im.info.get("loop"),
        "playbackLoopMs": im.n_frames * im.info.get("duration"),
        "periodMs": meta["periodMs"],
        "mode": meta["mode"],
        "overlayMode": meta["overlayMode"],
        "overlayLabel": meta["overlayLabel"],
        "phaseMarker": meta["phaseMarker"],
        "rpmUsed": meta["rpmUsed"],
        "rpmSigned": meta["rpmSigned"],
        "direction": meta["direction"],
        "angularStepDeg": meta["angularStepDeg"],
        "thetaSequence": meta["thetaSequence"],
        "sourceBottomDigestUnique": meta["bottomUnique"],
        "sourceFieldDigestUnique": meta["fieldDigestUnique"],
        "sourceRawMapDigestUnique": meta["rawMapDigestUnique"],
        "pillowUniqueFullFrames": len({a.tobytes() for a in frames}),
        "topMinConsecutiveDiff": min(top),
        "bottomMinConsecutiveDiff": min(bottom),
        "topConsecutiveMeanAbsDiff": top,
        "bottomConsecutiveMeanAbsDiff": bottom,
        "encodeMs": meta["encodeMs"],
    }


def sync_gif(qa):
    cruise = gif_stat(OUT / "qa-sticker-test.gif", qa["gifExport"], "巡航|B|18帧")
    actual = gif_stat(OUT / "qa-sticker-actual-rpm-test.gif", qa["gifExportActual"], "真机−15rpm|B|18帧")
    signed = gif_stat(OUT / "qa-sticker-signed-24f-test.gif", qa["gifExportVariants"]["signed"], "巡航带符号Bx24帧")
    vector = gif_stat(OUT / "qa-sticker-vector-12f-test.gif", qa["gifExportVariants"]["vector"], "巡航B矢量12帧")
    rep = dict(cruise)
    rep["modes"] = {"cruiseAssumedIdle": cruise, "actualCurrentRpm": actual, "signedBx24frames": signed, "vector12frames": vector}
    rep["symmetryNote"] = "Underlying field repeats every 90 degrees. Field digest unique states: N18->9, N24->6, N12->3. Non-abs modes add a phase tick, so bottomDigest unique=N."
    write_json(OUT / "gif_report.json", rep)
    return rep


def validate_new_csvs(qa):
    field_path = OUT / "magnet-motor-lab-field-line-terminations.csv"
    field_bytes = field_path.read_bytes()
    field_rows = list(csv.DictReader(io.StringIO(field_bytes.decode("utf-8-sig"))))
    torque_path = OUT / "magnet-motor-lab-torque-ledger-audit.csv"
    torque_bytes = torque_path.read_bytes()
    torque_rows = list(csv.DictReader(io.StringIO(torque_bytes.decode("utf-8-sig"))))
    return {
        "fieldLineCsv": {
            "file": "_check/magnet-motor-lab-field-line-terminations.csv", "rows": len(field_rows), "columns": len(field_rows[0]), "bytes": len(field_bytes),
            "bom": field_bytes[:3] == b"\xef\xbb\xbf", "crlf": field_bytes.count(b"\r\n"),
            "terminationCounts": {k: sum(r["termination_type"] == k for r in field_rows) for k in ("poleClosed", "farBoundary", "maxSteps", "other")},
            "scopes": {k: sum(r["scope"] == k for r in field_rows) for k in ("local", "global")},
        },
        "torqueLedgerCsv": {
            "file": "_check/magnet-motor-lab-torque-ledger-audit.csv", "rows": len(torque_rows), "columns": len(torque_rows[0]), "bytes": len(torque_bytes),
            "bom": torque_bytes[:3] == b"\xef\xbb\xbf", "crlf": torque_bytes.count(b"\r\n"),
            "passZero": sum(r["passZero"] == "true" for r in torque_rows), "controlDetected": sum(r["controlDetected"] == "true" for r in torque_rows),
            "maxAbsR_T_mJ": max(abs(float(r["R_T_mJ"])) for r in torque_rows),
        },
    }


def main():
    qa = read_json(QA)
    pkg = sync_package(qa)
    gifs = sync_gif(qa)
    csvs = validate_new_csvs(qa)
    oc_v329 = qa.get("ocV329")
    negative_path = OUT / "repro" / "oc-negative-controls-v329.json"
    negative = read_json(negative_path) if negative_path.exists() else None
    oc_default = qa["ocDefault"]
    transient = qa["ocDynamics"]["rows"][7]
    summary = {
        "readFrom": {"qa": "screenshots/qa-report.json", "package": "_check/qa-package-test.zip"},
        "appVersion": pkg["appVersion"], "zipBytes": pkg["size"],
        "qa": {"pageErrors": len(qa["console"]["pageErrors"]), "consoleErrors": len(qa["console"]["consoleErrors"]), "logErrors": len(qa["console"]["logErrors"]), "finishedAt": qa["finishedAt"]},
        "koilon": qa["koilonDefault"]["stats"],
        "torqueLedger": {k: qa["torqueLedger"][k] for k in ("configs", "allPassZero", "controlAllDetected", "maxAbsR_T_mJ", "maxAbsR_T_over_Wabs", "biasTorque_Nm", "samples", "bootstrap", "elapsedMs")},
        "oc": {"slots": oc_default["physics"]["slots"], "heightM": oc_default["physics"]["heightM"], "angleGapDeg": oc_default["physics"]["angleGapDeg"], "rotorMagnets": qa.get("ocRotorMagnets"), "rotorSides": qa["ocDefault"]["param"].get("ocRotorSides"), "statorHeightsAboveTableMm": [qa["ocDefault"]["param"].get("ocStatorHeightA"), qa["ocDefault"]["param"].get("ocStatorHeightB"), qa["ocDefault"]["param"].get("ocStatorHeightC")], "versionSummaryCollapsed": qa["ocDefault"].get("uiPanel", {}).get("metaFoldOpen") is False, "nativeDynamics": qa.get("ocNativeDynamics"), "nativeParams": qa.get("ocNativeParams"), "statorIndependent": qa.get("ocStatorIndependent"), "presets": qa.get("ocPresets"), "driveScanSummary": qa.get("ocNativeScanSummary"), "controlUi": qa["ocDefault"].get("uiPanel"), "countTests": {k: {"paramSides": v["param"].get("ocRotorSides"), "physicsNr": v["physics"]["Nr"], "visualMagnets": v["rotorMagnets"], "outText": v["uiPanel"].get("rotorSidesOut")} for k, v in qa.get("ocCountTests", {}).items()}, "statorRings": qa.get("ocStatorRings"), "groundPose": qa.get("ocGroundPose"), "transient096": transient, "longTerm": qa["ocLongTermSummary"]},
        "ocV329": oc_v329,
        "negativeControls": None if negative is None else {"pass": negative["pass"], "criterion": negative["criterion"], "rows": negative["rows"]},
        "gifBytes": {k: gifs["modes"][k]["sizeBytes"] for k in gifs["modes"]},
        "csv": csvs,
    }
    write_json(OUT / "repro" / "evidence-summary.json", summary)
    print(json.dumps({"summary": "_check/repro/evidence-summary.json", "appVersion": summary["appVersion"], "zipBytes": summary["zipBytes"], "gifBytes": summary["gifBytes"], "qaErrors": summary["qa"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
