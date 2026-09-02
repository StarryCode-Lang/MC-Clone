@echo off
cd /d "%~dp0"
echo Dev server (HMR) at http://localhost:8765  (Ctrl+C to stop)
npx vite --port 8765 --strictPort
