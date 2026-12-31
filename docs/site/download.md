# Install

You do not have to install anything: the app works in the browser. This is for people who want it in its own window.

## Install from the browser

- **Chrome or Edge on a computer:** open the app and choose Install in the address bar.
- **Safari on a Mac:** File, then Add to Dock.
- **iPhone:** Share, then Add to Home Screen.

This is the simple way. It updates by itself, and your system does not warn you.

## Files for Windows, macOS and Linux

The files are on [the download page](../download.html), with their version. A file can be older than the app in the browser, which always is the newest version.

These files are not signed. Nobody has vouched to Microsoft or Apple for who made them, so your system will warn you, and it is right to. We cannot take that warning away without buying a certificate, and we have not done that yet.

We use the Linux window in our own tests. Nobody on our side has opened the Windows and macOS files yet. If something is different from this page, trust what you see.

## Windows, step by step

You need Windows 10 or 11, 64-bit. You do not need an administrator for the `.exe`.

1. **Download the file** from [the download page](../download.html), not from anywhere else. Your browser may say that few people download it, and ask whether to keep it.
2. **Compare its sum**, as described [below](#check-a-file). If it is not the same, delete the file.
3. **Open the file.** Windows will probably show a blue window, "Windows protected your PC". It says that the publisher is unknown. That is true for this file.
4. **Decide.** If the sum was right and you trust this site, choose More info. The name of the file is there, and a button, Run anyway. If you are not sure, choose Don't run and use the browser: it is the same app.
5. **Follow the installer.** It asks for a folder, and you can leave it as it is. At the end it can put Kabto on the desktop and open it.
6. **Ask your first question.** Kabto says what it needs for that. If you already have Ollama, Jan or LM Studio, it can look for them.

What can be different:

- **There is no button to go on.** Some computers, often those of a company or a school, do not run files without a signature at all. Then use the browser.
- **An antivirus program holds the file or deletes it.** Such programs are careful with a new file that few people have. Use the browser then.
- **"WebView2" is mentioned.** Kabto draws its window with this part of Windows. Most computers have it. If yours does not, the installer gets it from Microsoft, which needs a connection.
- **The installer says that Kabto is running.** Close the window of Kabto first, then go on.

Do not switch off your antivirus program, SmartScreen or any other protection for Kabto. No step here needs it.

## macOS

The first time, macOS refuses to open the app, because Apple does not know who made it. If the sum was right and you trust this site, you can allow this one app in System Settings, under Privacy & Security. Do not switch the check off for all apps.

## Linux

- **`.deb`**, for Ubuntu 22.04 or Debian 12 and later: `sudo apt install ./Kabto-linux-x64.deb`
- **AppImage**, for other systems: allow it to run, with `chmod +x Kabto-linux-x64.AppImage`, then open it.

Linux shows no warning. That proves nothing about the file, so compare the sum.

## In your browser, from your own computer

The [kabto command](command.md) opens the app from a folder on your computer, without any website: `kabto open`.

## Check a file

Compare its SHA-256 sum with the one in `SHA256SUMS.txt` on the release page. The same sum means the file was not changed after we built it. It does not prove who built it: for that, see [below](#where-a-file-was-built).

- **Windows, in PowerShell:** `Get-FileHash .\Kabto-windows-x64-setup.exe`
- **macOS:** `shasum -a 256 Kabto-macos-universal.dmg`
- **Linux:** `sha256sum Kabto-linux-x64.AppImage`

Small and capital letters do not matter.

### Where a file was built

The sum lies beside the file, so somebody who can change one can change the other. GitHub also signs a statement for each file: which repository, which workflow and which commit it was built from. You can check it with [GitHub's own program, gh](https://cli.github.com). It may ask you to sign in to GitHub first.

`gh attestation verify Kabto-linux-x64.AppImage --repo KabtoNet/KabtoApp --signer-workflow KabtoNet/KabtoApp/.github/workflows/release.yml`

Put the name of your file in place of the AppImage.

- **It succeeds:** the file is, to the last byte, one that our release workflow on GitHub built. The answer also names the commit.
- **No statement is found:** the file is not from there, it was changed, or it is from a release made before we had these statements. Compare the sum, and if you are not sure, use the browser.

This does not say that the program is good, or that somebody checked it. It is no certificate for Windows or macOS either: their warnings stay.

## What is different in the window

- **Its chats are its own.** What you wrote in the browser is not there. In Settings, Export everything there, and Load a saved file here.
- **Files you save** go to your Downloads folder. Kabto says the name, and never replaces a file.
- **Links** open in your usual browser.
- **Models:** on Linux the window cannot keep a model itself. Connect Ollama, Jan or LM Studio, or a service online. We do not know yet how it is on Windows and macOS: Models in the app says it.
- **Films** of a game or a 3D scene cannot be made in the window on Linux. Pictures can.
- **Seal:** a wallet cannot work in the window. Save the list there, and record it from the browser that has your wallet.
- **Keys** for online services are forgotten when you close Kabto, as in the browser.

## Updates

The window does not update by itself. Settings shows the version you have, and *Look for an update* asks GitHub whether there is a newer one. Install the new file over the old one. Your chats stay.

## Remove it

Uninstalling takes away the program, but it can leave your chats. To remove those too, choose Delete everything in the settings of Kabto first. Then:

- **Windows:** Settings, Apps, Installed apps, Kabto, Uninstall. The uninstaller also has a box, Delete the application data.
- **macOS:** drag Kabto from Applications to the Bin.
- **Linux:** `sudo apt remove kabto`, or delete the AppImage.
