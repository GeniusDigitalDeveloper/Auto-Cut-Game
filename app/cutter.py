"""Potong video dengan ffmpeg: klip short 9:16 dan full game."""
from __future__ import annotations

import re
from pathlib import Path

from .media import VideoInfo, run, ffmpeg_exe

W, H = 1080, 1920

ENCODERS = {
    "libx264": ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20"],
    "h264_nvenc": ["-c:v", "h264_nvenc", "-preset", "p5", "-cq", "21", "-b:v", "0"],
    "h264_qsv": ["-c:v", "h264_qsv", "-global_quality", "22"],
    "h264_amf": ["-c:v", "h264_amf", "-quality", "quality", "-rc", "cqp", "-qp_i", "21", "-qp_p", "21"],
}


def safe_name(name: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "-", name).strip()


def _px(roi: list[float], info: VideoInfo) -> tuple[int, int, int, int]:
    x, y, w, h = roi
    pw = max(2, int(w * info.width) // 2 * 2)
    ph = max(2, int(h * info.height) // 2 * 2)
    px = min(max(0, int(x * info.width)), info.width - pw)
    py = min(max(0, int(y * info.height)), info.height - ph)
    return pw, ph, px, py


def _fill(w: int, h: int) -> str:
    return f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1"


def vertical_filter(profile: dict, info: VideoInfo) -> str:
    """Bina filter_complex 9:16 ikut layout profil. Output label [v]."""
    rois = profile.get("rois", {})
    layout = profile.get("layout", "fit")
    gp = rois.get("gameplay") or [0, 0, 1, 1]
    gw, gh, gx, gy = _px(gp, info)
    game_crop = f"crop={gw}:{gh}:{gx}:{gy}"

    fc = rois.get("facecam") or [0, 0, 0, 0]
    if layout == "stack" and fc[2] > 0.02 and fc[3] > 0.02:
        top = int(H * float(profile.get("facecam_ratio", 0.38))) // 2 * 2
        bot = H - top
        fw, fh, fx, fy = _px(fc, info)
        return (f"[0:v]split=2[a][b];"
                f"[a]crop={fw}:{fh}:{fx}:{fy},{_fill(W, top)}[t];"
                f"[b]{game_crop},{_fill(W, bot)}[g];"
                f"[t][g]vstack=inputs=2[v]")
    if layout == "fill":
        return f"[0:v]{game_crop},{_fill(W, H)}[v]"
    # fit: gameplay penuh di tengah, latar blur
    return (f"[0:v]{game_crop},split=2[a][b];"
            f"[a]{_fill(W, H)},boxblur=24:2,eq=brightness=-0.08[bg];"
            f"[b]scale={W}:{H}:force_original_aspect_ratio=decrease,setsar=1[fg];"
            f"[bg][fg]overlay=(W-w)/2:(H-h)/2[v]")


def cut_short(src: str, info: VideoInfo, start: float, end: float, out: Path,
              profile: dict, encoder: str = "libx264") -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    fps = min(60.0, info.fps or 30.0)
    args = [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-nostdin",
            "-ss", f"{start:.3f}", "-i", src, "-t", f"{end - start:.3f}",
            "-filter_complex", vertical_filter(profile, info), "-map", "[v]"]
    if info.has_audio:
        args += ["-map", "0:a:0?", "-c:a", "aac", "-b:a", "160k"]
    args += ENCODERS.get(encoder, ENCODERS["libx264"]) + [
        "-r", f"{fps:g}", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)]
    p = run(args)
    if p.returncode != 0 and encoder != "libx264":
        # GPU encoder tak ada / gagal: cuba semula dengan CPU.
        return cut_short(src, info, start, end, out, profile, "libx264")
    if p.returncode != 0:
        raise RuntimeError(p.stderr.strip()[-600:] or "ffmpeg gagal")


def cut_full(src: str, start: float, end: float, out: Path, encoder: str = "libx264") -> None:
    """Full game: salin stream terus (pantas, tanpa hilang kualiti)."""
    out.parent.mkdir(parents=True, exist_ok=True)
    base = [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-nostdin",
            "-ss", f"{start:.3f}", "-i", src, "-t", f"{end - start:.3f}", "-map", "0:v:0", "-map", "0:a?"]
    p = run(base + ["-c", "copy", "-avoid_negative_ts", "make_zero", "-movflags", "+faststart", str(out)])
    if p.returncode != 0:
        p = run(base + ENCODERS.get(encoder, ENCODERS["libx264"]) +
                ["-c:a", "aac", "-b:a", "192k", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)])
        if p.returncode != 0:
            raise RuntimeError(p.stderr.strip()[-600:] or "ffmpeg gagal")
