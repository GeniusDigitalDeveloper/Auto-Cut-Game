"""Pembantu ffmpeg: cari binari, probe video, baca frame."""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Iterator

import numpy as np

from .config import ROOT

# Elak tetingkap konsol hitam muncul di Windows bila panggil ffmpeg.
NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0


def ffmpeg_exe() -> str:
    """bin/ffmpeg(.exe) > ffmpeg dalam PATH > ffmpeg yang dibundel imageio-ffmpeg."""
    local = ROOT / "bin" / ("ffmpeg.exe" if sys.platform == "win32" else "ffmpeg")
    if local.exists():
        return str(local)
    found = shutil.which("ffmpeg")
    if found:
        return found
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def run(args: list[str], **kw) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, text=True, encoding="utf-8",
                          errors="replace", creationflags=NO_WINDOW, **kw)


@dataclass
class VideoInfo:
    path: str
    duration: float
    width: int
    height: int
    fps: float
    has_audio: bool

    def as_dict(self) -> dict:
        return self.__dict__.copy()


_DUR = re.compile(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)")
_VID = re.compile(r"Stream #.*Video:.*?(\d{2,5})x(\d{2,5})")
_FPS = re.compile(r"(\d+(?:\.\d+)?)\s*fps")


def probe(path: str) -> VideoInfo:
    out = run([ffmpeg_exe(), "-hide_banner", "-i", path]).stderr
    m = _DUR.search(out)
    if not m:
        raise ValueError(f"Tak dapat baca video: {path}")
    dur = int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])
    v = _VID.search(out)
    if not v:
        raise ValueError(f"Tiada stream video dalam: {path}")
    vid_line = out[v.start(): out.find("\n", v.start())]
    f = _FPS.search(vid_line)
    has_audio = bool(re.search(r"Stream #.*Audio:", out))
    return VideoInfo(path, dur, int(v[1]), int(v[2]), float(f[1]) if f else 30.0, has_audio)


def scan_size(info: VideoInfo, long_side: int = 1280) -> tuple[int, int]:
    """Saiz frame untuk scan: sisi panjang ~1280px, genap."""
    scale = min(1.0, long_side / max(info.width, info.height))
    w = int(info.width * scale) // 2 * 2
    h = int(info.height * scale) // 2 * 2
    return w, h


def iter_frames(path: str, info: VideoInfo, fps: float, hwaccel: bool = True,
                long_side: int = 1280) -> Iterator[tuple[float, np.ndarray]]:
    """Hasilkan (masa_saat, frame BGR) pada kadar `fps` melalui paip ffmpeg."""
    w, h = scan_size(info, long_side)
    args = [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-nostdin"]
    if hwaccel:
        args += ["-hwaccel", "auto"]
    args += ["-i", path, "-an", "-sn", "-vf", f"fps={fps},scale={w}:{h}",
             "-f", "rawvideo", "-pix_fmt", "bgr24", "pipe:1"]
    proc = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            creationflags=NO_WINDOW, bufsize=w * h * 3 * 4)
    size = w * h * 3
    i = 0
    try:
        assert proc.stdout is not None
        while True:
            buf = proc.stdout.read(size)
            if len(buf) < size:
                break
            yield i / fps, np.frombuffer(buf, np.uint8).reshape(h, w, 3)
            i += 1
    finally:
        proc.kill()
        proc.wait()


def grab_frame(path: str, t: float, long_side: int = 1280) -> np.ndarray:
    info = probe(path)
    w, h = scan_size(info, long_side)
    t = max(0.0, min(t, max(0.0, info.duration - 0.1)))
    p = subprocess.run(
        [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", path,
         "-frames:v", "1", "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "bgr24", "pipe:1"],
        capture_output=True, creationflags=NO_WINDOW)
    if len(p.stdout) < w * h * 3:
        raise ValueError("Tak dapat ambil frame pada masa itu")
    return np.frombuffer(p.stdout[: w * h * 3], np.uint8).reshape(h, w, 3)


def crop(frame: np.ndarray, roi: list[float]) -> np.ndarray | None:
    h, w = frame.shape[:2]
    x, y, rw, rh = roi
    x0, y0 = int(x * w), int(y * h)
    x1, y1 = int((x + rw) * w), int((y + rh) * h)
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None
    return frame[y0:y1, x0:x1]


_STAMP = re.compile(r"(\d{4})-(\d{2})-(\d{2})[ _T](\d{2})[-.](\d{2})[-.](\d{2})")


def recording_start(path: str, duration: float) -> datetime:
    """Masa mula rakaman: dari nama fail OBS (2026-11-09 19-06-43) atau masa fail diubah."""
    m = _STAMP.search(Path(path).name)
    if m:
        try:
            return datetime(*(int(g) for g in m.groups()))
        except ValueError:
            pass
    try:
        return datetime.fromtimestamp(os.path.getmtime(path)) - timedelta(seconds=duration)
    except OSError:
        return datetime.now()
