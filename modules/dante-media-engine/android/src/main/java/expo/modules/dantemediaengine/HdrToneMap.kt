package expo.modules.dantemediaengine

import androidx.media3.transformer.Composition

object HdrToneMap {
  const val MEDIACODEC = "HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_MEDIACODEC"
  const val OPENGL = "HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL"
  const val KEEP = "HDR_MODE_KEEP_HDR"

  fun preferredMode(): Int = Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_MEDIACODEC

  fun fallbackMode(): Int = Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL

  fun keepHdrMode(): Int = Composition.HDR_MODE_KEEP_HDR

  fun modeForProfile(colorProfile: String): Int {
    return if (colorProfile == "hdr10") keepHdrMode() else preferredMode()
  }

  fun modeName(mode: Int): String = when (mode) {
    Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_MEDIACODEC -> MEDIACODEC
    Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL -> OPENGL
    Composition.HDR_MODE_KEEP_HDR -> KEEP
    else -> "HDR_MODE_UNKNOWN"
  }
}
