# DANTE CUT — Phase 1 Architecture Feasibility Report

**Date:** 2026-12-26  
**Scope:** Architecture feasibility and native Android validation only.  
**Verdict:** The hybrid React Native + Expo + TypeScript + Kotlin architecture is feasible in this environment. A real debug APK was generated, and the custom Expo Kotlin module compiled into it. Runtime execution on a device or emulator was **not** possible here.

This report records commands, versions, and build evidence. Features that were not compiled or not executed are marked incomplete.

---

## 1. Architecture feasibility

**Result: feasible.**

The Phase 1 project is a single persistent Expo SDK 58 application:

| Layer | Choice | Evidence |
| --- | --- | --- |
| UI / coordination | React Native 0.88.2 + Expo 58.1.5 + TypeScript 6.0.3 | `package.json`, `npx tsc --noEmit` passed |
| Native bridge | Expo Modules API (DSL, not Modules 2.0 beta) | `modules/dante-media-engine` |
| Native language | Kotlin 2.2.0 | RN `libs.versions.toml`, module `.class` files produced |
| Persistence | `expo-sqlite` 58.0.20 | autolinked; `libexpo-sqlite.so` packaged for 4 ABIs |
| Android build | Expo prebuild + Gradle 9.4.1 + AGP 9.2.1 | `./gradlew assembleDebug` succeeded |

Expo Go cannot load `DanteMediaEngine`. Phase 1 therefore uses the native prebuild workflow, not Expo Go.

A minimal Phase 1 validation screen exists in `App.tsx`. The 20 editor screens were intentionally not built.

---

## 2. Custom Kotlin native modules

**Result: supported and compiled.**

Local module: `modules/dante-media-engine`  
Android package: `expo.modules.dantemediaengine`  
JS name: `DanteMediaEngine`

The module compiles against:

- `android.media.MediaCodecList`
- `android.media.MediaCodec` (`createDecoderByType` / `createEncoderByType`)
- `android.media.MediaExtractor`
- Storage Access Framework: `Intent.ACTION_OPEN_DOCUMENT`, `Intent.ACTION_OPEN_DOCUMENT_TREE`, `DocumentFile`, `ContentResolver.takePersistableUriPermission`
- AndroidX Media3 Transformer 1.11.2
- `ActivityManager.MemoryInfo` and `PowerManager` thermal status

Compile evidence:

- Kotlin outputs exist under `modules/dante-media-engine/android/build/tmp/kotlin-classes/debug/expo/modules/dantemediaengine/`
- `apkanalyzer dex packages` reports `expo.modules.dantemediaengine` with 271 classes / 24,357 bytes of DEX metadata in the final APK
- DEX string search found `MediaCodecList`, `MediaExtractor`, `createDecoderByType`, `android.intent.action.OPEN_DOCUMENT`, `takePersistableUriPermission`, and `pickDocumentsAsync`

The module is a real native probe, not a mock. It does **not** yet implement timeline compositing, export, or DSP. Those belong to later phases.

TypeScript check: `npx tsc --noEmit` passed.  
Unit tests: `npx jest --runInBand` — 2 suites, 5 tests, all passed. Tests cover native source contracts and a mocked SQLite probe. They do not replace on-device instrumentation tests.

---

## 3. Android development build in this environment

**Result: compile/build is possible. On-device or emulator runtime is not available in this VM.**

### Host originally inspected

| Item | Value |
| --- | --- |
| OS | Ubuntu 24.04.5 LTS, Linux 6.12.120+, x86_64 |
| CPU | 4× Intel Xeon, KVM guest |
| RAM | 15 GiB visible |
| Disk | 254G, ~247G free before SDK install; ~242G free after |
| Node / npm / yarn / pnpm | 22.24.0 / 10.9.9 / 1.22.22 / 10.33.4 |
| Preinstalled JDK | OpenJDK 21.0.13 (`JAVA_HOME` unset) |
| Android SDK | not preinstalled (`ANDROID_HOME` empty) |
| Emulator / device | none; `adb devices` empty |
| `/dev/kvm` | missing — this VM has no nested virtualization |

