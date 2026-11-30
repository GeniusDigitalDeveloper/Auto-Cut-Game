from app.events import ScanResult, build_clips, build_games, kills_from_kda
from app.ocr import match_announcement, match_result, parse_kills

CLIP = {"types": {k: True for k in ("solo", "double", "triple", "maniac", "savage", "best")},
        "pre_seconds": 8, "post_seconds": 3, "min_length": 4, "max_length": 60, "merge_gap": 6}


def test_ocr_matching_tolerates_typos():
    assert match_announcement("SAVAGGE") == "SAVAGE"
    assert match_announcement("D0UBLEKILL".replace("0", "O")) == "DOUBLE KILL"
    assert match_announcement("TRIPLEKIL") == "TRIPLE KILL"
    assert match_announcement("SHUTDOWN") == "SHUT DOWN"
    assert match_announcement("GOLD") is None
    assert match_result("VICTORY") == "VICTORY"
    assert match_result("DEFEATT") == "DEFEAT"
    assert parse_kills([("5/2/7", 0.9)]) == 5
    assert parse_kills([("ab", 0.9)]) is None


def test_kda_noise_and_reset():
    reads = [(0, 0), (1, 0), (5, 1), (6, 1), (7, 7), (8, 1), (9, 3), (10, 3), (20, 0), (21, 0)]
    kills, resets = kills_from_kda(reads)
    assert kills == [5, 9, 9]          # 7 (salah baca sekali) diabaikan
    assert resets == [20]


def test_games_and_clips_only_my_kills():
    reads = [(t, 0) for t in range(5, 10)] + [(10, 1), (11, 1), (25, 2), (25.5, 2), (26, 3), (27, 3), (40, 3), (55, 3)]
    reads += [(t, 0) for t in range(75, 80)] + [(90, 1), (91, 1), (100, 1)]
    scan = ScanResult(120, reads,
                      banners=[(10.5, "FIRST BLOOD"), (26.5, "DOUBLE KILL"), (35, "MANIAC"), (90.5, "SHUT DOWN")],
                      results=[(60, "VICTORY"), (63, "VICTORY"), (110, "DEFEAT")])
    games, kda_ok = build_games(scan)
    assert kda_ok
    assert [g.kill_count for g in games] == [3, 1]
    assert [g.result for g in games] == ["VICTORY", "DEFEAT"]
    clips = build_clips(games, CLIP, 120)
    assert [c.label for c in clips] == ["FIRST BLOOD", "DOUBLE KILL", "SHUT DOWN"]  # MANIAC kawan diabaikan
    assert clips[1].start == 25 - 8 and clips[1].end == 26 + 3


def test_type_filter():
    scan = ScanResult(60, [(t, 0) for t in range(5)] + [(10, 1), (11, 1), (30, 2), (31, 2)],
                      banners=[(30.5, "SAVAGE")], results=[])
    games, _ = build_games(scan)
    cfg = {**CLIP, "types": {**CLIP["types"], "solo": False}}
    assert [c.label for c in build_clips(games, cfg, 60)] == ["SAVAGE"]
