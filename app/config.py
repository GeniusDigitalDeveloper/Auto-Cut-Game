"""Tetapan app: disimpan dalam data/settings.json (dicipta automatik)."""
from __future__ import annotations

import copy
import json
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SETTINGS_FILE = DATA_DIR / "settings.json"

# ROI = [x, y, w, h] dalam pecahan (0..1) daripada frame sumber.
# Nilai default ialah TEKAAN kasar; tala setiap profil di tab "Check".
DEFAULT_PROFILES = {
    "OBS 16:9 + facecam": {
        "layout": "stack",          # facecam atas, gameplay bawah
        "facecam_ratio": 0.38,      # bahagian tinggi 9:16 untuk facecam
        "calibrated": False,
        "rois": {
            "kda": [0.80, 0.00, 0.14, 0.05],
            "banner": [0.30, 0.16, 0.40, 0.18],
            "result": [0.25, 0.08, 0.50, 0.30],
            "facecam": [0.72, 0.62, 0.28, 0.38],
            "gameplay": [0.17, 0.0, 0.66, 1.0],
        },
    },
    "OBS 9:16 vertical": {
        "layout": "fill",           # sumber dah menegak: guna terus
        "facecam_ratio": 0.38,
        "calibrated": False,
        "rois": {
            "kda": [0.70, 0.36, 0.25, 0.03],
            "banner": [0.15, 0.40, 0.70, 0.08],
            "result": [0.10, 0.35, 0.80, 0.20],
            "facecam": [0.0, 0.0, 1.0, 0.33],
            "gameplay": [0.0, 0.0, 1.0, 1.0],
        },
    },
    "Phone screen record": {
        "layout": "fit",            # landskap -> 9:16 dengan latar blur
        "facecam_ratio": 0.38,
        "calibrated": False,
        "rois": {
            "kda": [0.80, 0.00, 0.14, 0.05],
            "banner": [0.30, 0.16, 0.40, 0.18],
            "result": [0.25, 0.08, 0.50, 0.30],
            "facecam": [0.0, 0.0, 0.0, 0.0],
            "gameplay": [0.0, 0.0, 1.0, 1.0],
        },
    },
}

DEFAULT_SETTINGS = {
    "output_dir": str(Path.home() / "Videos" / "Auto Cut Game"),
    "work_dir": str(DATA_DIR / "downloads"),
    "sample_fps": 2.0,
    "result_every": 3.0,
    "yt_min_kills": 10,
    "make_full_games": True,
    "make_short_kills": True,
    "clip": {
        "types": {
            "solo": True,
            "double": True,
            "triple": True,
            "maniac": True,
            "savage": True,
            "best": True,
        },
        "pre_seconds": 8,
        "post_seconds": 3,
        "min_length": 4,
        "max_length": 60,
        "merge_gap": 6,
    },
    "encoder": "libx264",
    "hwaccel": True,
    "active_profile": "OBS 16:9 + facecam",
    "profiles": DEFAULT_PROFILES,
}

_lock = threading.Lock()


def _merge(base: dict, extra: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in extra.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict) and k != "profiles":
            out[k] = _merge(out[k], v)
        else:
            out[k] = v
    return out


def load_settings() -> dict:
    with _lock:
        if SETTINGS_FILE.exists():
            try:
                saved = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
                return _merge(DEFAULT_SETTINGS, saved)
            except (OSError, json.JSONDecodeError):
                pass
        return copy.deepcopy(DEFAULT_SETTINGS)


def save_settings(settings: dict) -> dict:
    merged = _merge(DEFAULT_SETTINGS, settings)
    with _lock:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        tmp = SETTINGS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(merged, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(SETTINGS_FILE)
    return merged
