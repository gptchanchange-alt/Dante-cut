# Phase 7 + Phase 8 + Phase 9 Report

Effects & Transition Studio, Motion & Keyframe Engine, and Color Studio & Color Management.

## Implemented

- Schema v3 adds `keyframes.curve_json` for cubic Bézier handles. `.dcp` stays schemaVersion 1 and round-trips the extra keyframe field.
- Effects Studio stores an ordered stack on the `effects` table with intensity, parameters, presets, copy/paste, and intensity keyframes.
- Kotlin `DanteNamedGlEffect` / `BaseGlShaderProgram` shaders cover Gaussian blur (separable horizontal + vertical), sharpen, glow/bloom, vignette, film grain, noise, glitch, chromatic aberration, pixelation, barrel/wave distortion, light leak, drop shadow, color effects, beauty/skin smoothing, and directional multi-tap motion blur.
- Motion blur is a velocity/direction multi-tap shader. Optical-flow motion blur is not implemented.
- Transition Studio stores clip-boundary transitions and evaluates fade, dissolve, cross dissolve, wipe, slide, zoom, blur, spin, glitch, and push at the playhead. Preview applies the matching GLSL hook. Two-source dissolve compositing is reserved for the Phase 10 Transformer export path.
- Unified keyframe engine interpolates position, scale, rotation, opacity, volume, speed, and effect/transition parameters with linear, ease-in, ease-out, ease-in-out, and cubic Bézier curves. Preview applies the evaluated transforms and audio volume.
- Color Studio persists primary grade, HSL, RGB curves, 3-way wheels, `.cube` LUT path/intensity, and before/after split on clip `studio_json`.
- `.cube` import uses SAF, parses size and RGB lattice, validates integrity, and applies the LUT in a Kotlin GLSL shader through a 2D atlas.
- Scopes are computed from real sampled frame pixels via `sampleFrameScopesAsync`. Histogram bars are not randomly generated.
- Color management interprets BT.709 / BT.601 / sRGB, works in SDR BT.709, and writes Media3 color metadata. HDR stays gated.

## Honest limits

- This VM has no `/dev/kvm`, emulator, or attached device, so shader output was compiled into the debug APK and not visually verified on hardware.
- Preview dissolve/cross-dissolve currently evaluates timing and applies a single-source GLSL hook. Full two-clip overlap belongs to Phase 10 export.
- Motion blur does not estimate optical flow.
- HDR is BLOCKED/unvalidated until hardware end-to-end testing.

## Verification performed in this environment

- `npx tsc --noEmit` passed with 0 errors.
- Jest: 14 suites, 46 tests, all passed.
- `npx expo prebuild --platform android` completed.
- `./gradlew assembleDebug` completed with `BUILD SUCCESSFUL`.
- Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`
- APK size: 155,989,788 bytes
- APK SHA-256: `e4abbf45a1faf16d8acd45851495ca768b50923f49376fbf6652edb6e4a3774e`
- APK DEX contains `DanteNamedGlEffect`, `ColorGradeGlEffect`, `LutGlEffect`, `TransitionGlEffect`, `DanteEffectChainFactory`, `FrameScopeSampler`, `CubeLutParser`, and `ColorManagement`.
- Device runtime of the shaders, LUT application, and scopes still requires a physical Android device.

## Readiness for Phases 10–13

The shared `DanteEffectChainFactory.exportVideoEffects` hook is ready for the Phase 10 Media3 Transformer export pipeline. Remaining work is export/render, recovery, and final DAS/device verification.
