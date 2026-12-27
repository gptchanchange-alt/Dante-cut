#!/usr/bin/env bash
# Real-device style QC against a booted Android emulator.
# Usage: scripts/android-emulator-qc.sh <apk-path> [output-dir]
set -euo pipefail

APK_PATH="${1:-dist-apk/dante-cut-1.6.0-x86_64.apk}"
OUT_DIR="${2:-android-emulator-qc}"
PKG="com.dantecut.app"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

mkdir -p "$OUT_DIR"
cd "$OUT_DIR"

dump_logcat() {
  adb logcat -d > logcat.txt || true
}

fail_with_artifacts() {
  echo "$1" >&2
  dump_logcat
  if [[ -f logcat.txt ]]; then
    echo "----- logcat crash/ANR excerpt -----" >&2
    grep -nE "FATAL EXCEPTION|ANR in ${PKG}|AndroidRuntime" logcat.txt | head -80 >&2 || true
  fi
  exit 1
}

assert_alive() {
  local stage="$1"
  local pid
  pid="$(adb shell pidof "$PKG" | tr -d '\r' || true)"
  echo "pidof ${PKG} (${stage}): '${pid}'"
  if [[ -z "$pid" ]]; then
    fail_with_artifacts "App process is not running at stage: ${stage}"
  fi
}

capture_screen() {
  local name="$1"
  adb shell screencap -p "/sdcard/${name}"
  adb pull "/sdcard/${name}" "${name}" >/dev/null
}

dump_ui() {
  local remote="$1"
  local local_name="$2"
  local attempt
  for attempt in 1 2 3 4 5; do
    adb shell uiautomator dump "$remote" >/dev/null 2>&1 || true
    if adb pull "$remote" "$local_name" >/dev/null 2>&1 && [[ -s "$local_name" ]]; then
      return 0
    fi
    sleep 1
  done
  return 1
}

picker_visible() {
  local xml="$1"
  [[ -f "$xml" ]] && grep -qiE "DocumentsUI|com.android.documentsui|com.google.android.documentsui|File Manager|Buka dari|Open from|No items" "$xml"
}

dismiss_picker_until_editor() {
  local attempt
  for attempt in $(seq 1 8); do
    dismiss_system_ui
    dump_ui "/sdcard/after-home-tap.xml" "after-home-tap.xml" || true
    if picker_visible "after-home-tap.xml"; then
      echo "SAF picker detected; sending BACK so the editor can open (attempt ${attempt})"
      adb shell input keyevent 4
      sleep 2
      continue
    fi
    if python3 "$ROOT_DIR/scripts/find-ui-tap.py" "after-home-tap.xml" "Ekspor" "Putar" "Teks" >/dev/null; then
      echo "Editor UI ready after picker dismissal"
      return 0
    fi
    sleep 2
  done
  return 1
}

dismiss_system_ui() {
  python3 - "$ROOT_DIR/scripts/find-ui-tap.py" <<'PY' || true
import subprocess, sys, tempfile, os
finder = sys.argv[1]
labels = [
    "Wait", "Allow", "ALLOW", "While using the app", "Izinkan", "Saat aplikasi digunakan",
    "OK", "Got it", "Continue",
]
for _ in range(4):
    subprocess.run(["adb", "shell", "uiautomator", "dump", "/sdcard/sys.xml"], check=False, stdout=subprocess.DEVNULL)
    local = "sys.xml"
    subprocess.run(["adb", "pull", "/sdcard/sys.xml", local], check=False, stdout=subprocess.DEVNULL)
    if not os.path.exists(local):
        break
    tapped = False
    for label in labels:
        result = subprocess.run(["python3", finder, "--exact", local, label], capture_output=True, text=True)
        if result.returncode == 0:
            x, y, *_ = result.stdout.strip().split()
            subprocess.run(["adb", "shell", "input", "tap", x, y], check=False)
            tapped = True
            break
    if not tapped:
        break
PY
}

tap_from_xml() {
  local xml="$1"
  shift
  local match
  if ! match="$(python3 "$ROOT_DIR/scripts/find-ui-tap.py" "$xml" "$@")"; then
    return 1
  fi
  local x y label
  read -r x y label <<<"$match"
  echo "Tapping '${label}' at ${x},${y}"
  adb shell input tap "$x" "$y"
}

echo "Waiting for emulator..."
adb wait-for-device
adb shell getprop sys.boot_completed | grep -q 1

if [[ ! -f "$ROOT_DIR/$APK_PATH" && ! -f "$APK_PATH" ]]; then
  fail_with_artifacts "APK not found: $APK_PATH"
