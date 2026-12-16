@echo off
cd /d "%~dp0"
docker run --rm --network none --entrypoint grep nightshift-alt:1.0 -q "role == proof" /app/live/start.sh >nul 2>&1 || (
    if exist nightshift-image.tar.gz (
        docker image load -i nightshift-image.tar.gz || goto fail
    ) else (
        docker compose build monitor || goto fail
    )
)
docker run --rm --network none --cap-drop ALL nightshift-alt:1.0 proof
if errorlevel 1 goto fail
pause
exit /b 0
:fail
echo Test failed. Check Docker Desktop.
pause
exit /b 1
