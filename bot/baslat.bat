@echo off
cd /d "%~dp0"
where py >nul 2>nul && (py alphatrend_bot.py) || (python alphatrend_bot.py)
pause