fi
if [[ -f "$ROOT_DIR/$APK_PATH" ]]; then
  APK_PATH="$ROOT_DIR/$APK_PATH"
fi

echo "Installing $APK_PATH"
adb install -r "$APK_PATH"
adb shell pm grant "$PKG" android.permission.RECORD_AUDIO >/dev/null 2>&1 || true
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true

wait_for_home_ui() {
  local attempt
  for attempt in $(seq 1 30); do
    dismiss_system_ui
    dump_ui "/sdcard/home.xml" "home.xml" || true
    if picker_visible "home.xml"; then
      echo "Media picker was open before the home check; sending BACK"
      adb shell input keyevent 4
      sleep 2
      continue
    fi
    if python3 "$ROOT_DIR/scripts/find-ui-tap.py" "home.xml" "Dante Cut" "+ Video Baru" "+ Proyek Baru" "Proyek Baru" "Mulai proyek kosong" >/dev/null; then
      echo "Home UI ready after attempt ${attempt}"
      return 0
    fi
    echo "Waiting for home UI (attempt ${attempt}/30)..."
    sleep 3
  done
  return 1
}

adb logcat -c
adb shell am force-stop "$PKG" >/dev/null 2>&1 || true
launched=0
for attempt in 1 2 3 4 5; do
  adb shell am start -W -n "${PKG}/.MainActivity" >/dev/null || true
  sleep 3
  if adb shell pidof "$PKG" | tr -d '\r' | grep -q '[0-9]'; then
    launched=1
    echo "Launched $PKG on attempt ${attempt}"
    break
  fi
  echo "Launch attempt ${attempt} did not leave ${PKG} running; retrying"
done
if [[ "$launched" != "1" ]]; then
  fail_with_artifacts "Could not launch ${PKG}"
fi
echo "Launched $PKG, waiting for boot..."
sleep 8
dismiss_system_ui
assert_alive "home"
if ! wait_for_home_ui; then
  capture_screen "android-home.png"
  fail_with_artifacts "Home screen UI did not become ready"
fi
capture_screen "android-home.png"
dump_ui "/sdcard/home.xml" "home.xml"

if ! tap_from_xml "home.xml" "Demo Pantai Senja" "+ Video Baru" "+ Proyek Baru" "Proyek Baru" "Mulai proyek kosong"; then
  fail_with_artifacts "Could not find Demo Pantai Senja, + Video Baru, or Mulai proyek kosong on the home screen"
fi

sleep 3
# + Video Baru opens the Storage Access Framework picker. Cancel it so the
# newly created project still opens in the editor.
if ! dismiss_picker_until_editor; then
  capture_screen "android-editor.png"
  fail_with_artifacts "Editor did not open after dismissing the media picker"
fi

dismiss_system_ui
assert_alive "editor"
capture_screen "android-editor.png"
dump_ui "/sdcard/editor.xml" "editor.xml"
if picker_visible "editor.xml"; then
  fail_with_artifacts "Editor screenshot still shows the media picker"
fi

if tap_from_xml "editor.xml" "Putar" "Play" "Rasio" "Teks"; then
  sleep 3
  assert_alive "editor-action"
else
  fail_with_artifacts "Could not find Putar, Play, Rasio, or Teks in the editor"
fi
capture_screen "android-editor-action.png"

dump_logcat
echo "----- crash/ANR scan -----"
if ! python3 - "$PKG" <<'PY'
import sys
pkg = sys.argv[1]
lines = open("logcat.txt", errors="replace").read().splitlines()
hits = []
for index, line in enumerate(lines):
    if f"ANR in {pkg}" in line:
        hits.append(line)
        continue
    if "FATAL EXCEPTION" not in line:
        continue
    window = "\n".join(lines[index:index + 12])
    if f"Process: {pkg}" in window:
        hits.append(window)
if hits:
    print("Crash or ANR detected in logcat for", pkg)
    print("\n\n".join(hits))
    sys.exit(1)
print("No FATAL EXCEPTION or ANR for", pkg)
PY
then
  echo "----- matching logcat context -----" >&2
  grep -nE -A 20 "FATAL EXCEPTION|ANR in ${PKG}" logcat.txt >&2 || true
  exit 1
fi

echo "Emulator QC passed: app stayed alive and logcat has no FATAL EXCEPTION / ANR for ${PKG}"
ls -lh android-home.png android-editor.png android-editor-action.png home.xml editor.xml logcat.txt