### Installed to make Gradle work

| Item | Value |
| --- | --- |
| JDK used for Android | OpenJDK 17.0.21 (`/usr/lib/jvm/java-17-openjdk-amd64`) |
| Android SDK root | `/opt/android-sdk` |
| Command-line tools | 24.0 (`commandlinetools-linux-17093898_latest.zip`, SHA-1 verified) |
| platform-tools | 37.0.3 |
| platforms | `android-36`, `android-37.0`, `android-37.2` |
| build-tools | 37.0.0; Gradle also auto-installed 36.0.0 |
| NDK | 27.1.12297006 (r27b) |
| CMake | 3.22.1 |
| Gradle wrapper | 9.4.1 |

Notes:

- Expo SDK 58 / RN 0.88 expect JDK 17. JDK 21 was present but not used for the APK build.
- Current SDK packages name API 37 as `platforms;android-37.0`, not `platforms;android-37`. A compatibility symlink `platforms/android-37 -> android-37.0` was created on this VM. CXX5304 warned about that symlink; the build still succeeded.
- `sdkmanager` is deprecated in cmdline-tools 24.0; `android sdk install` was used after the first install.

A development APK can be produced here. Installing and launching it cannot: there is no emulator package, no `/dev/kvm`, and no attached device.

---

## 4. APK generation

**Result: a real debug APK was generated.**

Two successful `assembleDebug` builds were run.

### First build (compile validation)

- Command: `./gradlew assembleDebug --max-workers=2`
- Result: `BUILD SUCCESSFUL in 17m 28s` (wall clock 1049 s)
- APK size then: 153,575,914 bytes
- JS bundle: **not** embedded (standard debug behavior)

### Final build (installable debug APK)

A config plugin, `plugins/withBundleInDebug.js`, sets `debuggableVariants = []` so the debug APK embeds the JS bundle for device sideloading without Metro.

- Command: `npx expo prebuild --platform android` then `./gradlew assembleDebug --max-workers=2`
- Result: `BUILD SUCCESSFUL in 5m 54s` (wall clock 356 s)
- Path: `/agent/repos/tmp-a7219f2b7635e313/android/app/build/outputs/apk/debug/app-debug.apk`
- Size: **154,880,447 bytes** (148 MiB)
- SHA-256: `8cd1494b165c3b549699dfcf345148096f82cb6d08ef9a4726933b45940005fc`
- Application id: `com.dantecut.app`
- versionName `0.1.0`, versionCode `1`
- minSdk 24, targetSdk 36
- ABIs packaged: `armeabi-v7a`, `arm64-v8a`, `x86`, `x86_64`
- Embedded bundle: `assets/index.android.bundle` (1,304,296 bytes)
- Native SQLite: `lib/{abi}/libexpo-sqlite.so`
- Packaged modules confirmed by `apkanalyzer`:
  - `expo.modules.dantemediaengine`
  - `expo.modules.sqlite`
  - `androidx.media3.transformer`

The APK is a local build artifact. `android/` is gitignored by the Expo Continuous Native Generation workflow and is regenerated by prebuild.

**Not claimed:** the APK was not installed or launched. Runtime behavior of MediaCodec, SAF, SQLite, and the validation screen remains unverified on hardware.

---

## 5. Components that require native Kotlin / Android implementation

These cannot be done correctly in JavaScript alone:

