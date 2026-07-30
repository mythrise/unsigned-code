; Keep uninstall cleanup scoped to directories and registry keys owned by this
; application. In particular, never remove projects from Documents or paths the
; user opened in the application.
!ifndef BUILD_UNINSTALLER
  !include FileFunc.nsh
  !include LogicLib.nsh

  !define UNSIGNED_INSTALL_FOLDER "unassigned"

  Var unsignedInstallPathFromD
  Var unsignedInstallPathIsFinal
  Var unsignedInstallPagePrepared
  Var unsignedInstallIsUpdated

  ; $INSTDIR is a parent here. Append the fixed child exactly once.
  Function unsignedInstallPathAppend
    Push $0
    StrCpy $0 $INSTDIR 1 -1
    ${if} $0 == "\"
      StrCpy $INSTDIR "$INSTDIR${UNSIGNED_INSTALL_FOLDER}"
    ${else}
      StrCpy $INSTDIR "$INSTDIR\${UNSIGNED_INSTALL_FOLDER}"
    ${endif}
    StrCpy $unsignedInstallPathIsFinal "1"
    Pop $0
  FunctionEnd

  ; electron-builder supplies a full app directory for defaults and existing
  ; installs. Show its parent on our directory page.
  Function unsignedInstallPathUseParent
    Push $0
    ${GetParent} "$INSTDIR" $0
    ${if} $0 != ""
      StrCpy $INSTDIR "$0"
    ${endif}
    StrCpy $unsignedInstallPathIsFinal "0"
    Pop $0
  FunctionEnd

  Function unsignedInstallDirectoryPre
    ; Prepare the initial parent once. If Back navigation left a finalized path,
    ; convert it back before showing the page again.
    ${if} $unsignedInstallPagePrepared != "1"
      ${if} $unsignedInstallPathFromD != "1"
        Call unsignedInstallPathUseParent
      ${endif}
      StrCpy $unsignedInstallPagePrepared "1"
    ${elseif} $unsignedInstallPathIsFinal == "1"
      Call unsignedInstallPathUseParent
    ${endif}

    ; Auto-updates skip selection but still normalize to parent\unassigned.
    ${if} $unsignedInstallIsUpdated == "1"
      Call unsignedInstallPathAppend
      Abort
    ${endif}
  FunctionEnd

  Function unsignedInstallDirectoryLeave
    ${if} $unsignedInstallPathIsFinal != "1"
      Call unsignedInstallPathAppend
    ${endif}
  FunctionEnd

  !macro customInit
    StrCpy $unsignedInstallPathFromD "0"
    StrCpy $unsignedInstallPathIsFinal "0"
    StrCpy $unsignedInstallPagePrepared "0"
    StrCpy $unsignedInstallIsUpdated "0"

    ${if} ${isUpdated}
      StrCpy $unsignedInstallIsUpdated "1"
    ${endif}

    ; /D has parent-directory semantics and must remain the final argument.
    !insertmacro GetDParameter $0
    ${if} $0 != ""
      StrCpy $unsignedInstallPathFromD "1"
    ${endif}

    ; Silent installs do not execute directory-page callbacks.
    ${if} ${Silent}
      ${if} $unsignedInstallPathFromD != "1"
        Call unsignedInstallPathUseParent
      ${endif}
      Call unsignedInstallPathAppend
    ${endif}
  !macroend

  !macro customPageAfterChangeDir
    !define MUI_PAGE_CUSTOMFUNCTION_PRE unsignedInstallDirectoryPre
    !define MUI_PAGE_CUSTOMFUNCTION_LEAVE unsignedInstallDirectoryLeave
    !insertmacro MUI_PAGE_DIRECTORY
  !macroend
!endif

!macro customInstall
  ; electron-builder stores the selected directory in its internal install key.
  ; Also expose it on the standard uninstall entry used by Apps & Features and
  ; Control Panel so maintenance tools can locate the installed application.
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; Electron state (cookies, sessions, cache, logs, stores and Crashpad) lives
    ; below the channel-specific app id configured by the main process.
    SetShellVarContext current
    RMDir /r "$APPDATA\${APP_ID}"
    RMDir /r "$LOCALAPPDATA\${APP_ID}"

    ; Clean legacy Electron data locations used before userData was pinned to
    ; APP_ID. These are the same application-owned names electron-builder uses.
    RMDir /r "$APPDATA\${APP_FILENAME}"
    !ifdef APP_PRODUCT_FILENAME
      RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
    !endif
    !ifdef APP_PACKAGE_NAME
      RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
    !endif

    ; electron-updater derives this exact cache directory from package.json's
    ; @unsigned-code/desktop package name (see generated app-update.yml).
    RMDir /r "$LOCALAPPDATA\@unsigned-codedesktop-updater"

    ; The app does not currently persist runtime settings here, but remove the
    ; app-id namespace if a Windows integration creates it in a future release.
    ; The unsigned protocol key is also created at runtime, outside the NSIS
    ; protocol registration that electron-builder removes automatically.
    DeleteRegKey HKCU "Software\${APP_ID}"
    DeleteRegKey HKCU "Software\Classes\unsigned"

    ; Restore the context expected by electron-builder before it removes the
    ; all-users shortcuts and installer/uninstaller registry keys.
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endif}
  ${endif}
!macroend
