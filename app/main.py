"""Pelayan lokal (127.0.0.1) + UI dalam browser."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import threading
from pathlib import Path

import cv2
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import ocr
from .config import ROOT, load_settings, save_settings
from .jobs import JobManager
from .media import crop, grab_frame, probe

WEB = ROOT / "web"
VIDEO_EXT = {".mp4", ".mkv", ".mov", ".flv", ".ts", ".webm", ".avi", ".m4v"}

app = FastAPI(title="Auto Cut Game")
jobs = JobManager()
app.mount("/static", StaticFiles(directory=WEB), name="static")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(WEB / "index.html")


# ---------- tetapan ----------
@app.get("/api/settings")
def get_settings() -> dict:
    return load_settings()


@app.put("/api/settings")
def put_settings(body: dict) -> dict:
    return save_settings(body)


@app.get("/api/status")
def status() -> dict:
    from .media import ffmpeg_exe

    try:
        ff = ffmpeg_exe()
    except Exception:  # noqa: BLE001
        ff = None
    return {"ffmpeg": bool(ff), "ocr": True, "platform": sys.platform}


# ---------- pilih fail ----------
@app.post("/api/browse")
def browse() -> dict:
    """Buka dialog pilih fail Windows (app jalan atas PC sendiri)."""
    result: dict = {}

    def pick() -> None:
        try:
            import tkinter as tk
            from tkinter import filedialog

            root = tk.Tk()
            root.withdraw()
            root.attributes("-topmost", True)
            result["path"] = filedialog.askopenfilename(
                title="Pilih rakaman",
                filetypes=[("Video", " ".join(f"*{e}" for e in sorted(VIDEO_EXT))), ("Semua", "*.*")])
            root.destroy()
        except Exception as e:  # noqa: BLE001
            result["error"] = str(e)

    t = threading.Thread(target=pick)
    t.start()
    t.join()
    if result.get("error"):
        raise HTTPException(500, "Dialog fail tak dapat dibuka: " + result["error"])
    return {"path": result.get("path") or ""}


@app.post("/api/upload")
async def upload(file: UploadFile = File(...)) -> dict:
    """Drag & drop: simpan fail ke folder kerja."""
    name = Path(file.filename or "rakaman.mp4").name
    if Path(name).suffix.lower() not in VIDEO_EXT:
        raise HTTPException(400, "Bukan fail video")
    dest_dir = Path(load_settings()["work_dir"]) / "uploads"
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / name
    with dest.open("wb") as f:
        while chunk := await file.read(8 * 1024 * 1024):
            f.write(chunk)
    return {"path": str(dest)}


@app.get("/api/info")
def info(path: str) -> dict:
    if not Path(path).is_file():
        raise HTTPException(404, "Fail tiada")
    try:
        return probe(path).as_dict()
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@app.get("/api/frame")
def frame(path: str, t: float = 0.0) -> Response:
    if not Path(path).is_file():
        raise HTTPException(404, "Fail tiada")
    try:
        img = grab_frame(path, t)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    return Response(buf.tobytes(), media_type="image/jpeg")


class OcrTest(BaseModel):
    path: str
    t: float
    rois: dict


@app.post("/api/ocr-test")
def ocr_test(body: OcrTest) -> dict:
    img = grab_frame(body.path, body.t)
    out = {}
    for name in ("kda", "banner", "result"):
        roi = body.rois.get(name)
        c = crop(img, roi) if roi else None
        texts = ocr.read_text(c) if c is not None else []
        j = ocr.joined(texts)
        out[name] = {
            "text": " ".join(t for t, _ in texts),
            "kills": ocr.parse_kills(texts) if name == "kda" else None,
            "match": ocr.match_announcement(j) if name == "banner" else
            (ocr.match_result(j) if name == "result" else None),
        }
    return out


# ---------- kerja ----------
class JobIn(BaseModel):
    source: str
    profile: str | None = None
    options: dict = {}


@app.post("/api/jobs")
def create_job(body: JobIn) -> dict:
    src = body.source.strip().strip('"')
    s = load_settings()
    profile = body.profile or s["active_profile"]
    if profile not in s["profiles"]:
        raise HTTPException(400, "Profil tiada")
    if src.startswith(("http://", "https://")):
        kind = "youtube"
    else:
        if not Path(src).is_file():
            raise HTTPException(400, f"Fail tak dijumpai: {src}")
        kind = "file"
    return jobs.submit(src, kind, profile, body.options).public()


@app.get("/api/jobs")
def list_jobs() -> list:
    return jobs.list()


@app.post("/api/jobs/{job_id}/cancel")
def cancel_job(job_id: str) -> dict:
    jobs.cancel(job_id)
    return {"ok": True}


@app.delete("/api/jobs/{job_id}")
def delete_job(job_id: str) -> dict:
    jobs.delete(job_id)
    return {"ok": True}


def _inside_output(path: str) -> Path:
    p = Path(path).resolve()
    root = Path(load_settings()["output_dir"]).resolve()
    if root != p and root not in p.parents:
        raise HTTPException(403, "Di luar folder output")
    return p


@app.get("/api/media")
def media(path: str) -> FileResponse:
    p = _inside_output(path)
    if not p.is_file():
        raise HTTPException(404, "Fail tiada")
    return FileResponse(p, media_type="video/mp4")


class OpenIn(BaseModel):
    path: str


@app.post("/api/open")
def open_path(body: OpenIn) -> dict:
    p = _inside_output(body.path)
    target = p if p.is_dir() else p.parent
    if sys.platform == "win32":
        if p.is_file():
            subprocess.Popen(["explorer", "/select,", str(p)])
        else:
            os.startfile(str(target))  # type: ignore[attr-defined]
    elif shutil.which("xdg-open"):
        subprocess.Popen(["xdg-open", str(target)])
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(target)])
    return {"ok": True}
