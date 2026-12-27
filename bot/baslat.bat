@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (py alphatrend_bot.py) else (python alphatrend_bot.py)
pause
