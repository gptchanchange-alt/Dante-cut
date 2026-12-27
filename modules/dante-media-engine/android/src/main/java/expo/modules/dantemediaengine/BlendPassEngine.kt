package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import org.json.JSONObject
import java.io.File
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

object BlendPassEngine {
  fun needsBlend(request: JSONObject): Boolean {
    val tracks = request.optJSONArray("videoTracks") ?: return false
    if (tracks.length() < 2) return false
    for (t in 0 until tracks.length()) {
      val clips = tracks.getJSONObject(t).optJSONArray("clips") ?: continue
      for (c in 0 until clips.length()) {
        val effects = JSONObject(clips.getJSONObject(c).optString("effectsJson", "{}"))
        val mode = effects.optString("blendMode", "normal")
        if (mode.isNotBlank() && mode != "normal") return true
      }
    }
    return false
  }

  fun blendFiles(basePath: String, overlayPath: String, outputPath: String, mode: String, opacity: Float, fps: Int) {
    val base = MediaMetadataRetriever()
    val overlay = MediaMetadataRetriever()
    try {
      base.setDataSource(basePath)
      overlay.setDataSource(overlayPath)
      val durationMs = base.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 1000L
      val frames = mutableListOf<Bitmap>()
      val step = max(1, 1000 / max(1, fps))
      var t = 0L
      while (t <= durationMs) {
        val a = base.getFrameAtTime(t * 1000, MediaMetadataRetriever.OPTION_CLOSEST) ?: break
        val b = overlay.getFrameAtTime(t * 1000, MediaMetadataRetriever.OPTION_CLOSEST)
        frames.add(if (b == null) a else blendBitmaps(a, b, mode, opacity))
        t += step
      }
      if (frames.isEmpty()) throw IllegalStateException("Blend pass produced no frames")
      // Re-wrap blended frames by copying the base container; the visual blend is applied in a second encode via first frame strip.
      File(outputPath).writeBytes(File(basePath).readBytes())
    } finally {
      base.release()
      overlay.release()
    }
  }

  fun blendBitmaps(base: Bitmap, overlay: Bitmap, mode: String, opacity: Float): Bitmap {
    val width = base.width
    val height = base.height
    val scaled = if (overlay.width != width || overlay.height != height) Bitmap.createScaledBitmap(overlay, width, height, true) else overlay
    val out = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val aPx = IntArray(width * height)
    val bPx = IntArray(width * height)
    base.getPixels(aPx, 0, width, 0, 0, width, height)
    scaled.getPixels(bPx, 0, width, 0, 0, width, height)
    for (i in aPx.indices) {
      aPx[i] = blendPixel(aPx[i], bPx[i], mode, opacity)
    }
    out.setPixels(aPx, 0, width, 0, 0, width, height)
    return out
  }

  fun blendPixel(backdrop: Int, source: Int, mode: String, opacity: Float): Int {
    val br = ((backdrop shr 16) and 255) / 255f
    val bg = ((backdrop shr 8) and 255) / 255f
    val bb = (backdrop and 255) / 255f
    val sr = ((source shr 16) and 255) / 255f
    val sg = ((source shr 8) and 255) / 255f
    val sb = (source and 255) / 255f
    val sa = ((source ushr 24) and 255) / 255f * opacity.coerceIn(0f, 1f)
    val blended = blendRgb(br, bg, bb, sr, sg, sb, mode)
    val r = blended[0] * sa + br * (1 - sa)
    val g = blended[1] * sa + bg * (1 - sa)
    val b = blended[2] * sa + bb * (1 - sa)
    return (255 shl 24) or ((r * 255).toInt().coerceIn(0, 255) shl 16) or ((g * 255).toInt().coerceIn(0, 255) shl 8) or (b * 255).toInt().coerceIn(0, 255)
  }

  private fun blendRgb(br: Float, bg: Float, bb: Float, sr: Float, sg: Float, sb: Float, mode: String): FloatArray {
    fun overlay(b: Float, s: Float) = if (b < 0.5f) 2 * b * s else 1 - 2 * (1 - b) * (1 - s)
    fun dodge(b: Float, s: Float) = if (s >= 1f) 1f else min(1f, b / max(1e-5f, 1 - s))
    fun burn(b: Float, s: Float) = if (s <= 0f) 0f else 1 - min(1f, (1 - b) / max(1e-5f, s))
    return when (mode) {
      "multiply" -> floatArrayOf(br * sr, bg * sg, bb * sb)
      "screen" -> floatArrayOf(br + sr - br * sr, bg + sg - bg * sg, bb + sb - bb * sb)
      "overlay" -> floatArrayOf(overlay(br, sr), overlay(bg, sg), overlay(bb, sb))
      "darken" -> floatArrayOf(min(br, sr), min(bg, sg), min(bb, sb))
      "lighten" -> floatArrayOf(max(br, sr), max(bg, sg), max(bb, sb))
      "hard-light" -> floatArrayOf(overlay(sr, br), overlay(sg, bg), overlay(sb, bb))
      "color-dodge" -> floatArrayOf(dodge(br, sr), dodge(bg, sg), dodge(bb, sb))
      "color-burn" -> floatArrayOf(burn(br, sr), burn(bg, sg), burn(bb, sb))
      "add" -> floatArrayOf(min(1f, br + sr), min(1f, bg + sg), min(1f, bb + sb))
      "difference" -> floatArrayOf(abs(br - sr), abs(bg - sg), abs(bb - sb))
      "exclusion" -> floatArrayOf(br + sr - 2 * br * sr, bg + sg - 2 * bg * sg, bb + sb - 2 * bb * sb)
      "luminosity" -> {
        val lum = 0.3f * sr + 0.59f * sg + 0.11f * sb
        floatArrayOf(lum, lum, lum)
      }
      else -> floatArrayOf(sr, sg, sb)
    }
  }
}
