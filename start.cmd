@echo off
setlocal
cd /d "%~dp0"
if not defined NIGHT_PORT set NIGHT_PORT=8787
docker info >nul 2>&1 || goto stopped
docker compose version || goto failed
if exist "nightshift-image.tar.gz" (
 echo Loading the offline ALT image...
 docker image load -i "nightshift-image.tar.gz" || goto failed
) else (
 echo Building the ALT image. Internet required on first launch.
 docker compose build monitor || goto failed
)
docker compose up -d --no-build || goto failed
docker compose exec -T monitor python3 /app/live/ready.py || goto failed
echo Open http://127.0.0.1:%NIGHT_PORT%
start "" "http://127.0.0.1:%NIGHT_PORT%"
exit /b 0
:stopped
echo Open Docker Desktop, wait until the engine is running, then retry.
pause
exit /b 1
:failed
echo Could not start Night Shift. Check the output above.
docker compose ps -a
docker compose logs --tail 12
pause
exit /b 1
