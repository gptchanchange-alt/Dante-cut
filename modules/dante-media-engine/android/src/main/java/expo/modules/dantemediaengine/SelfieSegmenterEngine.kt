package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.MediaMetadataRetriever
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.Segmentation
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer

object SelfieSegmenterEngine {
  private val options = SelfieSegmenterOptions.Builder()
    .setDetectorMode(SelfieSegmenterOptions.SINGLE_IMAGE_MODE)
    .enableRawSizeMask()
    .build()

  fun generateMask(context: Context, uriString: String, timeUs: Long, outputPath: String): String {
    val bitmap = decodeFrame(context, uriString, timeUs)
      ?: throw IllegalStateException("Tidak dapat membaca frame untuk segmentasi")
    val client = Segmentation.getClient(options)
    try {
      val mask = segment(bitmap, client)
      writeMask(mask, outputPath)
      mask.recycle()
    } finally {
      bitmap.recycle()
      client.close()
    }
    return File(DiskCache.nativePath(outputPath)).absolutePath
  }

  fun generateSequence(
    context: Context,
    uriString: String,
    outputDir: String,
    startUs: Long,
    durationUs: Long,
    fps: Int = 15
  ): String {
    val dir = File(DiskCache.nativePath(outputDir))
    dir.mkdirs()
    val resolvedFps = when {
      fps >= 24 -> 24
      fps >= 15 -> 15
      else -> fps.coerceIn(8, 24)
    }
    val step = 1_000_000L / resolvedFps
    var time = startUs
    val end = startUs + durationUs.coerceAtLeast(step)
    var index = 0
    val retriever = if (isImage(context, uriString)) null else openRetriever(context, uriString)
    val client = Segmentation.getClient(options)
    try {
      while (time <= end) {
        val path = File(dir, "mask_%04d.png".format(index)).absolutePath
        var bitmap: Bitmap? = null
        var mask: Bitmap? = null
        try {
          bitmap = if (retriever != null) {
            retriever.getFrameAtTime(time, MediaMetadataRetriever.OPTION_CLOSEST)
          } else {
            decodeImage(context, uriString)
          }
          if (bitmap != null) {
            mask = segment(bitmap, client)
            writeMask(mask, path)
          }
        } catch (_: Exception) {
          // Keep going so a single bad frame does not abort the whole clip.
        } finally {
          bitmap?.recycle()
          mask?.recycle()
        }
        index += 1
        time += step
      }
    } finally {
      client.close()
      retriever?.release()
    }
    File(dir, "meta.json").writeText("""{"fps":$resolvedFps,"startUs":$startUs,"count":$index}""")
    return dir.absolutePath
  }

  fun segment(bitmap: Bitmap): Bitmap {
    val client = Segmentation.getClient(options)
    try {
      return segment(bitmap, client)
    } finally {
      client.close()
    }
  }

  private fun segment(bitmap: Bitmap, client: com.google.mlkit.vision.segmentation.Segmenter): Bitmap {
    val image = InputImage.fromBitmap(bitmap, 0)
    val result = Tasks.await(client.process(image))
    val buffer: ByteBuffer = result.buffer
    buffer.rewind()
    val width = result.width
    val height = result.height
    val mask = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val pixels = IntArray(width * height)
    for (i in pixels.indices) {
      val confidence = buffer.float.coerceIn(0f, 1f)
      val alpha = (confidence * 255f).toInt()
      pixels[i] = Color.argb(alpha, 255, 255, 255)
    }
    mask.setPixels(pixels, 0, width, 0, 0, width, height)
    return mask
  }

  private fun writeMask(mask: Bitmap, outputPath: String) {
    val output = File(DiskCache.nativePath(outputPath))
    output.parentFile?.mkdirs()
    FileOutputStream(output).use { stream ->
      mask.compress(Bitmap.CompressFormat.PNG, 100, stream)
    }
  }

  private fun decodeFrame(context: Context, uriString: String, timeUs: Long): Bitmap? {
    if (isImage(context, uriString)) {
      return decodeImage(context, uriString)
    }
    val retriever = openRetriever(context, uriString)
    return try {
      retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST)
    } finally {
      retriever.release()
    }
  }

  private fun isImage(context: Context, uriString: String): Boolean {
    val uri = Uri.parse(uriString)
    val mime = context.contentResolver.getType(uri).orEmpty()
    return mime.startsWith("image/") || uriString.endsWith(".jpg") || uriString.endsWith(".png") || uriString.endsWith(".webp")
  }

  private fun decodeImage(context: Context, uriString: String): Bitmap? {
    val uri = Uri.parse(uriString)
    context.contentResolver.openInputStream(uri)?.use { stream ->
      return BitmapFactory.decodeStream(stream)
    }
    return BitmapFactory.decodeFile(uriString.removePrefix("file://"))
  }

  private fun openRetriever(context: Context, uriString: String): MediaMetadataRetriever {
    val retriever = MediaMetadataRetriever()
    val uri = Uri.parse(uriString)
    if (uriString.startsWith("content://") || uriString.startsWith("file://")) {
      retriever.setDataSource(context, uri)
    } else {
      retriever.setDataSource(uriString)
    }
    return retriever
  }
}
