@echo off
setlocal DisableDelayedExpansion
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0..\..\..\..\Cinlan Harness.exe" --expose-internals "%~dp0..\..\..\app.asar\clh\node_modules\@cinlan\clh-desktop-host\lib\cli.js" %*
exit /b %errorlevel%
