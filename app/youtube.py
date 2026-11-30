"""Muat turun link YouTube (live/video) ke 1080p mp4 guna yt-dlp. Tiada API key."""
from __future__ import annotations

from pathlib import Path
from typing import Callable

from .media import ffmpeg_exe


class _Cancel(Exception):
    pass


def download(url: str, work_dir: Path, progress: Callable[[float, str], None],
             cancelled: Callable[[], bool]) -> str:
    import yt_dlp

    from .scanner import Cancelled

    work_dir.mkdir(parents=True, exist_ok=True)

    def hook(d: dict) -> None:
        if cancelled():
            raise _Cancel()
        if d.get("status") == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            got = d.get("downloaded_bytes") or 0
            p = got / total if total else 0.0
            progress(p, f"Muat turun {got / 1e6:.0f} MB" + (f" / {total / 1e6:.0f} MB" if total else ""))

    opts = {
        "format": "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
        "merge_output_format": "mp4",
        "outtmpl": str(work_dir / "%(upload_date>%Y-%m-%d)s %(title).80s [%(id)s].%(ext)s"),
        "ffmpeg_location": ffmpeg_exe(),
        "progress_hooks": [hook],
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
    }
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
            path = Path(ydl.prepare_filename(info)).with_suffix(".mp4")
    except _Cancel:
        raise Cancelled()
    if not path.exists():
        matches = sorted(work_dir.glob(f"*[[]{info.get('id')}[]].*"))
        if not matches:
            raise FileNotFoundError("Muat turun gagal: fail tak dijumpai")
        path = matches[0]
    return str(path)
