# Dante Cut 1.5.1

**Dante Cut** is a 100% offline-first Android video editor. Projects, media, edits, and exports stay on the device. The app does not require an account, a cloud backend, or a network connection to edit and render.

This repository is the clean source for **Dante Cut 1.5.1**: React Native, Expo, TypeScript, and a custom Kotlin module (`modules/dante-media-engine`) built through the Expo Modules API.

## Key features

- Local SQLite project database with migrations, autosave, and crash-recovery session state
- Project manager with portable `.dcp` / `.dcpz` save, import, backup, and restore
- Media library with Storage Access Framework import, metadata probes, and thumbnails
- Multi-track timeline editing with move, trim, split, undo, and redo
- Media3 preview bound to the timeline playhead, with transforms and text/subtitle overlays
- Video, Photo & Layer, Audio, Text, Subtitle, Effects, Transition, Motion, and Color studios
- Native Media3 Transformer export with device capability gating, queue, progress, cancel, and recovery
- Color tools including curves, HSL, LUT (`.cube`) import, and scopes
- Offline audio tools: waveform cache, beat markers, mixer, noise reduction, and silence cut
- Performance engine for codec hardware flags, adaptive preview height, cache LRU, and thermal/memory snapshots
- Standalone Android APKs that embed the JavaScript bundle and run without Metro

Expo Go cannot load the custom Kotlin module. Install a native debug or release APK.

## Requirements

- Node.js 22+
- JDK 17
- Android SDK with:
  - platform-tools
  - platforms `android-37.0` (API 37)
  - build-tools `37.0.0`
  - NDK `27.1.12297006`

## Local development

```bash
npm ci
npm run typecheck
npm test
```

Start the Expo bundler for UI work:

```bash
npm start
```

Web preview (limited; native media features need the Android APK):

```bash
npm run web
```

## Local Android build

Generate the native Android project (the `android/` folder is produced by Expo prebuild and is not committed):

```bash
source scripts/android-env.sh
npx expo prebuild --platform android
```

If Gradle cannot find the SDK, create `android/local.properties`:

```
sdk.dir=/opt/android-sdk
```

Debug APK (`arm64-v8a` recommended for phones):

```bash
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Debug builds embed the JavaScript bundle, so the APK can be sideloaded without Metro.

Standalone arm64 release APK:

```bash
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

That APK is written to `android/app/build/outputs/apk/release/app-release.apk`. When no release keystore is configured, Gradle signs the release APK with the debug keystore so it can still be sideloaded.

### Signed release APK (local)

Keep the keystore off git. Point Gradle at it with environment variables on the build machine only:

```
DANCUT_STORE_FILE=/absolute/path/dante-cut-release.jks
DANCUT_STORE_PASSWORD=...
DANCUT_KEY_ALIAS=dantecut
DANCUT_KEY_PASSWORD=...
```

Then run `assembleRelease` as above.

## GitHub Actions CI and Releases

Workflow: [`.github/workflows/android-ci.yml`](.github/workflows/android-ci.yml)

Triggers:

- `push` to `main`, `master`, and `v*` tags
- `pull_request`
- manual `workflow_dispatch`

Jobs:

1. **`test`** (`ubuntu-latest`, Node 22): `npm ci`, `npx tsc --noEmit`, `npm test`
2. **`android-apk`** (runs after `test`; Node 22, Java 17, Android SDK): `npm ci`, Expo prebuild, then an `arm64-v8a` APK build
   - If repository secret `DANTE_KEYSTORE_BASE64` is set, CI decodes the keystore and runs `./gradlew assembleRelease`
   - Otherwise CI runs `./gradlew assembleDebug` so the workflow succeeds without secrets
   - The APK is uploaded as a workflow artifact
   - On `v*` tags, the workflow publishes a GitHub Release and attaches the APK
3. **`android-emulator-test`** (runs after `android-apk` on `macos-15` Apple Silicon): boots an API 34 `arm64-v8a` `google_apis` emulator, installs the APK, launches `com.dantecut.app`, taps into the editor, and fails on `FATAL EXCEPTION` or `ANR in com.dantecut.app`. Hosted macOS ARM runners cannot use HVF, so the emulator starts with `-accel off`. Screenshots, UI dumps, and logcat are uploaded as `android-emulator-qc-artifacts`.

### Optional signing secrets

Add these repository secrets only when you want CI to produce a release-signed APK:

| Secret | Purpose |
| --- | --- |
| `DANTE_KEYSTORE_BASE64` | Base64-encoded `.jks` / `.keystore` file |
| `DANTE_KEYSTORE_PASSWORD` | Keystore password |
| `DANTE_KEY_ALIAS` | Key alias |
| `DANTE_KEY_PASSWORD` | Key password |

Encode a keystore locally (do not commit the file or the base64 output):

```bash
base64 -w 0 dante-cut-release.jks > dante-cut-release.jks.b64
```

CI maps those GitHub secrets onto the Gradle signing environment (`DANCUT_STORE_FILE`, `DANCUT_STORE_PASSWORD`, `DANCUT_KEY_ALIAS`, `DANCUT_KEY_PASSWORD`).

To publish a release, push a version tag after CI is green:

```bash
git tag v1.5.1
git push origin v1.5.1
```

## Secrets policy

This repository contains source only. Do not commit:

- `*.jks`, `*.keystore`, `*keystore.properties`
- `.env`, `.env.*`
- APKs, `node_modules/`, `android/build/`, `android/.gradle/`, or `dist-web/`

## Documentation

- `docs/BUILD_AND_APK_GUIDE.md`
- `docs/ARCHITECTURE_AND_SCHEMA.md`
- `docs/FEATURE_REGISTRY_AND_TEST_REPORT.md`
- `docs/DEPENDENCY_AND_LICENSE_REPORT.md`
- `docs/USER_AND_TROUBLESHOOTING_GUIDE.md`

## License

See `LICENSE`. Native and JS dependencies are listed in `docs/DEPENDENCY_AND_LICENSE_REPORT.md`.
