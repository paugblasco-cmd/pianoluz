@echo off
title PianoLuz
cd /d "%~dp0"
echo Iniciando PianoLuz en http://localhost:8000 ...
echo (Cierra esta ventana para apagar el servidor)
where python >nul 2>nul && (start "" http://localhost:8000/index.html & python -m http.server 8000 & goto :eof)
where py >nul 2>nul && (start "" http://localhost:8000/index.html & py -m http.server 8000 & goto :eof)
where npx >nul 2>nul && (start "" http://localhost:8000/index.html & npx --yes http-server -p 8000 -c-1 & goto :eof)
echo No se encontro Python ni Node: abro la app directamente.
start "" index.html
