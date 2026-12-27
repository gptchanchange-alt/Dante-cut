# Feature Registry and Test Report

This report is honest. Release readiness is `VERIFIED / planned`. UI screens alone never increase readiness. Native runtime features stay below VERIFIED until a physical Android device test passes.

## DAS summary

| Metric | Count |
| --- | --- |
| Planned features | 176 |
| VERIFIED | 134 |
| FUNCTIONALLY TESTED | 20 |
| BUILD PASSED | 16 |
| CODE COMPLETE | 1 |
| IN PROGRESS | 1 |
| NOT STARTED | 1 |
| BLOCKED | 3 |
| Honest readiness | 76.1% |

Blocked:

- `subtitle.asr` — offline ASR needs a local whisper.cpp model that is not bundled
- `photo.background-removal` — offline segmentation model is not bundled
- `color.hdr` — HDR stays gated; preview and export use SDR BT.709

Not started:

- `video.stabilize` — no stabilization pipeline is implemented

In progress:

- `timeline.nested` — nested sequences are not a complete editor workflow

## Phase 10–13 registry notes

| Feature | Status | Why |
| --- | --- | --- |
| `export.capabilities` | VERIFIED | Jest covers MediaCodec-style gating for resolution, codec, fps, and container |
| `export.presets` | VERIFIED | Social and custom preset math is Jest-tested |
| `export.queue` | VERIFIED | Job lifecycle, progress, cancel, and retry are Jest-tested |
| `export.recovery` | VERIFIED | Failure, storage-full, retry-from-beginning, and temp cleanup are Jest-tested |
| `export.center` | FUNCTIONALLY TESTED | Screen is wired to native export; device encode is unverified |
| `export.render` | BUILD PASSED | Media3 Transformer classes are in the debug APK; hardware encode is unverified |
| `portability.dcpz` | VERIFIED | Pack, SHA-256 verify, import, and migration helpers are Jest-tested |
| `performance.preview` | VERIFIED | Adaptive preview height selection is Jest-tested |
| `performance.cache` | VERIFIED | LRU eviction helpers are Jest-tested |
| `performance.engine` | BUILD PASSED | Native PerformanceEngine is in the APK; thermal/memory runtime is unverified |
| `offline.local` | VERIFIED | Source scan found no required network calls |
| `das.checkers` / `das.bugs` / `das.checklist` | VERIFIED | DAS engine coverage passed in Jest |

## Test results

- `npx tsc --noEmit`: 0 errors
- Jest: 15 suites, 73 tests, all passed
- Section 23 cases 1–25: all passed in `src/release/__tests__/section23.test.ts`

Section 23 coverage:

1. Create a project
2. Save a project
3. Close and reopen a project
4. Import a video
5. Import audio
6. Import an image
7. Move a timeline clip
8. Trim a clip
9. Split a clip
10. Undo and redo
11. Add multiple tracks
12. Add text
13. Add subtitles
14. Apply an effect
15. Apply a transition
16. Adjust audio
17. Apply color correction
18. Save and restore project
19. Export job lifecycle, capability gating, Media3 request payload, and error handling
20. Exported video record and metadata handling
21. Offline operation / zero required network calls
22. Low storage detection and graceful handling
23. Missing media detection and relink
24. Failed export recovery and temp cleanup
25. Project portability package, checksum verify, import, and migration

Export tests cover job lifecycle and payload construction. They do not encode a real MP4 on this VM.

## Build results

- `npx expo prebuild --platform android`: succeeded
- `./gradlew assembleDebug`: `BUILD SUCCESSFUL`
- APK: `android/app/build/outputs/apk/debug/app-debug.apk`
- Size: 156,094,144 bytes
- SHA-256: `a27ac00d9d4d55d7c0132193368a5e28c82933a0f6c00dddec6dfa5fbacbabcd`

`apkanalyzer` confirmed DEX/classes for:

- `androidx.media3.transformer.Transformer`
- `expo.modules.dantemediaengine.ExportEngine`
- `expo.modules.dantemediaengine.PerformanceEngine`
- `expo.modules.dantemediaengine.GainAudioProcessor` and `DanteAudioProcessorFactory`
- `LutGlEffect`, `ColorGradeGlEffect`, `DanteNamedGlEffect`, `ChromaMaskGlEffect`
- `SafAccess`, `MediaMetadataProbe`
- `expo.modules.sqlite.SQLiteModule` and `libexpo-sqlite.so`

## Known limitations

- This environment has no `/dev/kvm`, emulator, or attached device.
- Real MediaCodec export, SAF pickers, thermal throttling, and playback of exported files still need a physical Android device.
- Media3 Transformer cannot resume a partial output file. Retry restarts from the beginning.
- MOV is not offered. Media3/Android muxers write MPEG-4/MP4.
- Export keyframes and transitions are sampled at clip start. Time-varying shader animation across the whole clip is not implemented.
- Two-clip overlap compositing for dissolve is still limited by the single-sequence effect hook; multi-track sequences are exported as separate Media3 sequences.
- Offline ASR, background removal, HDR, and video stabilization are not shipped as fake controls.
