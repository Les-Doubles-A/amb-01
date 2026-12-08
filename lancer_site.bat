@echo off
cd /d "%~dp0"
echo Iniciando servidor optimizado de AMB 01 en http://localhost:4173 ...
start "" "http://localhost:4173"
python server.py 4173
