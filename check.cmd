@echo off
setlocal
cd /d "%~dp0"
echo Testing the local demo. Wait for PASS / ALL SCENARIOS.
docker compose exec -T monitor python3 -u /app/live/test.py
set "rc=%errorlevel%"
if not "%rc%"=="0" echo Test failed. Check Docker Desktop and run start.cmd.
pause
exit /b %rc%
