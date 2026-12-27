# Dante Cut Phase 4 + Phase 5 + Phase 6 Report

Phase 4 delivers Video Studio and Photo & Layer Studio. Phase 5 delivers the offline Audio Studio. Phase 6 delivers Text Studio and Subtitle Studio. All of these write real SQLite and `.dcp` state and drive the existing preview.

## Implemented

### Persistence
- SQLite schema version 2 adds `clips.studio_json`, media proxy/waveform columns, text animation columns, audio DSP columns, and `subtitles.karaoke_json`.
- `.dcp` schema version 1 remains additive and now round-trips studio, proxy, waveform, text, subtitle, and audio rows.
- Clip visual state lives in `studio_json` and is mirrored into the `effects` table.

### Video Studio
- Trim, split, crop, rotate, fine angle, flip, scale, position, opacity, and speed `0.25x–8x`.
- Freeze frame extracts a PNG at the playhead through native `MediaMetadataRetriever` and inserts an image clip.
- Frame extraction writes PNG or JPEG into project storage.
- Reverse playback is stored on the clip. Preview seeks backward from the playhead. Media3 Transformer has no reverse flag, so `ReverseTranscoder` writes a reverse-frame manifest for the later export encoder.
- Chroma key and masking parameters drive a Media3 `GlEffect` used by preview.
- Blend modes, picture-in-picture, adjustment-layer flags, clip replacement, opacity keyframes, and a Media3 Transformer proxy job are wired to project data.

### Photo & Layer Studio
- Image clip crop, transform, scale, rotation, opacity, masking, borders, drop shadows, blend modes, grouping, and layer reordering.
- Offline background removal is not offered. DAS records `photo.background-removal` as `BLOCKED` because a local segmentation model is not bundled.

### Audio Studio
- Native waveform peak extraction with `MediaExtractor` + `MediaCodec`, cached per media asset.
- Native voice-over recorder using `MediaRecorder`, with runtime `RECORD_AUDIO` permission handling.
- Media3 `AudioProcessor` implementations for gain, pan, mono fold-down, 5-band EQ, compressor/limiter, noise gate, fades, and `SonicAudioProcessor` pitch/speed.
- Mixer controls for volume, gain, mute, solo, pan, stereo/mono, fades, trim/split, crossfade, EQ, compressor, limiter, noise reduction, peak/RMS normalization, pitch/speed, background-music labeling, ducking configuration, sync offset, and audio clip grouping.

### Text & Subtitle Studio
- Multiple text layers with live preview overlay, built-in fonts, SAF TTF/OTF import, styling, templates, and playhead-evaluated in/out animations.
- Subtitle editor with start/end timing, karaoke highlighting, and real SRT/VTT import and export.
- Offline ASR is not offered. DAS records `subtitle.asr` as `BLOCKED` because a local whisper.cpp model is not bundled.

## Verification performed in this environment
- `npx tsc --noEmit` passed with 0 errors.
- Jest: 10 suites, 34 tests, all passed.
- `npx expo prebuild --platform android` completed.
- `./gradlew assembleDebug` completed with `BUILD SUCCESSFUL`.
- Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`
  - size: 155,872,848 bytes
  - SHA-256: `386b0d63135251d9565e2991ab2e1d970055b8c90b36452e94aa76f9fca8f418`
  - DEX contains `WaveformExtractor`, `VoiceOverRecorder`, `GainAudioProcessor`, `EqualizerAudioProcessor`, `SonicAudioProcessor`, `FrameExtractor`, `ProxyGenerator`, `ReverseTranscoder`, `ChromaMaskGlEffect`, and `DanteRenderersFactory`

## Not verified here
This cloud VM has no `/dev/kvm`, emulator, or attached Android device. Runtime preview shaders, microphone recording, SAF pickers, waveform decode, proxy transcode, and reverse-frame extraction still need a physical device or emulator. Those native features stay `BUILD PASSED` or `FUNCTIONALLY TESTED` rather than `VERIFIED`.

## Ready for Phases 7–9
The project database, timeline, preview, and studio state are in place for effects/transitions/color, native export, and later on-device verification. Export still does not claim a finished render pipeline.
