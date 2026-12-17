@echo off
setlocal EnableExtensions EnableDelayedExpansion
set "PYTHONPATH="

set "PROJECT_DIR=%~dp0.."
set "PORT=%TRADINGAGENTS_UI_PORT%"
if "%PORT%"=="" set "PORT=8501"
set "PYTHON_VERSION=%TRADINGAGENTS_UI_PYTHON_VERSION%"
if "%PYTHON_VERSION%"=="" set "PYTHON_VERSION=3.11"
set "URL=http://localhost:%PORT%"
set "LOG_DIR=%LOCALAPPDATA%\TradingAgents UI\Logs"
set "LOG_FILE=%LOG_DIR%\server.log"

if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"

powershell -NoProfile -Command ^
  "$port=%PORT%; if (Test-NetConnection -ComputerName localhost -Port $port -InformationLevel Quiet) { exit 0 } else { exit 1 }" >nul 2>nul

if errorlevel 1 (
  pushd "%PROJECT_DIR%"
  set "PYTHON_CMD="
  set "VENV_PYTHON=%PROJECT_DIR%\.venv\Scripts\python.exe"

  if exist "!VENV_PYTHON!" (
    "!VENV_PYTHON!" -I -c "from importlib.metadata import distribution; distribution('tradingagents-ui'); import fastapi, uvicorn" >nul 2>nul
    if not errorlevel 1 set "PYTHON_CMD=!VENV_PYTHON!"
  )

  if "!PYTHON_CMD!"=="" (
    where python >nul 2>nul
    if not errorlevel 1 (
      python -I -c "from importlib.metadata import distribution; distribution('tradingagents-ui'); import fastapi, uvicorn" >nul 2>nul
      if not errorlevel 1 set "PYTHON_CMD=python"
    )
  )

  if "!PYTHON_CMD!"=="" (
    set "UV_CMD="
    if exist "%USERPROFILE%\.local\bin\uv.exe" set "UV_CMD=%USERPROFILE%\.local\bin\uv.exe"
    if "!UV_CMD!"=="" if exist "%USERPROFILE%\.cargo\bin\uv.exe" set "UV_CMD=%USERPROFILE%\.cargo\bin\uv.exe"
    if "!UV_CMD!"=="" (
      where uv >nul 2>nul
      if not errorlevel 1 set "UV_CMD=uv"
    )

    > "%LOG_FILE%" echo Bootstrapping Python environment with uv.
    if "!UV_CMD!"=="" (
      >> "%LOG_FILE%" echo No installed TradingAgents UI Python environment was found, and uv is not installed.
      >> "%LOG_FILE%" echo Install uv, then launch again:
      >> "%LOG_FILE%" echo   powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 ^| iex"
      popd
      exit /b 1
    )

    >> "%LOG_FILE%" echo   uv: !UV_CMD!
    >> "%LOG_FILE%" echo   Python: %PYTHON_VERSION%
    >> "%LOG_FILE%" echo   venv: %PROJECT_DIR%\.venv
    if not exist "!VENV_PYTHON!" (
      "!UV_CMD!" venv --python "%PYTHON_VERSION%" "%PROJECT_DIR%\.venv" >> "%LOG_FILE%" 2>&1
      if errorlevel 1 (
        popd
        exit /b 1
      )
    )
    "!UV_CMD!" pip install --python "!VENV_PYTHON!" -e "%PROJECT_DIR%" >> "%LOG_FILE%" 2>&1
    if errorlevel 1 (
      popd
      exit /b 1
    )
    "!VENV_PYTHON!" -I -c "from importlib.metadata import distribution; distribution('tradingagents-ui'); import fastapi, uvicorn" >nul 2>nul
    if errorlevel 1 (
      >> "%LOG_FILE%" echo Bootstrapped environment does not contain TradingAgents UI and FastAPI.
      popd
      exit /b 1
    )
    set "PYTHON_CMD=!VENV_PYTHON!"
  )

  if not exist "%PROJECT_DIR%\trade_ui\static\index.html" (
    pushd "%PROJECT_DIR%\frontend"
    call npm ci --no-audit --no-fund >> "%LOG_FILE%" 2>&1
    if errorlevel 1 (
      popd
      popd
      exit /b 1
    )
    call npm run build >> "%LOG_FILE%" 2>&1
    if errorlevel 1 (
      popd
      popd
      exit /b 1
    )
    popd
  )

  start "TradingAgents UI Server" /min cmd /c ""!PYTHON_CMD!" -m trade_ui.cli --port %PORT% >> ""%LOG_FILE%"" 2>&1"
  popd
)

for /l %%i in (1,1,60) do (
  powershell -NoProfile -Command ^
    "try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 '%URL%/health'; if ((ConvertFrom-Json -InputObject $r.Content).status -eq 'ok' -and ($r.Headers['X-TradingAgents-UI'] -eq '1' -or (Invoke-RestMethod -TimeoutSec 1 '%URL%/api/engines').PSObject.Properties.Name -contains 'research_v1')) { exit 0 } } catch {}; exit 1" >nul 2>nul
  if not errorlevel 1 goto open_app
  timeout /t 1 /nobreak >nul
)
>> "%LOG_FILE%" echo TradingAgents UI did not return a valid health response.
exit /b 1

:open_app
start "" "%URL%"
