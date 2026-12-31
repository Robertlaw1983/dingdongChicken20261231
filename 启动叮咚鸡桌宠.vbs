' DingDongJi desktop pet launcher. Double-click to start; no WorkBuddy needed.
' Safe to copy anywhere: looks beside this script first, then a fixed project path.
Option Explicit
Dim fso, shell, root, electronExe, entry, envVal, procEnv

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

root = fso.GetParentFolderName(WScript.ScriptFullName)
electronExe = root & "\node_modules\electron\dist\electron.exe"
entry = root & "\out\main\index.js"

' Fall back to fixed project path when run from Desktop or elsewhere
If Not fso.FileExists(electronExe) Then
    root = "C:\Users\Administrator\WorkBuddy\2026-11-27-23-26-09\hy-pet"
    electronExe = root & "\node_modules\electron\dist\electron.exe"
    entry = root & "\out\main\index.js"
End If

If Not fso.FileExists(electronExe) Then
    MsgBox "Electron not found: " & electronExe, vbCritical, "DingDongJi Pet"
    WScript.Quit 1
End If
If Not fso.FileExists(entry) Then
    MsgBox "Build output not found: " & entry & vbCrLf & "Please run npm run build in the project first.", vbCritical, "DingDongJi Pet"
    WScript.Quit 1
End If

' Clear env vars inherited from WorkBuddy terminal (prevents Electron degrading to Node)
Set procEnv = shell.Environment("PROCESS")
envVal = shell.ExpandEnvironmentStrings("%NODE_OPTIONS%")
If envVal <> "%NODE_OPTIONS%" Then procEnv("NODE_OPTIONS") = ""
envVal = shell.ExpandEnvironmentStrings("%ELECTRON_RUN_AS_NODE%")
If envVal <> "%ELECTRON_RUN_AS_NODE%" Then procEnv("ELECTRON_RUN_AS_NODE") = ""
envVal = shell.ExpandEnvironmentStrings("%ELECTRON_RENDERER_URL%")
If envVal <> "%ELECTRON_RENDERER_URL%" Then procEnv("ELECTRON_RENDERER_URL") = ""

' Use project dir as working dir so relative asset paths resolve; 0 = hidden window
shell.CurrentDirectory = root
shell.Run """" & electronExe & """ """ & entry & """", 0, False
