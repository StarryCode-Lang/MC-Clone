@echo off
cd /d "%~dp0"
echo Serving at http://localhost:8000  (Ctrl+C to stop)
python -m http.server 8000
