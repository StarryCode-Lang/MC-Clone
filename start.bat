@echo off
cd /d "%~dp0"
echo Building + serving production build at http://localhost:8000  (Ctrl+C to stop)
call npx vite build
call npx vite preview --port 8000
