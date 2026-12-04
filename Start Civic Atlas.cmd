@echo off
setlocal
cd /d "%~dp0"
set "ATLAS_PY=.venv\Scripts\python.exe"
if not exist "%ATLAS_PY%" (
  where py >nul 2>nul
  if errorlevel 1 (
    python -m venv .venv
  ) else (
    py -3 -m venv .venv
  )
  if errorlevel 1 goto failed
)
"%ATLAS_PY%" -c "import sys; sys.exit(sys.version_info < (3, 11))"
if errorlevel 1 (
  echo Civic Atlas requires Python 3.11 or newer.
  goto failed
)
"%ATLAS_PY%" -c "import openpyxl, xlrd" >nul 2>nul
if errorlevel 1 (
  "%ATLAS_PY%" -m pip install -r requirements.txt
  if errorlevel 1 (
    echo The bundled dataset is available offline. To enable fresh collection later, run:
    echo   "%ATLAS_PY%" -m pip install -r requirements.txt
  )
)
if /i "%~1"=="--private-ai" (
  "%ATLAS_PY%" serve.py --port 8879 --private-ai --open
) else if /i "%~1"=="--mimo" (
  "%ATLAS_PY%" serve.py --port 8879 --mimo --open
) else (
  "%ATLAS_PY%" serve.py --port 8878 --no-ai --open
)
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1

