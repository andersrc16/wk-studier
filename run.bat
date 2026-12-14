@echo off
python -m http.server
start chrome.exe "http://localhost:8000"