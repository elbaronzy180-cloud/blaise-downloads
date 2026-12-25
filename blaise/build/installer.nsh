; Blaise's own installer screens: Welcome, Choose, Installing, Finish. The main button is always the next step.
!include nsDialogs.nsh
!include LogicLib.nsh

!macro customInstallMode
  ; installs for the person's own account: no question about who it is for, no administrator prompt
  StrCpy $isForceCurrentInstall "1"
!macroend

!ifndef BUILD_UNINSTALLER
Var StartWithWindows
Var StartBox

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Blaise"
  !define MUI_WELCOMEPAGE_TEXT "This will put Blaise on your computer. It takes under a minute.$\r$\n$\r$\nPress Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customPageAfterChangeDir
  Page custom ChoosePage ChoosePageLeave

  Function ChoosePage
    ${if} ${isUpdated}
      Abort
    ${endif}
    !insertmacro MUI_HEADER_TEXT "Choose extras" "Blaise is added to your Start menu."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 24u "Links that start with blaise:// will open in Blaise. A desktop shortcut can be chosen on the last screen."
    Pop $0
    ${NSD_CreateCheckbox} 0 34u 100% 12u "Start Blaise when Windows starts"
    Pop $StartBox
    ${if} $StartWithWindows == ${BST_CHECKED}
      ${NSD_Check} $StartBox
    ${endif}
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Install"
    ${NSD_SetFocus} $0
    nsDialogs::Show
  FunctionEnd

  Function ChoosePageLeave
    ${NSD_GetState} $StartBox $StartWithWindows
  FunctionEnd

  ; the two ticks on the last screen: open Blaise (below, from the template) and a desktop shortcut
  !define MUI_FINISHPAGE_TITLE "Blaise is ready"
  !define MUI_FINISHPAGE_TEXT "Blaise is installed.$\r$\n$\r$\nTo keep it on your taskbar: once it is open, right-click its icon there and choose Pin to taskbar."
  !define MUI_FINISHPAGE_RUN_TEXT "Open Blaise"
  !define MUI_FINISHPAGE_SHOWREADME ""
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "Add a shortcut to the desktop"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcut
  Function DesktopShortcut
    CreateShortCut "$DESKTOP\${PRODUCT_FILENAME}.lnk" "$appExe" "" "$appExe" 0
  FunctionEnd
!macroend

!macro customInstall
  ; an update keeps whatever the person chose before
  ${ifNot} ${isUpdated}
    ${if} $StartWithWindows == ${BST_CHECKED}
      WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Blaise" '"$appExe"'
    ${endif}
  ${endif}
!macroend
!endif

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Blaise"
    Delete "$DESKTOP\${PRODUCT_FILENAME}.lnk"
  ${endif}
!macroend
