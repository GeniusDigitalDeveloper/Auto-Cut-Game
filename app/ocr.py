"""OCR offline (RapidOCR / ONNX) + padanan teks MLBB yang tahan typo OCR."""
from __future__ import annotations

import re
import threading
from difflib import SequenceMatcher

import cv2
import numpy as np

_engine = None
_engine_lock = threading.Lock()
_call_lock = threading.Lock()


def engine():
    global _engine
    with _engine_lock:
        if _engine is None:
            from rapidocr_onnxruntime import RapidOCR

            _engine = RapidOCR()
        return _engine


def read_text(img: np.ndarray, min_height: int = 48, max_width: int = 960) -> list[tuple[str, float]]:
    """Pulangkan senarai (teks, keyakinan) dalam imej."""
    if img is None or img.size == 0:
        return []
    h, w = img.shape[:2]
    scale = 1.0
    if h < min_height:
        scale = min_height / h
    if w * scale > max_width:
        scale = max_width / w
    if scale != 1.0:
        img = cv2.resize(img, (max(1, int(w * scale)), max(1, int(h * scale))),
                         interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
    # Padding: pengesan teks gagal bila huruf rapat ke tepi kotak.
    img = cv2.copyMakeBorder(img, 12, 12, 12, 12, cv2.BORDER_REPLICATE)
    eng = engine()
    with _call_lock:  # scan + "Uji OCR" boleh jalan serentak
        result, _ = eng(img)
    if not result:
        return []
    return [(str(r[1]), float(r[2])) for r in result]


def joined(texts: list[tuple[str, float]]) -> str:
    return re.sub(r"[^A-Z0-9/]", "", "".join(t for t, _ in texts).upper())


# Pengumuman MLBB -> label fail. Susunan = keutamaan bila satu klip ada beberapa.
ANNOUNCEMENTS = [
    ("SAVAGE", "SAVAGE"),
    ("MANIAC", "MANIAC"),
    ("LEGENDARY", "LEGENDARY"),
    ("GODLIKE", "GODLIKE"),
    ("UNSTOPPABLE", "UNSTOPPABLE"),
    ("MEGAKILL", "MEGA KILL"),
    ("MONSTERKILL", "MONSTER KILL"),
    ("TRIPLEKILL", "TRIPLE KILL"),
    ("KILLINGSPREE", "KILLING SPREE"),
    ("SHUTDOWN", "SHUT DOWN"),
    ("DOUBLEKILL", "DOUBLE KILL"),
    ("FIRSTBLOOD", "FIRST BLOOD"),
]
PRIORITY = [label for _, label in ANNOUNCEMENTS] + ["SOLO KILL"]


def partial_ratio(needle: str, hay: str) -> float:
    if not needle or not hay:
        return 0.0
    if needle in hay:
        return 1.0
    n = len(needle)
    if len(hay) <= n:
        return SequenceMatcher(None, needle, hay).ratio()
    best = 0.0
    for i in range(0, len(hay) - n + 1):
        r = SequenceMatcher(None, needle, hay[i:i + n + 1]).ratio()
        if r > best:
            best = r
    return best


def match_announcement(text: str, threshold: float = 0.8) -> str | None:
    best_label, best = None, 0.0
    for key, label in ANNOUNCEMENTS:
        r = partial_ratio(key, text)
        # Teks pendek (cth "MANIAC") perlu padanan lebih ketat.
        need = threshold + (0.05 if len(key) <= 7 else 0.0)
        if r >= need and r > best:
            best_label, best = label, r
    return best_label


def match_result(text: str) -> str | None:
    for key in ("VICTORY", "DEFEAT"):
        if partial_ratio(key, text) >= 0.84:
            return key
    return None


_NUM = re.compile(r"\d{1,2}")


def parse_kills(texts: list[tuple[str, float]]) -> int | None:
    """Baca bilangan kill sendiri daripada kawasan K/D/A (nombor pertama)."""
    s = " ".join(t for t, c in texts if c >= 0.5)
    s = s.replace("O", "0").replace("o", "0").replace("l", "1").replace("I", "1")
    nums = _NUM.findall(s)
    if not nums:
        return None
    k = int(nums[0])
    return k if 0 <= k <= 60 else None
