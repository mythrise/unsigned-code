; Keep uninstall cleanup scoped to directories and registry keys owned by this
; application. In particular, never remove projects from Documents or paths the
; user opened in the application.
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
