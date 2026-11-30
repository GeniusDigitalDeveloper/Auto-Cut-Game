"""Jalankan: python -m app   (buka http://127.0.0.1:8765 secara automatik)."""
import os
import threading
import webbrowser

import uvicorn

PORT = int(os.environ.get("ACG_PORT", "8765"))

if __name__ == "__main__":
    if not os.environ.get("ACG_NO_BROWSER"):
        threading.Timer(1.5, lambda: webbrowser.open(f"http://127.0.0.1:{PORT}")).start()
    print(f"Auto Cut Game jalan di http://127.0.0.1:{PORT}  (tutup tetingkap ini untuk berhenti)")
    uvicorn.run("app.main:app", host="127.0.0.1", port=PORT, log_level="warning")
