# Auto Cut Game

App Windows untuk potong gameplay **Mobile Legends** secara automatik. Masukkan rakaman live berjam-jam (atau link YouTube), dan app akan keluarkan:

- **CLIP SHORT KILL**: klip 9:16 (facecam atas, gameplay bawah) untuk setiap kill **ustaz sendiri**: Solo kill, Double, Triple, Maniac, Savage dan Best moment (First Blood, Shut Down, Legendary, Mega Kill...).
- **YT FULL GAME**: satu video untuk setiap game, hanya game yang ustaz dapat sekurang-kurangnya N kill (0 = semua game).
- **`_CARA KLIP.txt`** + `scan.json`: ringkasan game, kill dan masa.

Semua jalan **offline** atas PC ustaz. Tiada API key dan tiada servis berbayar.

```
Rakaman Live ──► CLIP MAKER ──► CLIP SHORT KILL (9:16)
 (OBS / phone /      scan OCR        YT FULL GAME
  link YouTube)                     _CARA KLIP.txt
```

## Pasang (sekali sahaja)

1. Pasang **Python 3.11 atau 3.12** dari python.org. Masa pasang, tanda **"Add python.exe to PATH"**.
2. Klik dua kali **`install.bat`**. Dia pasang semua bahan termasuk ffmpeg dan enjin OCR, jadi tak perlu pasang ffmpeg berasingan.
3. Klik dua kali **`start.bat`**. App akan terbuka dalam browser di `http://127.0.0.1:8765`.

## Cara guna

### 1. Tala profil (tab **Check**), sekali untuk setiap layout rakaman
1. Pilih profil, contoh `OBS 16:9 + facecam`, `OBS 9:16 vertical` atau `Phone screen record`.
2. Browse satu rakaman, tekan **Muat**, kemudian seret slider ke saat ada pengumuman kill (contoh *SAVAGE*).
3. Lukis kotak atas frame untuk setiap bahagian:
   - **K/D/A saya**: nombor kill/death/assist ustaz sendiri. Inilah yang buat app tahu kill tu **kill ustaz**, bukan kill kawan.
   - **Banner kill**: tempat tulisan Double Kill / Savage / Maniac muncul.
   - **Victory/Defeat**: tulisan skrin keputusan (penanda game tamat).
   - **Facecam** dan **Gameplay**: untuk susun layout 9:16. Pratonton nampak di sebelah kanan.
4. Tekan **Uji OCR**. Pastikan K/D/A terbaca dengan betul, contoh `8/1/2 → kill = 8`.
5. Tekan **Simpan profil**.

### 2. Potong (tab **Clip Maker**)
1. Drop/Browse rakaman, atau paste link YouTube Live.
2. Pilih profil, kemudian tanda jenis klip yang nak dibuat.
3. Tekan **Mula potong**. Ustaz boleh tinggal; app akan potong sendiri.
4. Hasil keluar di `Videos\Auto Cut Game\<nama rakaman>\`. Boleh juga tengok dalam tab **History**.

Nama fail ikut masa sebenar rakaman (diambil dari nama fail OBS), contoh:
`2026-11-09 19-40-30 SAVAGE - Game 1.mp4`

## Settings
- **Kadar scan**: 2 frame/saat ialah keseimbangan terbaik. Pilih 1 untuk laju, 3 untuk paling teliti.
- **Encoder**: pilih NVIDIA / Intel / AMD kalau ada GPU supaya potong lebih laju. Kalau GPU gagal, app guna CPU secara automatik.

## Cara app tahu kill ustaz
1. **K/D/A** dibaca dengan OCR offline (RapidOCR). Bila nombor kill naik, itu kill ustaz. Bila nombor reset ke 0, itu game baru.
2. **Banner** (Savage, Maniac...) dipadankan dengan kenaikan K/D/A dalam ±4 saat. Banner kawan sepasukan diabaikan sebab K/D/A ustaz tak berubah.
3. **VICTORY / DEFEAT** menandakan game tamat.
4. Kill yang rapat (dalam tempoh "Gabung kill") digabung jadi satu klip, dan labelnya ikut kill paling hebat.

Kalau kotak K/D/A tak ditala atau tak terbaca, app anggap semua banner kill milik ustaz dan beri amaran.

## Untuk developer
```bash
pip install -r requirements.txt pytest
python -m pytest -q                     # ujian logik
python -m tests.make_sample sample.mp4  # jana video ujian ala-MLBB
python -m app                           # jalankan server
```
Struktur: `app/` (server FastAPI, scanner, OCR, logik event, ffmpeg), `web/` (UI), `tests/`.

## Pelan seterusnya
- **YT Auto**: auto upload ke YouTube Studio melalui browser yang dah login (tanpa API key), thumbnail auto, dan jadual (hari, slot masa, masa semak sebelum upload).
- Tala pengesanan menggunakan rakaman sebenar ustaz.
