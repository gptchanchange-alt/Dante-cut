# User and Troubleshooting Guide

Dante Cut is an offline Android editor. Projects, media references, and exports stay on the device.

## First run

1. Install the debug or release APK.
2. Open **Projects** and create a project with resolution and frame rate.
3. Open **Media** and import video, audio, photos, fonts, or LUTs through the Android Storage Access Framework.
4. Open **Editor** to place clips, then use **Studio** for video, audio, text, effects, transitions, motion, and color.
5. Open **Export** to choose a social or custom preset and start a native Media3 render.

## Editing

- Timeline: move, trim, split, add tracks, undo/redo.
- Missing media is marked on the project. Relink points at a new file and does not delete the original.
- Autosave interval is in **Settings**.

## Export

Export Center only offers resolutions, codecs, and frame rates that `MediaCodecList` reports for the device.

- Containers: MP4. MOV is hidden because the Media3/Android muxer writes MPEG-4.
- Social presets: YouTube, YouTube Shorts, TikTok, Instagram Reels, Instagram Feed.
- Custom presets store width, height, fps, bitrates, aspect, and codec in SQLite.
- Before render, Dante Cut estimates output size and checks free space with `StatFs`.
- Progress is live. Cancel stops Transformer and deletes the temporary output.

If export fails, open **Recovery**. Retry restarts from the beginning. Media3 Transformer cannot resume a partial MP4. Project edits stay intact.

## Portability

- **Export .dcp** writes editing instructions and media references.
- **Export .dcpz** writes a ZIP with a SHA-256 manifest. Turn on media copies only when you want originals duplicated into the archive.
- Import validates checksums and schema. If media is missing, relink it. Import extracts into app storage and does not overwrite your original files.

## Performance

Settings can:

- Show hardware vs software codecs and CPU fallback
- Choose a lower preview height when memory is low or thermal status is severe
- Evict thumbnail, waveform, and proxy caches over the configured byte limit
- Save and restore crash-recovery session state

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| APK opens then native features fail | Expo Go cannot load `dante-media-engine`. Install the compiled APK. |
| Import picker does nothing | Grant storage/media access and retry SAF. |
| Export button errors on codec/resolution | The device encoder does not support that combination. Pick a lower resolution or H.264. |
| Export fails immediately | Free storage, confirm clips have readable media URIs, and retry from Recovery. |
| Export stops mid-way | Open Recovery, delete the partial file by retrying, and export again from the beginning. |
| `.dcpz` import fails | The archive is corrupt or from a newer schema. Re-export from the source device. |
| Preview is soft | Low memory or thermal throttling lowered preview height. This does not change export resolution. |
| Microphone recording fails | Grant `RECORD_AUDIO`. |
| DAS readiness is below 100% | Readiness counts only VERIFIED features. Native runtime items stay BUILD PASSED until a physical device test passes. |

## What still needs a physical device

This project can compile an APK in CI/cloud without `/dev/kvm`. The following still need hardware:

- MediaCodec encode of a real timeline
- SAF pickers and persistable URI grants
- Thermal and low-memory preview adaptation
- Playback of exported MP4 files
- Microphone voice-over
