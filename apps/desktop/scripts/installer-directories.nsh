!include "LogicLib.nsh"

Var clhFinalDirectory
Var clhNewDirectory
Var clhOldDirectory
Var clhOldMoved
Var clhNewMoved
Var clhDirectoryError
Var clhDirectorySource
Var clhDirectoryDestination
Var clhRestoreError
Var clhDirectoryLogDirectory
Var clhRecoveryStopped

; MoveFileEx preserves the destination and exposes the Windows error before rollback changes it.
; Open files inside a directory can make its rename return access denied (5).
!macro clhDirectoryOperation SOURCE DESTINATION RESULT PHASE
  Push $0
  Push $1
  Push $2
  StrCpy $0 0
  ${Do}
    ${If} "${DESTINATION}" == ""
      System::Call 'kernel32::RemoveDirectoryW(w "${SOURCE}") i.r1 ?e'
    ${Else}
      System::Call 'kernel32::MoveFileExW(w "${SOURCE}", w "${DESTINATION}", i 0) i.r1 ?e'
    ${EndIf}
    Pop ${RESULT}
    ${If} "${DESTINATION}" == ""
      ${If} ${RESULT} == 2
      ${OrIf} ${RESULT} == 3
        StrCpy $1 1
      ${EndIf}
    ${EndIf}
    ${If} $1 != 0
      StrCpy ${RESULT} 0
      ${ExitDo}
    ${EndIf}
    ClearErrors
    FileOpen $2 "$PLUGINSDIR\directory-operations.log" a
    ${IfNot} ${Errors}
      FileSeek $2 0 END
      FileWrite $2 "${PHASE}: Windows error: ${RESULT}$\r$\n"
      FileClose $2
    ${EndIf}
    ${If} ${RESULT} != 5
    ${AndIf} ${RESULT} != 32
    ${AndIf} ${RESULT} != 33
      ${ExitDo}
    ${EndIf}
    IntOp $0 $0 + 1
    ${If} $0 >= 10
      ${ExitDo}
    ${EndIf}
    IntOp $1 $0 * 250
    Sleep $1
  ${Loop}
  Pop $2
  Pop $1
  Pop $0
!macroend

!macro clhReportDirectoryFailure
  ${If} $clhRestoreError != 0
    StrCpy $clhRecoveryStopped "1"
  ${EndIf}
  !ifmacrodef customInstallerDirectoryFailed
    !insertmacro customInstallerDirectoryFailed
  !else
    DetailPrint "Directory operation failed ($clhDirectoryError): $clhDirectorySource -> $clhDirectoryDestination; restore error: $clhRestoreError"
  !endif
!macroend

!macro clhExtractPayload FILE
  !ifmacrodef customInstallerExtract
    !insertmacro customInstallerExtract "${FILE}"
  !else
    nsExec::ExecToStack '"$PLUGINSDIR\clh-7za.exe" x -y -bd -bb0 "-o$INSTDIR" "${FILE}"'
    Pop $R0
    Pop $R1
  !endif
  ${If} $R0 != 0
    DetailPrint $R1
    Call clhRollbackDirectories
    !ifmacrodef customInstallerExtractFailed
      !insertmacro customInstallerExtractFailed "${FILE}"
    !else
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(decompressionFailed)" /SD IDOK
    !endif
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend

!macro clhStageApplication
  !ifdef CLH_INSTALLER_LOG_DIR
    ; electron-builder defines the cache name after including our function bodies, before this section expands.
    StrCpy $clhDirectoryLogDirectory "${CLH_INSTALLER_LOG_DIR}"
  !endif
  StrCpy $clhFinalDirectory $INSTDIR
  System::Call 'ole32::CoCreateGuid(g .r0) i .r1'
  ${If} $1 != 0
    SetErrorLevel 2
    Quit
  ${EndIf}
  StrCpy $clhNewDirectory "$INSTDIR.new-$0"
  StrCpy $clhOldDirectory "$INSTDIR.old-$0"
  StrCpy $clhOldMoved ""
  StrCpy $clhNewMoved ""
  StrCpy $clhDirectoryError 0
  StrCpy $clhRestoreError 0
  StrCpy $clhRecoveryStopped ""
  ClearErrors
  CreateDirectory $clhNewDirectory
  ${If} ${Errors}
    SetErrorLevel 2
    Quit
  ${EndIf}
  File /oname=$PLUGINSDIR\clh-7za.exe "${CLH_SEVENZIP_PATH}"
  StrCpy $INSTDIR $clhNewDirectory
  SetOutPath $INSTDIR
  !insertmacro installApplicationFiles
  !ifdef CLH_SEVENZIP_LICENSE_DIR
    File /oname=7zip-installer-LICENSE.txt "${CLH_SEVENZIP_LICENSE_DIR}\LICENSE.txt"
    File /oname=7zip-installer-COPYING.txt "${CLH_SEVENZIP_LICENSE_DIR}\COPYING"
  !endif
  !ifdef UNINSTALLER_ICON
    File /oname=uninstallerIcon.ico "${UNINSTALLER_ICON}"
  !endif
  StrCpy $INSTDIR $clhFinalDirectory
  SetOutPath $PLUGINSDIR