| Component | Native implementation |
| --- | --- |
| Video decode / encode | `MediaCodec`, device codec lists via `MediaCodecList`, hardware vs software encoder selection |
| Demux / probe / thumbnails / waveforms | `MediaExtractor`, `MediaMetadataRetriever`, PCM decode for waveforms |
| Timeline compositing and export | AndroidX Media3 Transformer + Effect; OpenGL ES shaders; Vulkan only where a measured path exists |
| Preview playback | Media3 ExoPlayer / CompositionPlayer with a native surface |
| Audio DSP and mixing | `AudioTrack` / Oboe or a dedicated mixer; MediaCodec audio decode; offline render graph |
| SAF media access | `ACTION_OPEN_DOCUMENT`, persistable URI permissions, `DocumentFile` / `ContentResolver` |
| Voice-over recording | `AudioRecord` |
| Thermal / memory monitoring | `PowerManager` thermal status, `ActivityManager.MemoryInfo` |
| Project files on disk | App-private storage plus SAF import/export; SQLite via `expo-sqlite` |
| Optional later: offline ASR | On-device model such as whisper.cpp via JNI |
| Optional later: reverse / stabilize / chroma key / masks | Custom native processors; not provided as complete Media3 primitives |

JS/TypeScript remains the right place for project state, undo/redo, timeline UI, and orchestration.

---

## 6. Offline feasibility and technical caveats

### Genuinely feasible offline on Android

- Project create/open/save, SQLite metadata, `.dcp` JSON/ZIP-style project documents that store edit instructions rather than original media
- SAF import of user video, audio, photos, fonts, and LUTs without uploading files
- Multi-track timeline editing as project data
- Trim, split, crop, rotate, flip, opacity, speed, overlays, text, SRT/VTT import/export
- Hardware-accelerated decode/encode through MediaCodec on devices that expose the needed codecs
- Export via Media3 Transformer for trim/crop/rotate/scale and many SDR effects
- Waveform extraction, thumbnails, fades, volume, pan, mute/solo
- Local settings, autosave, backups on device storage

### Real caveats — do not advertise as complete until tested

| Feature | Caveat |
| --- | --- |
| Offline ASR | Feasible only with a bundled or user-supplied on-device model (for example whisper.cpp, MIT). No cloud speech API. tiny/base models are practical; large models are slow and memory-heavy on mid-range phones. Phase 1 does not include ASR. |
| Offline background removal | Needs an on-device segmentation model. Quality, thermals, and APK/model size are device-dependent. Not in Phase 1. |
| HDR end-to-end | Media3 Transformer can keep HDR on supported Android 13+ devices, but `OverlayShaderProgram` still lacks general HDR overlay support. Mixing HDR video with SDR overlays/text typically forces tone-mapping to SDR. |
| 4K editing on mid-range phones | Preview and export are limited by the device decoder/encoder, RAM, and thermals. Transformer may silently downscale unsupported sizes unless encoder fallback is disabled. Proxy editing is required for reliable 4K. |
| Video stabilization | No universal high-quality Android API. Feasible only with a tested algorithm or vendor support. Do not ship a fake stabilize toggle. |
| Reverse playback | Not a one-line MediaCodec flag. Requires decode-to-frames or a reverse cache; expensive for long clips. |
| Chroma key, masks, blend modes | Need custom OpenGL ES / Media3 `GlEffect` shaders and device testing. |
| Advanced tracking / multicam | Technically possible later; not validated in Phase 1. |
| Background export | Needs a foreground service, wake locks, and thermal backoff. |
| Codec coverage | HEVC/AV1/HDR encode support varies widely by OEM. Always probe `MediaCodecList` at runtime. |
| SAF URIs | Persistable permissions can be revoked if the user moves or deletes the original document. Relink is mandatory. Original user files must never be deleted by the app. |

---

## 7. Recommended maintained dependencies and licenses

| Dependency | Role | License | Notes |
| --- | --- | --- | --- |
| `expo` 58.x | App runtime, Modules API, prebuild | MIT | Current stable line used in Phase 1 |
| `react-native` 0.88.x | UI runtime | MIT | Matches Expo SDK 58 |
| `expo-sqlite` 58.x | Local project database | MIT | Linked and packaged in the Phase 1 APK |
| AndroidX Media3 Transformer / Effect / Common / ExoPlayer 1.11.2 | Decode, preview, effects, export | Apache-2.0 | Maintained Jetpack library; compiled into the Phase 1 APK |
| `androidx.documentfile:documentfile` 1.1.0 | SAF helpers | Apache-2.0 | Used by the Phase 1 module |
| OpenGL ES 2/3 | Custom effects, chroma key, masks | Platform API | Prefer this over a custom Vulkan stack unless profiling requires Vulkan |
| whisper.cpp (later, optional) | Offline ASR | MIT | Only if a local model is actually shipped or user-provided |

