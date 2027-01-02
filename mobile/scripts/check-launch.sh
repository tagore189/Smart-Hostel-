#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
app=com.tagore189.smarthostel.preview
adb install SmartHostel-Preview.apk
adb shell svc wifi disable
adb shell svc data disable
adb shell input keyevent 82
adb logcat -c
for launch in first restart; do
  adb shell am force-stop "$app"
  adb shell am start -W -n "$app/.MainActivity"
  shown=no
  for attempt in {1..5}; do
    sleep 1
    adb shell uiautomator dump /sdcard/login.xml || continue
    adb exec-out cat /sdcard/login.xml >/tmp/login.xml
    if grep -qi 'Welcome back' /tmp/login.xml && grep -qi 'Sign in' /tmp/login.xml; then
      echo "$launch offline sign-in visible after $attempt checks"
      shown=yes
      break
    fi
  done
  if [ "$shown" != yes ]; then
    head -c 1300 /tmp/login.xml || true
    adb logcat -b crash -d | head -80
    adb logcat -d | grep -Ei 'ReactNative|smarthostel|hermes|Fatal signal|SoLoader' | tail -70
    exit 1
  fi
done
