; Uninstalling removes the app's local data too (sign-in, session list, settings, scratch folders).
; A silent upgrade runs the old uninstaller with --updated: that must keep everything.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$PROFILE\.manybots-app"
    RMDir /r "$TEMP\manybots"
  ${endIf}
!macroend
