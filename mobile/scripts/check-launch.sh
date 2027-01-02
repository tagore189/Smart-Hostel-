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
  if [ "${1:-}" = owner ] && [ "$launch" = first ]; then
    python scripts/tap-android.py
  fi
  shown=no
  for attempt in {1..5}; do
    sleep 1
    adb shell uiautomator dump /sdcard/login.xml || continue
    adb exec-out cat /sdcard/login.xml >/tmp/login.xml
    if [ "${1:-}" = owner ]; then
      if grep -q 'Admin Dashboard' /tmp/login.xml && grep -q 'Demo Owner' /tmp/login.xml; then
        echo "$launch owner dashboard visible"
        shown=yes
        break
      fi
      continue
    fi
    if grep -qi 'Welcome back' /tmp/login.xml && grep -qi 'Sign in' /tmp/login.xml; then
      echo "$launch offline sign-in visible after $attempt checks"
      shown=yes
      break
    fi
  done
  if [ "$shown" != yes ]; then
    grep -oE '(text|content-desc)="[^"]+"' /tmp/login.xml | head -25 || true
    adb logcat -b crash -d | head -80
    adb logcat -d | grep -Ei 'ReactNative|smarthostel|hermes|Fatal signal|SoLoader' | tail -320
    exit 1
  fi
done
