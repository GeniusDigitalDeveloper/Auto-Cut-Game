"""Jana video ujian ala-MLBB (K/D/A, banner kill, VICTORY/DEFEAT, facecam).

    pip install opencv-python-headless numpy imageio-ffmpeg
    python tests/make_sample.py sample.mp4
"""
from __future__ import annotations

import subprocess
import sys

import cv2
import numpy as np

import imageio_ffmpeg

W, H, FPS = 1280, 720, 10
DURATION = 125

# (masa, kill selepas masa itu) — kiraan K/D/A sendiri
KDA = [(0, None), (4, 0), (10, 1), (25, 2), (26.5, 3), (44, 4), (45, 5), (46, 6), (47, 7), (48, 8),
       (60, None), (72, 0), (90, 1), (114, None)]
BANNERS = [(10.3, 10.3 + 1.8, "FIRST BLOOD"), (27, 28.8, "DOUBLE KILL"),
           (35, 36.8, "DOUBLE KILL"),  # kill kawan: K/D/A saya tak berubah -> mesti diabaikan
           (48.2, 50, "SAVAGE"), (90.4, 92.2, "SHUT DOWN")]
RESULTS = [(60, 67, "VICTORY"), (114, 121, "DEFEAT")]

# Kawasan sama dengan profil default "OBS 16:9 + facecam"
KDA_XY = (int(0.81 * W), int(0.04 * H))
BANNER_Y = int(0.27 * H)


def kda_at(t: float):
    v = None
    for ts, k in KDA:
        if t >= ts:
            v = k
    return v


def frame_at(i: int) -> np.ndarray:
    t = i / FPS
    img = np.zeros((H, W, 3), np.uint8)
    img[:] = (40, 70, 30)  # rumput
    for j in range(6):  # "hero" bergerak supaya frame tak statik
        x = int((W / 2) + 400 * np.sin(t * 0.7 + j))
        y = int((H / 2) + 200 * np.cos(t * 0.9 + j * 2))
        cv2.circle(img, (x, y), 22, (60 + 30 * j, 90, 200 - 20 * j), -1)
    cv2.circle(img, (70, 70), 60, (20, 20, 20), -1)  # minimap
    in_result = any(a <= t < b for a, b, _ in RESULTS)
    if in_result:
        img[:] = (25, 15, 10)
        text = next(r for a, b, r in RESULTS if a <= t < b)
        color = (60, 200, 255) if text == "VICTORY" else (80, 80, 230)
        size = cv2.getTextSize(text, cv2.FONT_HERSHEY_DUPLEX, 3, 6)[0]
        cv2.putText(img, text, ((W - size[0]) // 2, int(0.22 * H)), cv2.FONT_HERSHEY_DUPLEX, 3, color, 6)
    else:
        k = kda_at(t)
        if k is not None:
            cv2.putText(img, f"{k}/1/2", KDA_XY, cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)
        for a, b, label in BANNERS:
            if a <= t < b:
                size = cv2.getTextSize(label, cv2.FONT_HERSHEY_DUPLEX, 2, 5)[0]
                cv2.rectangle(img, ((W - size[0]) // 2 - 20, BANNER_Y - size[1] - 20),
                              ((W + size[0]) // 2 + 20, BANNER_Y + 20), (30, 10, 60), -1)
                cv2.putText(img, label, ((W - size[0]) // 2, BANNER_Y), cv2.FONT_HERSHEY_DUPLEX, 2, (40, 200, 255), 5)
    # facecam kanan bawah
    fx, fy = int(0.72 * W), int(0.62 * H)
    cv2.rectangle(img, (fx, fy), (W, H), (90, 60, 50), -1)
    cv2.circle(img, (fx + 180, fy + 140), 70, (150, 180, 230), -1)
    return img


def main(out: str) -> None:
    p = subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y",
                          "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "pipe:0",
                          "-f", "lavfi", "-i", f"sine=frequency=440:duration={DURATION}",
                          "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
                          "-c:a", "aac", out], stdin=subprocess.PIPE)
    assert p.stdin
    for i in range(DURATION * FPS):
        p.stdin.write(frame_at(i).tobytes())
    p.stdin.close()
    p.wait()


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "sample.mp4")
