# Auto Cut Game

Website untuk potong gameplay **Mobile Legends** secara automatik. Buka website, pilih rakaman live (OBS / screen record phone), dan website keluarkan:

- **CLIP SHORT KILL**: klip 9:16 (facecam atas, gameplay bawah) untuk setiap kill **ustaz sendiri**: Solo kill, Double, Triple, Maniac, Savage dan Best moment (First Blood, Shut Down, Legendary, Mega Kill...).
- **YT FULL GAME**: satu video untuk setiap game, hanya game yang ustaz dapat sekurang-kurangnya N kill (0 = semua game).
- **`_CARA KLIP.txt`** + `scan.json`: ringkasan game, kill dan masa.

**Website:** https://geniusdigitaldeveloper.github.io/Auto-Cut-Game/

**App Windows (.exe, auto update):** https://github.com/GeniusDigitalDeveloper/Auto-Cut-Game/releases/latest/download/Auto-Cut-Game-Setup.exe
Pasang sekali; app akan semak dan pasang update sendiri setiap kali versi baru keluar.

Semua proses berlaku **dalam browser** ustaz sendiri (Chrome / Edge). Rakaman **tidak diupload** ke mana-mana. Tiada server, tiada API key, dan percuma.

```
Rakaman Live ──► CLIP MAKER (dalam browser) ──► CLIP SHORT KILL (9:16)
 (OBS / phone)    scan OCR + potong GPU           YT FULL GAME
                                                  _CARA KLIP.txt
```

## Cara guna

Buka website dengan **Google Chrome** atau **Microsoft Edge** di PC/laptop.

### 1. Tala profil (tab **Check**), sekali untuk setiap layout rakaman
1. Pilih profil, contoh `OBS 16:9 + facecam`, `OBS 9:16 vertical` atau `Phone screen record`.
2. Tekan **Pilih rakaman**, kemudian seret slider ke saat ada pengumuman kill (contoh *SAVAGE*).
3. Lukis kotak atas frame untuk setiap bahagian:
   - **K/D/A saya**: nombor kill/death/assist ustaz. Inilah yang buat website tahu kill tu **kill ustaz**, bukan kill kawan.
   - **Banner kill**: tempat tulisan Double Kill / Savage / Maniac muncul.
   - **Victory/Defeat**: tulisan skrin keputusan (penanda game tamat).
   - **Facecam** dan **Gameplay**: untuk susun layout 9:16. Pratonton nampak di sebelah kanan.
4. Tekan **Uji OCR**. Pastikan K/D/A terbaca dengan betul, contoh `8/1/2 → kill = 8`.
5. Tekan **Simpan profil**. Profil disimpan dalam browser tu.

### 2. Potong (tab **Clip Maker**)
1. Drop rakaman, atau klik untuk pilih. Boleh pilih banyak fail sekali gus.
2. Tekan **Pilih folder output** (disyorkan). Hasil terus disimpan ke `<folder>\<nama rakaman>\CLIP SHORT KILL\` dan `YT FULL GAME\`.
   - Kalau tak pilih folder, klip disimpan dalam memori dan boleh dimuat turun dari senarai kerja.
3. Pilih profil, kemudian tanda jenis klip yang nak dibuat.
4. Tekan **Mula potong**. Biarkan tab terbuka; website jaga skrin supaya tak tidur.

Semua video disimpan terus dalam folder output dengan nama berturutan (boleh ubah di **Settings**):
- Video edit / montage / klip: `AUTO CUT 1.mp4`, `AUTO CUT 2.mp4`, ...
- Full game YouTube: `AUTO CUT YOUTUBE 1.mp4`, `AUTO CUT YOUTUBE 2.mp4`, ...

Nota dan data scan disimpan dalam subfolder `_data`.

## Montage (semua kill jadi satu video)
Dalam **Clip Maker**, pilih mod **Montage** (default). Selepas scan, tab **Montage** terbuka:
1. **Bahagian kill**: semua kill disusun ikut masa; buang mana-mana yang ustaz tak nak, ubah berapa saat sebelum/selepas kill.
2. **Lagu**: paste link YouTube (app Windows) atau pilih fail mp3/m4a; atur volume lagu & game, dan saat mula lagu.
3. **Edit & effect**: intro bertajuk, teks kill beranimasi (gaya komik), zoom & gegar bila kill, transisi flash + whoosh, kaunter KILL 3/20, outro Like & Follow, gred warna, sound effect. Format 9:16 atau 16:9, nama channel.
4. **Render & preview**: tengok video penuh (dengan lagu & effect) dahulu, kemudian **Muat turun**, **Simpan ke folder**, atau **Post sekarang / Ikut jadual** ke YouTube & TikTok.

## Autopost YouTube & TikTok (app Windows + Chrome)
Autopost guna akaun yang **dah login dalam Chrome** ustaz, melalui extension **Auto Cut Game**. Tiada email atau password ditaip dalam app, dan tiada API key.

Pasang sekali:
1. Dalam app, tab **Autopost** → **Pasang extension**. Chrome terbuka di `chrome://extensions`. Folder extension ada di `C:\AutoCutGame\chrome-extension`.
2. Hidupkan **Developer mode** → **Load unpacked** → This PC → Local Disk (C:) → AutoCutGame → pilih folder **chrome-extension** → **Select Folder**.
3. Status jadi **Bersambung**. Pilih **akaun YouTube** dari senarai (email yang dah login dalam Chrome). TikTok ikut akaun yang login dalam Chrome.

