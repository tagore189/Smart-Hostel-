@echo off
setlocal
cd /d "%~dp0"
set "EXPO_NO_TELEMETRY=1"
set "EXPO_DEBUG="
set "DEBUG="
call npm.cmd ci --no-audit --no-fund
if errorlevel 1 exit /b 1
echo Smart Hostel - Select the new Firebase service account JSON in the file picker.
echo The key will go directly to your linked Expo project for FCM V1.
call npm.cmd exec --yes --package=eas-cli@28.5.0 -- node connect-push.cjs
if errorlevel 1 exit /b 1
echo Starting the signed Android preview on Expo.
call npx.cmd --yes eas-cli@28.5.0 build --platform android --profile preview
exit /b %errorlevel%
