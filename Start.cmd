@echo off
setlocal
cd /d "%~dp0"
where npm >nul 2>nul || (echo Install Node.js 24 first. & pause & exit /b 1)
where uv >nul 2>nul || (echo Install uv first. & pause & exit /b 1)
if not exist node_modules\.bin\vite.cmd call npm ci --no-fund --no-audit
if not exist node_modules\.bin\vite.cmd goto error
uv sync --frozen --python 3.12 --no-dev || goto error
call npm run build -- --mode localai || goto error
.venv\Scripts\python.exe -m backend.main
if errorlevel 1 goto error
exit /b 0
:error
echo Startup failed. See README.md for troubleshooting.
pause
exit /b 1
