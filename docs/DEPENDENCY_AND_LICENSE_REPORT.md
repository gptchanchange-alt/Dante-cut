# Dependency and License Report

Licenses below were read from installed package metadata (`package-lock.json` / `node_modules/*/package.json`) and from the Android artifacts used by `modules/dante-media-engine`.

## JavaScript application dependencies

| Package | Version | License |
| --- | --- | --- |
| expo | 58.1.5 | MIT |
| @expo/vector-icons | 15.1.1 | MIT |
| expo-file-system | 58.0.18 | MIT |
| expo-font | 58.0.12 | MIT |
| expo-sqlite | 58.0.20 | MIT |
| expo-status-bar | 58.0.6 | MIT |
| expo-system-ui | 58.0.7 | MIT |
| react | 19.3.0 | MIT |
| react-native | 0.88.2 | MIT |

## JavaScript development dependencies

| Package | Version | License |
| --- | --- | --- |
| @types/better-sqlite3 | 9.6.x | MIT |
| @types/jest | 30.0.0 | MIT |
| @types/node | 26.6.x | MIT |
| @types/react | 19.3.x | MIT |
| better-sqlite3 | 13.2.0 | MIT |
| jest | 30.5.2 | MIT |
| jest-expo | 58.0.18 | MIT |
| typescript | 6.0.3 | Apache-2.0 |

## Android / native dependencies

| Artifact | Version | License |
| --- | --- | --- |
| androidx.media3:media3-common | 1.11.2 | Apache-2.0 |
| androidx.media3:media3-effect | 1.11.2 | Apache-2.0 |
| androidx.media3:media3-transformer | 1.11.2 | Apache-2.0 |
| androidx.media3:media3-exoplayer | 1.11.2 | Apache-2.0 |
| androidx.media3:media3-ui | 1.11.2 | Apache-2.0 |
| androidx.media3:media3-muxer | 1.11.2 (transitive) | Apache-2.0 |
| androidx.documentfile:documentfile | 1.1.0 | Apache-2.0 |
| expo-modules-core | provided by Expo SDK 58 | MIT |
| Android SQLite / MediaCodec / SAF / StatFs / ActivityManager / PowerManager | platform APIs | Android SDK |

## Project license

Dante Cut application source in this repository is MIT, matching the root `LICENSE` file.

## Notes

- No cloud SDKs, analytics, or network clients are required at runtime.
- Offline ASR and background-removal models are not bundled, so those features stay BLOCKED instead of adding unlicensed model weights.
- HDR remains gated; the export path tone-maps to SDR.
- Vendored gl-transitions shaders in `modules/dante-media-engine/android/src/main/assets/transitions` keep their MIT or BSD headers. Extra-sampler transitions such as DisplacementMap and LumaWipe are excluded.
- Blend-mode formulas follow the W3C Compositing and Blending Level 1 specification, with jamieowen/glsl-blend (MIT) as a formula reference.
- GIF export uses an in-repo GIF89a encoder. AndroidX Media3 stays on 1.11.2 (Apache-2.0).
- Existing offline auto features keep ML Kit selfie segmentation and Vosk; those entries stay unlabeled as AI.
