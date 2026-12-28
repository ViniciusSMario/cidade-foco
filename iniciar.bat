@echo off
title Cidade InFoco
cd /d "%~dp0"
echo Ligando o Cidade InFoco em modo de teste (leva cerca de 30 segundos)...
echo.
echo   Site:         http://localhost:5190
echo   Painel:       http://localhost:5190/admin
echo   Emuladores:   http://localhost:4040
echo.
echo Para desligar e guardar os dados, aperte Ctrl+C e espere terminar.
echo.
call npm run dev
pause
