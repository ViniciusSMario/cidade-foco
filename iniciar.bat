@echo off
title Cidade InFoco
cd /d "%~dp0"
echo Ligando o Cidade InFoco em modo de teste (leva alguns segundos)...
echo.
echo   Site:         http://localhost:5190
echo   Painel:       http://localhost:5190/admin
echo.
echo Para desligar, aperte Ctrl+C.
echo.
call npm run dev
pause
