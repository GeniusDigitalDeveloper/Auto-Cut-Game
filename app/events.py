"""Logik tulen (tiada I/O): bacaan OCR -> kill sendiri -> game -> klip.

Dipisahkan daripada scanner supaya mudah diuji.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field

from .ocr import PRIORITY

TYPE_OF_LABEL = {
    "SOLO KILL": "solo",
    "DOUBLE KILL": "double",
    "TRIPLE KILL": "triple",
    "MANIAC": "maniac",
    "SAVAGE": "savage",
}  # label lain (First Blood, Shut Down, Legendary, ...) = "best"


def type_of(label: str) -> str:
    return TYPE_OF_LABEL.get(label, "best")


@dataclass
class Kill:
    t: float
    label: str = "SOLO KILL"


@dataclass
class Game:
    index: int
    start: float
    end: float
    result: str | None = None
    kills: list[Kill] = field(default_factory=list)

    @property
    def kill_count(self) -> int:
        return len(self.kills)


@dataclass
class Clip:
    game: int
    start: float
    end: float
    label: str
    kill_times: list[float]


@dataclass
class ScanResult:
    duration: float
    kda_reads: list[tuple[float, int]]
    banners: list[tuple[float, str]]
    results: list[tuple[float, str]]

    def as_dict(self) -> dict:
        return asdict(self)


def stable_reads(reads: list[tuple[float, int]]) -> list[tuple[float, int]]:
    """Terima nilai hanya bila bacaan seterusnya mengesahkannya (buang hingar OCR)."""
    out = []
    for i, (t, v) in enumerate(reads):
        nxt = reads[i + 1][1] if i + 1 < len(reads) else v
        if v == nxt:
            if not out or out[-1][1] != v:
                out.append((t, v))
    return out


def kills_from_kda(reads: list[tuple[float, int]], max_jump: int = 5):
    """Pulangkan (masa kill sendiri, masa reset kiraan = game baru)."""
    kills: list[float] = []
    resets: list[float] = []
    prev = None
    for t, v in stable_reads(reads):
        if prev is None:
            prev = v
            continue
        if v > prev:
            if v - prev <= max_jump:
                kills.extend([t] * (v - prev))
                prev = v
            # lompatan besar = salah baca; abaikan
        elif v < prev:
            resets.append(t)
            prev = v
    return kills, resets


def dedupe(items: list[tuple[float, str]], gap: float) -> list[tuple[float, str]]:
    out: list[tuple[float, str]] = []
    for t, label in sorted(items):
        if out and out[-1][1] == label and t - out[-1][0] <= gap:
            continue
        out.append((t, label))
    return out


def build_games(scan: ScanResult) -> tuple[list[Game], bool]:
    """Bahagi rakaman kepada game dan letak kill sendiri ke dalamnya.

    Pulangkan (games, kda_ok). kda_ok=False bermaksud kawasan K/D/A tak terbaca,
    jadi semua pengumuman kill dianggap milik sendiri (kurang tepat).
    """
    reads = sorted(scan.kda_reads)
    kda_ok = len(reads) >= 3
    banners = dedupe(scan.banners, 3.0)
    results = dedupe([(t, "END") for t, _ in scan.results], 30.0)
    result_label = {rt: next(r for t, r in sorted(scan.results) if t >= rt) for rt, _ in results}

    if kda_ok:
        kill_ts, resets = kills_from_kda(reads)
        kills = [Kill(t) for t in kill_ts]
        used: set[int] = set()
        for tb, label in banners:
            cands = [i for i, k in enumerate(kills) if tb - 4 <= k.t <= tb + 2]
            if not cands:
                continue
            i = min(cands, key=lambda j: (j in used, abs(kills[j].t - tb)))
            if PRIORITY.index(label) < PRIORITY.index(kills[i].label):
                kills[i].label = label
            used.add(i)
    else:
        resets = []
        kills = [Kill(t, label) for t, label in banners]

    # Sempadan game: skrin VICTORY/DEFEAT, atau kiraan kill reset.
    bounds = sorted([(t + 10, t, "result") for t, _ in results] +
                    [(t - 2, t, "reset") for t in resets])
    segments = []
    start = 0.0
    for end, raw_t, kind in bounds:
        if end > start:
            segments.append((start, min(end, scan.duration), result_label.get(raw_t) if kind == "result" else None))
            start = end
    if start < scan.duration:
        segments.append((start, scan.duration, None))

    games: list[Game] = []
    for s, e, res in segments:
        seg_reads = [t for t, _ in reads if s <= t < e]
        seg_kills = [k for k in kills if s <= k.t < e]
        if not seg_reads and not seg_kills:
            continue
        g_start = s
        if seg_reads:
            g_start = max(s, min(seg_reads) - 5)
        g_end = e
        if res is None and seg_reads:
            g_end = min(e, max(max(seg_reads), max((k.t for k in seg_kills), default=0)) + 5)
        if g_end - g_start < 30 and not seg_kills:
            continue
        games.append(Game(len(games) + 1, g_start, g_end, res, seg_kills))
    return games, kda_ok


def build_clips(games: list[Game], clip_cfg: dict, duration: float) -> list[Clip]:
    enabled = {k for k, v in clip_cfg.get("types", {}).items() if v}
    pre = float(clip_cfg.get("pre_seconds", 8))
    post = float(clip_cfg.get("post_seconds", 3))
    min_len = float(clip_cfg.get("min_length", 4))
    max_len = float(clip_cfg.get("max_length", 60))
    gap = float(clip_cfg.get("merge_gap", 6))

    clips: list[Clip] = []
    for g in games:
        ks = sorted(g.kills, key=lambda k: k.t)
        groups: list[list[Kill]] = []
        for k in ks:
            if groups and k.t - groups[-1][-1].t <= gap:
                groups[-1].append(k)
            else:
                groups.append([k])
        for grp in groups:
            if not any(type_of(k.label) in enabled for k in grp):
                continue
            label = min((k.label for k in grp), key=PRIORITY.index)
            start = max(0.0, grp[0].t - pre)
            end = min(duration, grp[-1].t + post)
            if end - start < min_len:
                end = min(duration, start + min_len)
            if end - start > max_len:
                start = max(0.0, end - max_len)
            clips.append(Clip(g.index, round(start, 2), round(end, 2), label, [k.t for k in grp]))
    return clips
