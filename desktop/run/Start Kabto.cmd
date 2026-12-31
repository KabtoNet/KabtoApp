@echo off
title Kabto
where /q kabto.exe
if not errorlevel 1 (kabto.exe open --folder "%~dp0kabto") else (powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1")
