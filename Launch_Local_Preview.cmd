@echo off
cd /d "%~dp0"
py -3 launch_preview.py --port 8099
pause
