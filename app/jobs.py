"""Barisan kerja: muat turun (YouTube) -> scan -> potong. Satu kerja pada satu masa."""
from __future__ import annotations

import json
import queue
import threading
import time
import traceback
import uuid
from dataclasses import asdict, dataclass, field
from datetime import timedelta
from pathlib import Path

from . import cutter
from .config import DATA_DIR, load_settings
from .events import build_clips, build_games
from .media import probe, recording_start
from .scanner import Cancelled, scan_video

HISTORY_FILE = DATA_DIR / "history.json"


@dataclass
class Job:
    id: str
    source: str
    kind: str                      # "file" | "youtube"
    profile: str
    options: dict = field(default_factory=dict)
    status: str = "queued"         # queued downloading scanning cutting done error cancelled
    progress: float = 0.0
    message: str = "Menunggu giliran"
    created: float = field(default_factory=time.time)
    finished: float | None = None
    video: str | None = None
    out_dir: str | None = None
    games: list = field(default_factory=list)
    outputs: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    error: str | None = None

    def public(self) -> dict:
        return asdict(self)


class JobManager:
    def __init__(self) -> None:
        self.jobs: dict[str, Job] = {}
        self._cancel: set[str] = set()
        self._q: queue.Queue[str] = queue.Queue()
        self._lock = threading.Lock()
        self._load_history()
        threading.Thread(target=self._worker, daemon=True).start()

    # ---------- persist ----------
    def _load_history(self) -> None:
        if HISTORY_FILE.exists():
            try:
                for d in json.loads(HISTORY_FILE.read_text(encoding="utf-8")):
                    j = Job(**d)
                    if j.status not in ("done", "error", "cancelled"):
                        j.status, j.message = "error", "Terhenti (app ditutup semasa proses)"
                    self.jobs[j.id] = j
            except (OSError, json.JSONDecodeError, TypeError):
                pass

    def _save(self) -> None:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        with self._lock:
            data = [j.public() for j in sorted(self.jobs.values(), key=lambda j: j.created)][-300:]
        tmp = HISTORY_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")
        tmp.replace(HISTORY_FILE)

    # ---------- API ----------
    def submit(self, source: str, kind: str, profile: str, options: dict) -> Job:
        job = Job(uuid.uuid4().hex[:10], source, kind, profile, options)
        with self._lock:
            self.jobs[job.id] = job
        self._save()
        self._q.put(job.id)
        return job

    def cancel(self, job_id: str) -> None:
        self._cancel.add(job_id)
        j = self.jobs.get(job_id)
        if j and j.status == "queued":
            j.status, j.message = "cancelled", "Dibatalkan"
            self._save()

    def delete(self, job_id: str) -> None:
        with self._lock:
            j = self.jobs.get(job_id)
            if j and j.status in ("done", "error", "cancelled"):
                del self.jobs[job_id]
        self._save()

    def list(self) -> list[dict]:
        with self._lock:
            return [j.public() for j in sorted(self.jobs.values(), key=lambda j: -j.created)]

    # ---------- worker ----------
    def _worker(self) -> None:
        while True:
            job_id = self._q.get()
            job = self.jobs.get(job_id)
            if not job or job.status == "cancelled":
                continue
            try:
                self._run(job)
            except Cancelled:
                job.status, job.message = "cancelled", "Dibatalkan"
            except Exception as e:  # noqa: BLE001 - papar ralat kepada pengguna
                job.status, job.error = "error", f"{e}"
                job.message = "Ralat: " + str(e)[:200]
                traceback.print_exc()
            finally:
                job.finished = time.time()
                self._cancel.discard(job.id)
                self._save()

    def _set(self, job: Job, status: str | None = None, progress: float | None = None,
             message: str | None = None) -> None:
        if status:
            job.status = status
        if progress is not None:
            job.progress = max(0.0, min(1.0, progress))
        if message:
            job.message = message

    def _run(self, job: Job) -> None:
        settings = load_settings()
        opts = job.options or {}
        clip_cfg = {**settings["clip"], **opts.get("clip", {})}
        clip_cfg["types"] = {**settings["clip"]["types"], **opts.get("clip", {}).get("types", {})}
        min_kills = int(opts.get("yt_min_kills", settings["yt_min_kills"]))
        make_full = bool(opts.get("make_full_games", settings["make_full_games"]))
        make_short = bool(opts.get("make_short_kills", settings["make_short_kills"]))
        profile = settings["profiles"].get(job.profile) or settings["profiles"][settings["active_profile"]]
        cancelled = lambda: job.id in self._cancel  # noqa: E731

        # 1) Sumber video
        if job.kind == "youtube":
            from .youtube import download

            self._set(job, "downloading", 0, "Muat turun dari YouTube (1080p)...")
            video = download(job.source, Path(settings["work_dir"]),
                             lambda p, m: self._set(job, progress=p, message=m), cancelled)
        else:
            video = job.source
        if not Path(video).exists():
            raise FileNotFoundError(f"Fail tiada: {video}")
        job.video = video
        info = probe(video)

        # 2) Scan
        self._set(job, "scanning", 0, "Mula scan...")
        scan = scan_video(video, info, profile, settings,
                          lambda p, m: self._set(job, progress=p, message=m), cancelled)
        games, kda_ok = build_games(scan)
        clips = build_clips(games, clip_cfg, info.duration) if make_short else []
        if not kda_ok:
            job.warnings.append("Kawasan K/D/A tak terbaca: semua pengumuman kill dianggap milik ustaz. "
                                "Tala kotak K/D/A di tab Check untuk ketepatan.")
        if not profile.get("calibrated"):
            job.warnings.append(f"Profil '{job.profile}' belum ditala (guna kedudukan default).")

        job.games = [{"index": g.index, "start": g.start, "end": g.end, "result": g.result,
                      "kills": g.kill_count, "labels": [k.label for k in g.kills]} for g in games]

        # 3) Potong
        rec_start = recording_start(video, info.duration)
        out_root = Path(settings["output_dir"]) / cutter.safe_name(Path(video).stem)
        job.out_dir = str(out_root)
        out_root.mkdir(parents=True, exist_ok=True)
        (out_root / "scan.json").write_text(json.dumps(
            {"scan": scan.as_dict(), "games": job.games,
             "clips": [c.__dict__ for c in clips]}, indent=1), encoding="utf-8")

        full_games = [g for g in games if make_full and g.kill_count >= min_kills] if min_kills > 0 \
            else ([g for g in games] if make_full else [])
        total = max(1, len(clips) + len(full_games))
        done = 0
        stamp = lambda t: (rec_start + timedelta(seconds=t)).strftime("%Y-%m-%d %H-%M-%S")  # noqa: E731

        self._set(job, "cutting", 0, f"Potong {len(clips)} klip + {len(full_games)} full game...")
        for c in clips:
            if cancelled():
                raise Cancelled()
            out = out_root / "CLIP SHORT KILL" / cutter.safe_name(f"{stamp(c.kill_times[0])} {c.label} - Game {c.game}.mp4")
            cutter.cut_short(video, info, c.start, c.end, out, profile, settings["encoder"])
            job.outputs.append({"type": "short", "label": c.label, "game": c.game, "path": str(out),
                                "start": c.start, "end": c.end})
            done += 1
            self._set(job, progress=done / total, message=f"Siap {done}/{total}: {c.label}")

        for g in full_games:
            if cancelled():
                raise Cancelled()
            res = f" {g.result}" if g.result else ""
            out = out_root / "YT FULL GAME" / cutter.safe_name(f"{stamp(g.start)} Game {g.index} - {g.kill_count} KILL{res}.mp4")
            cutter.cut_full(video, g.start, g.end, out, settings["encoder"])
            job.outputs.append({"type": "full", "label": f"Game {g.index}", "game": g.index, "path": str(out),
                                "start": g.start, "end": g.end, "kills": g.kill_count})
            done += 1
            self._set(job, progress=done / total, message=f"Siap {done}/{total}: full Game {g.index}")

        notes = [f"Sumber: {video}", f"Profil: {job.profile}", f"Game dijumpai: {len(games)}", ""]
        for g in games:
            notes.append(f"Game {g.index}: {g.kill_count} kill · {g.result or '-'} · "
                         f"{int(g.start // 60)}:{int(g.start % 60):02d}-{int(g.end // 60)}:{int(g.end % 60):02d}")
        notes += ["", f"Klip short: {len(clips)} · Full game (>= {min_kills} kill): {len(full_games)}"] + \
                 [f"! {w}" for w in job.warnings]
        (out_root / "_CARA KLIP.txt").write_text("\n".join(notes), encoding="utf-8")

        self._set(job, "done", 1.0,
                  f"Siap: {len(games)} game · {len(clips)} klip short · {len(full_games)} full game")
