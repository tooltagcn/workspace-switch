# Custom NSIS hooks for the Windows installer / uninstaller.
#
# electron-builder 24.x's default running-app check calls
# `%SYSTEMROOT%\System32\cmd.exe` and `find.exe` from PATH. On some Windows
# setups those commands fail, so the installer can neither detect nor close the
# running app and ends up stuck on
# "workspace-switch cannot be closed. Please close it manually and click Retry".
#
# Override `customCheckAppRunning` to:
# 1. Use `$SYSDIR` directly (no environment-variable expansion / PATH lookup).
# 2. Close the app gracefully first so SQLite can flush cleanly, then
#    force-kill the whole process tree (main + GPU/renderer helpers).
# 3. Ask for elevation to kill the app if it was started as administrator.
# 4. Only fall back to the Retry/Cancel dialog if the process is truly stuck.

!macro wsFindAppProcess _result
  nsExec::Exec `"$SYSDIR\cmd.exe" /c tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO csv /NH | "$SYSDIR\find.exe" "${APP_EXECUTABLE_FILENAME}"`
  Pop ${_result}
!macroend

!macro customCheckAppRunning
  !insertmacro wsFindAppProcess $R0
  ${If} $R0 == 0
    DetailPrint `Closing running "${PRODUCT_NAME}"...`

    # Graceful close (WM_CLOSE) first.
    nsExec::Exec `"$SYSDIR\taskkill.exe" /im "${APP_EXECUTABLE_FILENAME}"`
    Pop $R0
    Sleep 1000

    StrCpy $R1 0
    StrCpy $R2 1 ; 1 while the app is still running

    ws_app_running_loop:
    !insertmacro wsFindAppProcess $R0
    ${If} $R0 != 0
      StrCpy $R2 0
    ${Else}
      IntOp $R1 $R1 + 1
      ${If} $R1 <= 3
        nsExec::Exec `"$SYSDIR\taskkill.exe" /f /t /im "${APP_EXECUTABLE_FILENAME}"`
        Pop $R0
        Sleep 1000
      ${ElseIf} $R1 == 4
        # The app may be running elevated (e.g. launched as administrator).
        DetailPrint `Requesting elevation to close "${PRODUCT_NAME}"...`
        ExecShell "runas" "$SYSDIR\taskkill.exe" '/f /t /im "${APP_EXECUTABLE_FILENAME}"' SW_HIDE
        Sleep 2000
      ${Else}
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY ws_retry_dialog
        Quit
        ws_retry_dialog:
        StrCpy $R1 3
      ${EndIf}
    ${EndIf}

    ${If} $R2 == 1
      Goto ws_app_running_loop
    ${EndIf}
    DetailPrint `"${PRODUCT_NAME}" closed.`
  ${EndIf}
!macroend
