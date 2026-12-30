; Prep Hub's own installer pages: Welcome, Choose extras, Installing, Finish.
; Automatic updates run silently and never show these or change what the person chose.
!include nsDialogs.nsh
!include LogicLib.nsh

!define LINK_KEY "Software\Classes\nsmqprephub"
!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

; installed for the person signed in, with no question about "all users"
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Prep Hub Setup"
  !define MUI_WELCOMEPAGE_TEXT "This installs Prep Hub on your computer: your own window, reading that works offline, and automatic updates.$\r$\n$\r$\nClick Next to continue."
  !insertmacro skipPageIfUpdated
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customPageAfterChangeDir
  Var WantDesktop
  Var WantMenu
  Var WantLinks
  Var WantStartup
  Var BoxDesktop
  Var BoxMenu
  Var BoxLinks
  Var BoxStartup

  Page custom extrasShow extrasLeave

  Function extrasShow
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "Choose extras" "Pick what you want set up with Prep Hub."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateCheckbox} 14u 8u 90% 12u "Create a &desktop shortcut"
    Pop $BoxDesktop
    ${NSD_CreateCheckbox} 14u 26u 90% 12u "Add Prep Hub to the Start &menu"
    Pop $BoxMenu
    ${NSD_CreateCheckbox} 14u 44u 90% 12u "Open Prep Hub links in the app"
    Pop $BoxLinks
    ${NSD_CreateCheckbox} 14u 62u 90% 12u "Start Prep Hub &when Windows starts"
    Pop $BoxStartup
    ${If} $WantDesktop != "0"
      ${NSD_Check} $BoxDesktop
    ${EndIf}
    ${If} $WantMenu != "0"
      ${NSD_Check} $BoxMenu
    ${EndIf}
    ${If} $WantLinks != "0"
      ${NSD_Check} $BoxLinks
    ${EndIf}
    ${If} $WantStartup == "1"
      ${NSD_Check} $BoxStartup
    ${EndIf}
    nsDialogs::Show
  FunctionEnd

  Function extrasLeave
    ${NSD_GetState} $BoxDesktop $WantDesktop
    ${NSD_GetState} $BoxMenu $WantMenu
    ${NSD_GetState} $BoxLinks $WantLinks
    ${NSD_GetState} $BoxStartup $WantStartup
  FunctionEnd
!macroend

!macro customInstall
  ${IfNot} ${isUpdated}
    ${If} $WantDesktop == "0"
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
    ${EndIf}
    ${If} $WantMenu == "0"
      WinShell::UninstShortcut "$newStartMenuLink"
      Delete "$newStartMenuLink"
      StrCpy $launchLink "$appExe"
    ${EndIf}
    ${If} $WantLinks != "0"
      WriteRegStr HKCU "${LINK_KEY}" "" "URL:Prep Hub"
      WriteRegStr HKCU "${LINK_KEY}" "URL Protocol" ""
      WriteRegStr HKCU "${LINK_KEY}\shell\open\command" "" '"$appExe" "%1"'
    ${Else}
      DeleteRegKey HKCU "${LINK_KEY}"
    ${EndIf}
    ${If} $WantStartup == "1"
      WriteRegStr HKCU "${RUN_KEY}" "PrepHub" '"$appExe" --startup'
    ${Else}
      DeleteRegValue HKCU "${RUN_KEY}" "PrepHub"
    ${EndIf}
  ${EndIf}
!macroend

!macro customFinishPage
  Function StartApp
    ${If} ${isUpdated}
      StrCpy $1 "--updated"
    ${Else}
      StrCpy $1 ""
    ${EndIf}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd
  Function keepNothing
  FunctionEnd
  !define MUI_FINISHPAGE_TITLE "Prep Hub is ready"
  !define MUI_FINISHPAGE_TEXT "To keep it on your taskbar, right-click the Prep Hub icon there and choose $\"Pin to taskbar$\"."
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "Open Prep Hub now"
  !define MUI_FINISHPAGE_RUN_FUNCTION StartApp
  !define MUI_FINISHPAGE_SHOWREADME ""
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "Keep a shortcut on the desktop"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION keepNothing
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW finishShow
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE finishLeave
  !insertmacro MUI_PAGE_FINISH
  ; written after the page, which is what declares its checkbox
  ; the desktop box starts the way the person left it on the extras page
  Function finishShow
    ${If} $WantDesktop == "0"
      ${NSD_Uncheck} $mui.FinishPage.ShowReadme
    ${EndIf}
  FunctionEnd
  Function finishLeave
    ${NSD_GetState} $mui.FinishPage.ShowReadme $0
    ${If} $0 == 1
      CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
    ${Else}
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
    ${EndIf}
  FunctionEnd
!macroend

!macro customUnInstall
  ${IfNot} ${isUpdated}
    DeleteRegValue HKCU "${RUN_KEY}" "PrepHub"
    DeleteRegKey HKCU "${LINK_KEY}"
  ${EndIf}
!macroend
