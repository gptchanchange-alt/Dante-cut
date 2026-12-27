# Build and APK Guide

Dante Cut is an offline-first Android editor built with React Native, Expo, TypeScript, and a custom Kotlin module (`modules/dante-media-engine`). Expo Go cannot load that module. Use a native debug APK or a signed release APK.

## Requirements

- Node.js 22+
- JDK 17
- Android SDK with:
  - platform-tools
  - platforms `android-37.0` or `android-37.2`
  - build-tools `37.0.0`
  - NDK `27.1.12297006`

This cloud environment cannot run an emulator (`/dev/kvm` is unavailable). Runtime export, SAF pickers, and playback need a physical Android device.

## Setup

```bash
npm install
source scripts/android-env.sh
npx expo prebuild --platform android
```

If Gradle cannot find the SDK, create `android/local.properties`:

```
sdk.dir=/opt/android-sdk
```

## Validate

```bash
npm run typecheck
npm test
source scripts/android-env.sh
npx expo prebuild --platform android
cd android && ./gradlew assembleDebug
```

The debug APK is written to:

```
android/app/build/outputs/apk/debug/app-debug.apk
```

Debug builds embed the JavaScript bundle through `plugins/withBundleInDebug.js`, so the APK can be sideloaded without Metro.

## Phone install APK (arm64, standalone)

For a real Android phone, build a release APK that contains only `arm64-v8a` native libraries and the embedded JavaScript bundle. Release builds load that bundle from the APK and do not connect to Metro.

If `DANCUT_STORE_FILE`, `DANCUT_STORE_PASSWORD`, `DANCUT_KEY_ALIAS`, and `DANCUT_KEY_PASSWORD` are unset, Gradle signs the release APK with the debug keystore so it can be sideloaded:

```bash
source scripts/android-env.sh
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The APK is written to:

```
android/app/build/outputs/apk/release/app-release.apk
```

Confirm `assets/index.android.bundle` is inside the APK and that `lib/` contains only `arm64-v8a`. Also confirm the offline icon font is packaged: `Ionicons.ttf` is copied into `res/` (Android may rename it, so match the file size and SHA-256). The launcher and splash must show the Dante Cut film-strip mark rather than the Expo placeholder.

## Signed release APK

1. Create a keystore that you control. Do not commit it.

```bash
keytool -genkeypair -v -keystore dante-cut-release.jks -alias dantecut -keyalg RSA -keysize 2048 -validity 10000
```

2. Point Gradle at the keystore with environment variables or `android/gradle.properties` on the build machine only:

```
DANCUT_STORE_FILE=/absolute/path/dante-cut-release.jks
DANCUT_STORE_PASSWORD=...
DANCUT_KEY_ALIAS=dantecut
DANCUT_KEY_PASSWORD=...
```

3. Add a release signing config in `android/app/build.gradle` that reads those values, then:

```bash
source scripts/android-env.sh
cd android && ./gradlew assembleRelease
```

The unsigned or signed release APK is written under `android/app/build/outputs/apk/release/`.

A release keystore is not stored in this repository. Debug signing is used for `assembleDebug`.

## Inspect the APK

```bash
apkanalyzer files list android/app/build/outputs/apk/debug/app-debug.apk
apkanalyzer dex packages android/app/build/outputs/apk/debug/app-debug.apk
```

Confirm the DEX contains Media3 `Transformer` export classes, `PerformanceEngine`, Dante audio processors, GLSL/LUT effects, SAF/`MediaProbe`, and SQLite.

## Install on a device

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Grant media and microphone permissions when Android asks. Export, Storage Access Framework import, and MediaCodec capability gating can only be fully verified on hardware.
