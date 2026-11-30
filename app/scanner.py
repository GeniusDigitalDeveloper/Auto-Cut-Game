"""Scan rakaman: baca K/D/A, banner kill dan skrin VICTORY/DEFEAT dengan OCR."""
from __future__ import annotations

from typing import Callable

import cv2
import numpy as np

from . import ocr
from .events import ScanResult
from .media import VideoInfo, crop, iter_frames


class Cancelled(Exception):
    pass


def _gray_small(img: np.ndarray) -> np.ndarray:
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return cv2.resize(g, (64, max(8, int(64 * g.shape[0] / max(1, g.shape[1])))))


def scan_video(path: str, info: VideoInfo, profile: dict, settings: dict,
               progress: Callable[[float, str], None] | None = None,
               cancelled: Callable[[], bool] | None = None) -> ScanResult:
    rois = profile.get("rois", {})
    fps = float(settings.get("sample_fps", 2.0))
    result_every = float(settings.get("result_every", 3.0))

    kda_reads: list[tuple[float, int]] = []
    banners: list[tuple[float, str]] = []
    results: list[tuple[float, str]] = []

    last_kda_img = None
    last_kda_t = -999.0
    last_result_t = -999.0
    last_report = -999.0

    for t, frame in iter_frames(path, info, fps, hwaccel=bool(settings.get("hwaccel", True))):
        if cancelled and cancelled():
            raise Cancelled()

        # 1) K/D/A sendiri: OCR bila kawasan berubah, atau setiap 2 saat.
        kda = crop(frame, rois.get("kda", [0, 0, 0, 0]))
        if kda is not None:
            small = _gray_small(kda)
            # Digit berubah = sebahagian kecil piksel berubah banyak.
            changed = last_kda_img is None or small.shape != last_kda_img.shape or \
                float(np.mean(cv2.absdiff(small, last_kda_img) > 40)) > 0.01
            if changed or t - last_kda_t >= 2.0:
                k = ocr.parse_kills(ocr.read_text(kda))
                if k is not None:
                    kda_reads.append((round(t, 2), k))
                last_kda_img, last_kda_t = small, t

        # 2) Banner pengumuman kill (Savage, Maniac, ...).
        ban = crop(frame, rois.get("banner", [0, 0, 0, 0]))
        if ban is not None:
            label = ocr.match_announcement(ocr.joined(ocr.read_text(ban)))
            if label:
                banners.append((round(t, 2), label))

        # 3) Skrin keputusan: VICTORY / DEFEAT = tamat game.
        if t - last_result_t >= result_every:
            last_result_t = t
            res = crop(frame, rois.get("result", [0, 0, 0, 0]))
            if res is not None:
                r = ocr.match_result(ocr.joined(ocr.read_text(res)))
                if r:
                    results.append((round(t, 2), r))

        if progress and t - last_report >= 5:
            last_report = t
            progress(min(1.0, t / max(1.0, info.duration)),
                     f"Scan {int(t // 60)}:{int(t % 60):02d} / {int(info.duration // 60)}:{int(info.duration % 60):02d}"
                     f" · {len(banners)} banner · K={kda_reads[-1][1] if kda_reads else '-'}")

    return ScanResult(info.duration, kda_reads, banners, results)
