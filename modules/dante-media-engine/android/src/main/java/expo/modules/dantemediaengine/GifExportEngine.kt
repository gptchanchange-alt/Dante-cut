package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import org.json.JSONObject
import java.io.File
import kotlin.math.max

object GifExportEngine {
  fun export(context: Context, requestJson: String): String {
    val request = JSONObject(requestJson)
    val gifPath = request.getString("outputPath")
    val tempMp4 = File(context.cacheDir, "dante_cache/gif-source.mp4")
    tempMp4.parentFile?.mkdirs()
    request.put("outputPath", tempMp4.absolutePath)
    request.put("container", "mp4")
    ExportEngine.start(context, request.toString())
    while (true) {
      val snapshot = ExportEngine.poll()
      if (snapshot.status != "running") {
        if (snapshot.status != "completed") {
          throw IllegalStateException(snapshot.error ?: "GIF source export failed")
        }
        break
      }
      Thread.sleep(200)
    }
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(tempMp4.absolutePath)
      val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 1000L
      val fps = request.optInt("fps", 15).coerceIn(5, 24)
      val width = request.optInt("width", 480)
      val height = request.optInt("height", 480)
      val frames = ArrayList<ByteArray>()
      val step = max(1, 1000 / fps)
      var t = 0L
      while (t <= durationMs) {
        val bitmap = retriever.getFrameAtTime(t * 1000, MediaMetadataRetriever.OPTION_CLOSEST) ?: break
        val scaled = if (bitmap.width != width || bitmap.height != height) Bitmap.createScaledBitmap(bitmap, width, height, true) else bitmap
        frames.add(bitmapToRgba(scaled))
        t += step
      }
      val gif = GifEncoder.encode(
        frames,
        GifEncodeOptions(
          width = width,
          height = height,
          fps = fps,
          colors = request.optInt("gifColors", 256),
          dither = request.optBoolean("gifDither", true)
        )
      )
      File(gifPath).writeBytes(gif)
      return gifPath
    } finally {
      retriever.release()
      tempMp4.delete()
    }
  }

  fun estimate(context: Context, requestJson: String): Long {
    val request = JSONObject(requestJson)
    val durationSec = 5.0
    val fps = request.optInt("fps", 15)
    val width = request.optInt("width", 480)
    val height = request.optInt("height", 480)
    val colors = request.optInt("gifColors", 256)
    val factor = if (request.optBoolean("gifDither", true)) 0.35 else 0.25
    return ((durationSec * fps) * width * height * factor + 800 + 3 * colors).toLong()
  }

  private fun bitmapToRgba(bitmap: Bitmap): ByteArray {
    val pixels = IntArray(bitmap.width * bitmap.height)
    bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
    val out = ByteArray(pixels.size * 4)
    pixels.forEachIndexed { index, color ->
      val o = index * 4
      out[o] = ((color shr 16) and 255).toByte()
      out[o + 1] = ((color shr 8) and 255).toByte()
      out[o + 2] = (color and 255).toByte()
      out[o + 3] = ((color ushr 24) and 255).toByte()
    }
    return out
  }
}
