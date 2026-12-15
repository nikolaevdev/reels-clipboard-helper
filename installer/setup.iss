#define AppName "Reels Clipboard"
#define AppVersion "3.0.0"
[Setup]
AppId={{F1F25B9C-42C9-4496-A7F5-17C8E7A8AD34}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Reels Clipboard contributors
DefaultDirName={localappdata}\Programs\Reels Clipboard
DefaultGroupName={#AppName}
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=ReelsClipboard-Setup-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\reels-clipboard.exe
SetupIconFile=app.ico
CloseApplications=yes
[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"
[Files]
Source: "..\host\target\release\reels-clipboard.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\reels-clipboard.user.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
[Registry]
Root: HKCU; Subkey: "Software\Classes\reelsclipboard"; ValueType: string; ValueName: ""; ValueData: "URL:Reels Clipboard Protocol"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\reelsclipboard"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\reelsclipboard\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\reels-clipboard.exe,0"
Root: HKCU; Subkey: "Software\Classes\reelsclipboard\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\reels-clipboard.exe"" ""%1"""
[Icons]
Name: "{group}\Reels Clipboard"; Filename: "{app}\reels-clipboard.exe"
Name: "{group}\Uninstall Reels Clipboard"; Filename: "{uninstallexe}"