**Avoid:**

- `ffmpeg-kit` / `com.arthenica:ffmpeg-kit-*` — retired January 2025; binaries removed from Maven Central. Do not add it.
- Unmaintained React Native video-processing wrappers that still depend on retired FFmpegKit artifacts.
- Cloud transcription, cloud background removal, or any API-key service. Dante Cut is offline-first.

Community FFmpegKit forks exist, but they reintroduce native FFmpeg binary, patent, and maintenance risk. Prefer Media3 + MediaCodec + custom shaders unless a later phase proves a specific format cannot be handled otherwise.

---

## 8. Realistic Phase 2 scope and later phases

Phase 2 should build on this repository without replacing the native module or the APK workflow.

**Phase 2 — project foundation**

1. App shell and navigation for the real screens, starting with Home, Project Manager, Media Library, Editing Workspace, Settings, and DAS.
2. SQLite schema for projects, media references, timeline tracks/clips, and DAS records.
3. Portable `.dcp` project format: edit instructions, media URIs, effects, keyframes, export settings. Do not embed original media by default.
4. SAF import pipeline using the Phase 1 `pickDocumentsAsync` path; persist URI permissions; detect missing media.
5. Project CRUD: create, open, rename, duplicate, delete with confirmation, autosave, manual save.
6. Initial DAS registry that records implemented vs unimplemented capabilities honestly.
7. Keep `npx expo prebuild --platform android` + `./gradlew assembleDebug` as the native validation gate.

**Later phases, in order**

3. Timeline engine with real project mutations, undo/redo, snapping, multi-track data model.  
4. Preview playback and native Media3 composition for trim/transform.  
5. Audio studio: waveforms, mix, fades, voice-over.  
6. Text/subtitles, effects, transitions, color.  
7. Export center, render recovery, project portability.  
8. Device QA on physical phones/tablets, including mid-range 4K proxy behavior.

Do not mark a studio complete because a screen exists. Each feature needs native or data-layer behavior plus tests.

---

## 9. Limitations to resolve before full implementation

1. **No runtime device testing in this cloud VM.** `/dev/kvm` is absent, the emulator package is not installed, and `adb devices` is empty. The generated APK must be installed on a physical Android device (or a future VM with nested virtualization) to verify launch, MediaCodec probing, SAF picker, and SQLite.
2. **Expo Go is insufficient.** Custom Kotlin modules require a development/prebuild APK.
3. **API 37 platform naming.** This SDK uses `android-37.0`. CI images must install that package, not the obsolete `android-37` id.
4. **JDK 17 is required** for the SDK 58 Android toolchain even though JDK 21 is also present.
5. **Debug INTERNET / SYSTEM_ALERT_WINDOW permissions** are present because React Native debug builds include them. They are not a cloud backend. Release packaging should re-audit permissions against the offline-first rule.
6. **`userInterfaceStyle: dark` warned that `expo-system-ui` is not installed.** Add it in Phase 2 when the real shell lands.
7. **Media3 is linked, not yet used for export.** Transformer classloading was compiled in; no clip has been transcoded.
8. **SAF picker code compiled but was not opened on a device.**
9. **4K, HDR, stabilization, reverse, chroma key, offline ASR, and background removal remain unimplemented** and have the caveats in section 6.
10. **First clean Android build is expensive** (~17 minutes here; ~6 minutes incremental). Later phases should keep Gradle caches and avoid unnecessary clean prebuilds.

---

## Reproduction

```bash
npm install
npm run typecheck
npm test
source scripts/android-env.sh
npx expo prebuild --platform android
printf 'sdk.dir=/opt/android-sdk\n' > android/local.properties
cd android && ./gradlew assembleDebug
```

Expected artifact: `android/app/build/outputs/apk/debug/app-debug.apk`.