Lepas tu:
- Pilih apa yang dipost: klip short → YouTube Shorts / TikTok, full game → YouTube.
- Pilih bila jadi public: **Ikut jadual** (hari + slot masa), **Terus**, atau **Private sahaja**, serta masa semak dan templat tajuk/caption.
- Klip yang siap dipotong masuk **Barisan post** dan dipost sendiri. App dan Chrome perlu terbuka.
- Extension update sendiri bila app update.

## Cara website tahu kill ustaz
1. **K/D/A** dibaca dengan OCR (Tesseract.js, dalam browser). Bila nombor kill naik, itu kill ustaz. Bila nombor reset ke 0, itu game baru.
2. **Banner** (Savage, Maniac...) dipadankan dengan kenaikan K/D/A dalam ±4 saat. Banner kawan sepasukan diabaikan sebab K/D/A ustaz tak berubah.
3. **VICTORY / DEFEAT** menandakan game tamat.
4. Kill yang rapat (dalam tempoh "Gabung kill") digabung jadi satu klip, dan labelnya ikut kill paling hebat.

Video dinyahkod dan dikod semula guna **WebCodecs** (GPU) melalui [Mediabunny](https://mediabunny.dev). Full game disalin terus tanpa encode semula, jadi pantas dan kualitinya kekal asal.

## Had
- Perlukan Chrome atau Edge di PC/laptop. Firefox, Safari dan browser phone belum disokong sepenuhnya.
- Link YouTube tak boleh diproses terus (YouTube menyekat browser). Muat turun rakaman dulu, kemudian pilih failnya.

## Hos sendiri (GitHub Pages)
Workflow "Website (GitHub Pages)" menyalin `docs/` ke branch `gh-pages` setiap kali `main` dikemas kini; Pages diterbitkan dari branch itu.

## Update automatik
- **Paparan & logik app** (website dalam exe) dan **extension Chrome**: app semak setiap minit, muat turun versi baru (~100 KB) dan muat semula sendiri dalam beberapa saat, bila tiada video sedang dipotong atau dipost.
- **Teras exe** (jarang berubah): disemak setiap 10 minit melalui GitHub Releases; muat turun hanya bahagian yang berubah, kemudian tanya untuk restart.

## Keluarkan update
Setiap push ke `main` yang mengubah `docs/` atau `desktop/` akan membina exe baru secara automatik
(GitHub Actions → Releases). Website dikemas kini oleh GitHub Pages, dan exe yang dah dipasang akan update sendiri.

## Untuk developer
```bash
node --test tests/*.test.mjs             # ujian logik kill/game/klip
python tests/make_sample.py sample.mp4   # jana video ujian ala-MLBB
python -m http.server -d docs 8080       # jalankan website secara lokal
```
Desktop: `cd desktop && npm install && npm start`.
Struktur: `docs/index.html` + `docs/style.css` (UI), `docs/js/events.js` (logik tulen, diuji),
`docs/js/ocr.js` (OCR), `docs/js/engine.js` (scan + potong video), `docs/js/app.js` (UI).

## Pelan seterusnya
- **YT Auto**: upload ke YouTube, thumbnail auto, dan jadual (hari, slot masa, masa semak sebelum upload).
- Tala pengesanan menggunakan rakaman sebenar ustaz.