!macroend

Function .onGUIEnd
  Call clhCleanupDirectories
FunctionEnd

Function clhCleanupDirectories
  ${If} $clhRecoveryStopped == "1"
    Return
  ${EndIf}
  ${If} $clhFinalDirectory != ""
    Call clhRollbackDirectories
  ${EndIf}
FunctionEnd

; Only directories created or renamed by this installer are removed during rollback.
Function clhRollbackDirectories
  SetOutPath $PLUGINSDIR
  ${If} $clhNewMoved == "1"
    RMDir /r "\\?\$clhFinalDirectory"
    StrCpy $clhNewMoved ""
  ${EndIf}
  ${If} $clhOldMoved == "1"
    !insertmacro clhDirectoryOperation "$clhOldDirectory" "$clhFinalDirectory" $clhRestoreError "restore"
    ${If} $clhRestoreError != 0
      ; Leave the complete backup in place if another process prevents restoration.
      DetailPrint $clhOldDirectory
      RMDir /r "\\?\$clhNewDirectory"
      Return
    ${EndIf}
    StrCpy $clhOldMoved ""
  ${EndIf}
  ${If} $clhNewDirectory != ""
    RMDir /r "\\?\$clhNewDirectory"
  ${EndIf}
  StrCpy $INSTDIR $clhFinalDirectory
FunctionEnd

Function clhPromoteDirectories
  !ifmacrodef InstallerPublishStage
    !insertmacro InstallerPublishStage 2
  !endif
  ; SetOutPath opens a directory handle; release it before either rename.
  SetOutPath $PLUGINSDIR
  ClearErrors
  ${If} ${FileExists} "$clhFinalDirectory\*.*"
    StrCpy $clhDirectorySource $clhFinalDirectory
    StrCpy $clhDirectoryDestination $clhOldDirectory
    !insertmacro clhDirectoryOperation "$clhDirectorySource" "$clhDirectoryDestination" $clhDirectoryError "backup"
    ${If} $clhDirectoryError != 0
      Call clhRollbackDirectories
      !insertmacro clhReportDirectoryFailure
      SetErrors
      Return
    ${EndIf}
    StrCpy $clhOldMoved "1"
  ${Else}
    ; NSIS can create the destination before the install section starts.
    StrCpy $clhDirectorySource $clhFinalDirectory
    StrCpy $clhDirectoryDestination ""
    !insertmacro clhDirectoryOperation "$clhDirectorySource" "" $clhDirectoryError "remove-empty"
    ${If} $clhDirectoryError != 0
      Call clhRollbackDirectories
      !insertmacro clhReportDirectoryFailure
      SetErrors
      Return
    ${EndIf}
  ${EndIf}
  ClearErrors
  StrCpy $clhDirectorySource $clhNewDirectory
  StrCpy $clhDirectoryDestination $clhFinalDirectory
  !insertmacro clhDirectoryOperation "$clhDirectorySource" "$clhDirectoryDestination" $clhDirectoryError "promote"
  ${If} $clhDirectoryError != 0
    Call clhRollbackDirectories
    !insertmacro clhReportDirectoryFailure
    SetErrors
    Return
  ${EndIf}
  StrCpy $clhNewMoved "1"
  SetOutPath $clhFinalDirectory
  !ifmacrodef InstallerPublishStage
    !insertmacro InstallerPublishStage 3
  !endif
  ClearErrors
FunctionEnd

!macro clhFinishDirectories
  StrCpy $clhNewMoved ""
  ${If} $clhOldMoved == "1"
    RMDir /r "\\?\$clhOldDirectory"
    StrCpy $clhOldMoved ""
  ${EndIf}
!macroend
