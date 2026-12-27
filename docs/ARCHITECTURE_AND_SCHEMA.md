# Architecture and Schema

## Project structure

```
App.tsx
src/app/                 session, navigation, app state
src/db/                  SQLite schema, migrations, Node and Expo clients
src/projects/            project manager and .dcp persistence
src/media/               media library
src/timeline/            multi-track timeline engine and undo/redo
src/preview/             timeline-synchronized preview evaluation
src/studio/              studio persistence
src/effects/ src/transitions/ src/motion/ src/color/
src/export/              capability gating, Media3 request builder, job lifecycle
src/portability/         .dcpz ZIP pack/unpack and checksums
src/performance/         preview height, LRU cache, crash-state helpers
src/das/                 feature registry, readiness, checkers
src/screens/             workspace screens
modules/dante-media-engine/
  android/...            Kotlin Expo module
  src/                   TypeScript native bindings
```

The Android UI is React Native. Media probing, SAF, preview, audio processors, GLSL effects, Transformer export, `.dcpz` binary archives, StatFs storage checks, and the performance engine live in Kotlin.

## Native Kotlin modules

`DanteMediaEngineModule` exposes:

- MediaCodecList catalog and lifecycle probes
- MediaExtractor / MediaMetadataRetriever probing
- Storage Access Framework pick, persist, read, write, and binary copy
- Waveform, thumbnail, frame, proxy, and reverse-manifest hooks
- Media3 ExoPlayer preview with the shared effect chain
- Media3 Transformer export (`ExportEngine`)
- Device export capability gating (`ExportCapabilities`)
- StatFs storage snapshots (`StorageProbe`)
- `.dcpz` pack/unpack (`DcpzArchive`)
- Performance report, cache LRU eviction, and crash-state files (`PerformanceEngine`)

Export builds a Media3 `Composition` from per-track `EditedMediaItemSequence` lists, including gaps, trim, speed, `DanteEffectChainFactory.exportVideoEffects`, the Dante `AudioProcessor` chain, and `OverlayEffect`/`TextOverlay` text and subtitles.

Media3 Transformer `resume()` is not used. Failed or cancelled exports restart from the beginning.

## SQLite schema

Schema version: **4**

Required tables (20):

1. `projects`
2. `sequences`
3. `tracks`
4. `clips`
5. `media_assets`
6. `effects`
7. `keyframes`
8. `transitions`
9. `text_layers`
10. `subtitles`
11. `audio_settings`
12. `export_presets`
13. `render_jobs`
14. `render_checkpoints`
15. `project_versions`
16. `audit_features`
17. `audit_tests`
18. `audit_results`
19. `bug_reports`
20. `app_settings`

`timeline_markers` and `schema_migrations` are also created. Foreign keys are enabled.

### Migration v4

- `export_presets.audio_bitrate`, `aspect`, `social_preset`
- `render_jobs.error_code`, `restart_policy` defaulting to `restart-from-beginning`

## `.dcp` project format

`.dcp` is JSON with `format: "dante-cut-project"` and `schemaVersion: 1`. It stores project metadata, sequences, tracks, clips, media references, effects, keyframes, transitions, text, subtitles, audio settings, export presets, fonts, LUTs, and markers. Original media files are referenced by URI and are not overwritten.

## `.dcpz` archive format

`.dcpz` is a ZIP archive:

- `manifest.json` with `format: "dante-cut-package"`, schema version, app schema version, include-media flag, and SHA-256 plus byte size for every packed file
- `project.dcp`
- `references.json` for effects, transitions, fonts, LUTs, and media URIs
- `fonts/` and `luts/` references or copies
- optional `media/` copies when the user asks to include media

Import validates the manifest format, schema compatibility, and checksums, extracts into app storage, detects missing assets, and guides relinking. User originals are never overwritten.
