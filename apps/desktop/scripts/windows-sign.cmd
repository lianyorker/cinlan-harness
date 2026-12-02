@echo off
setlocal DisableDelayedExpansion
set "signTool=%CLH_DESKTOP_WINDOWS_SIGNTOOL%"
set "certificateFile=%CLH_DESKTOP_WINDOWS_CER_FILE%"
set "tokenPin=%CLH_DESKTOP_WINDOWS_TOKEN_PIN%"
set "keyContainer=%CLH_DESKTOP_WINDOWS_KEY_CONTAINER%"
set "targetFile=%CLH_DESKTOP_WINDOWS_SIGN_TARGET%"
set "appendSignature="
if "%CLH_DESKTOP_WINDOWS_SIGN_APPEND%"=="1" set "appendSignature=/as"
set "CLH_DESKTOP_WINDOWS_SIGNTOOL="
set "CLH_DESKTOP_WINDOWS_CER_FILE="
set "CLH_DESKTOP_WINDOWS_TOKEN_PIN="
set "CLH_DESKTOP_WINDOWS_KEY_CONTAINER="
set "CLH_DESKTOP_WINDOWS_SIGN_TARGET="
set "CLH_DESKTOP_WINDOWS_SIGN_APPEND="
set "signTool=" & set "certificateFile=" & set "tokenPin=" & set "keyContainer=" & set "targetFile=" & set "appendSignature=" & "%signTool%" sign /v /fd sha256 /f "%certificateFile%" /kc "[{{%tokenPin%}}]=%keyContainer%" /csp "eToken Base Cryptographic Provider" %appendSignature% "%targetFile%"
exit /b %errorlevel%
