package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

object MotionTracker {
  fun track(
    context: Context,
    uriString: String,
    startUs: Long,
    durationUs: Long,
    boxX: Double,
    boxY: Double,
    boxW: Double,
    boxH: Double,
    sampleFps: Int = 10,
    searchWindow: Int = 18,
    confidenceThreshold: Double = 0.42
  ): String {
    val retriever = MediaMetadataRetriever()
    try {
      setDataSource(context, retriever, uriString)
      val step = 1_000_000L / sampleFps.coerceIn(4, 15)
      val endUs = startUs + durationUs.coerceAtLeast(step)
      var time = startUs
      var template: FloatArray? = null
      var templateW = 0
      var templateH = 0
      var originX = 0
      var originY = 0
      var lastX = boxX
      var lastY = boxY
      val samples = JSONArray()
      while (time <= endUs) {
        val frame = decodeLuma(retriever, time) ?: break
        if (template == null) {
          templateW = max(6, (boxW * frame.width).toInt())
          templateH = max(6, (boxH * frame.height).toInt())
          originX = (boxX * frame.width).toInt().coerceIn(0, max(0, frame.width - templateW))
          originY = (boxY * frame.height).toInt().coerceIn(0, max(0, frame.height - templateH))
          template = extractPatch(frame, originX, originY, templateW, templateH)
          lastX = (originX + templateW / 2.0) / frame.width
          lastY = (originY + templateH / 2.0) / frame.height
          samples.put(sampleJson(time, lastX, lastY, 1.0))
        } else {
          val found = search(frame, template, templateW, templateH, originX, originY, searchWindow)
          val confidence = found.confidence
          if (confidence >= confidenceThreshold) {
            originX = found.x
            originY = found.y
            lastX = (originX + templateW / 2.0) / frame.width
            lastY = (originY + templateH / 2.0) / frame.height
          }
          samples.put(sampleJson(time, lastX, lastY, confidence))
        }
        time += step
      }
      return JSONObject()
        .put("samples", samples)
        .put("count", samples.length())
        .put("message", "Pelacakan objek offline selesai.")
        .toString()
    } finally {
      retriever.release()
    }
  }

  private data class LumaFrame(val width: Int, val height: Int, val luma: FloatArray)
  private data class Match(val x: Int, val y: Int, val confidence: Double)

  private fun sampleJson(timeUs: Long, x: Double, y: Double, confidence: Double): JSONObject {
    return JSONObject().put("timeUs", timeUs).put("x", x).put("y", y).put("confidence", confidence)
  }

  private fun decodeLuma(retriever: MediaMetadataRetriever, timeUs: Long): LumaFrame? {
    val bitmap = retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST) ?: return null
    val scaled = Bitmap.createScaledBitmap(bitmap, 160, max(90, (160f * bitmap.height / max(1, bitmap.width)).toInt()), true)
    if (scaled != bitmap) bitmap.recycle()
    val width = scaled.width
    val height = scaled.height
    val pixels = IntArray(width * height)
    scaled.getPixels(pixels, 0, width, 0, 0, width, height)
    scaled.recycle()
    val luma = FloatArray(pixels.size)
    for (i in pixels.indices) {
      val color = pixels[i]
      val r = (color shr 16) and 0xff
      val g = (color shr 8) and 0xff
      val b = color and 0xff
      luma[i] = (0.299f * r + 0.587f * g + 0.114f * b) / 255f
    }
    return LumaFrame(width, height, luma)
  }

  private fun extractPatch(frame: LumaFrame, x: Int, y: Int, w: Int, h: Int): FloatArray {
    val patch = FloatArray(w * h)
    var i = 0
    for (row in 0 until h) {
      for (col in 0 until w) {
        val px = (x + col).coerceIn(0, frame.width - 1)
        val py = (y + row).coerceIn(0, frame.height - 1)
        patch[i++] = frame.luma[py * frame.width + px]
      }
    }
    return patch
  }

  private fun search(
    frame: LumaFrame,
    template: FloatArray,
    templateW: Int,
    templateH: Int,
    originX: Int,
    originY: Int,
    window: Int
  ): Match {
    var best = Match(originX, originY, -1.0)
    val maxX = max(0, frame.width - templateW)
    val maxY = max(0, frame.height - templateH)
    for (dy in -window..window) {
      for (dx in -window..window) {
        val x = (originX + dx).coerceIn(0, maxX)
        val y = (originY + dy).coerceIn(0, maxY)
        val patch = extractPatch(frame, x, y, templateW, templateH)
        val confidence = ncc(template, patch)
        if (confidence > best.confidence) {
          best = Match(x, y, confidence)
        }
      }
    }
    return best
  }

  private fun ncc(template: FloatArray, patch: FloatArray): Double {
    if (template.size != patch.size || template.isEmpty()) return 0.0
    var meanT = 0.0
    var meanP = 0.0
    for (i in template.indices) {
      meanT += template[i]
      meanP += patch[i]
    }
    meanT /= template.size
    meanP /= patch.size
    var num = 0.0
    var denT = 0.0
    var denP = 0.0
    for (i in template.indices) {
      val dt = template[i] - meanT
      val dp = patch[i] - meanP
      num += dt * dp
      denT += dt * dt
      denP += dp * dp
    }
    val den = sqrt(denT * denP)
    return if (den <= 1e-9) 0.0 else num / den
  }

  private fun setDataSource(context: Context, retriever: MediaMetadataRetriever, uriString: String) {
    val uri = Uri.parse(uriString)
    if (uriString.startsWith("content://") || uriString.startsWith("file://")) {
      retriever.setDataSource(context, uri)
    } else {
      retriever.setDataSource(uriString)
    }
  }
}
