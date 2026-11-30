@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Auto Cut Game: pasang ===
where py >nul 2>nul && (set PY=py -3) || (set PY=python)
%PY% --version >nul 2>nul || (echo Python belum dipasang. Muat turun Python 3.11/3.12 dari python.org dan tanda "Add to PATH". & pause & exit /b 1)
if not exist .venv %PY% -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
pip install -r requirements.txt || (echo Pemasangan gagal. & pause & exit /b 1)
echo.
echo Siap! Klik dua kali start.bat untuk buka app.
pause
