package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build

internal object FrameScopeSampler {
  fun sample(context: Context, uriString: String, timeUs: Long, maxWidth: Int = 96): FrameScopeRecord {
    val bitmap = decode(context, uriString, timeUs)
    val width = maxWidth.coerceIn(16, 160)
    val height = ((bitmap.height.toFloat() / bitmap.width.toFloat()) * width).toInt().coerceAtLeast(16)
    val scaled = Bitmap.createScaledBitmap(bitmap, width, height, true)
    val pixels = IntArray(width * height)
    scaled.getPixels(pixels, 0, width, 0, 0, width, height)
    val rgba = ArrayList<Int>(width * height * 4)
    for (pixel in pixels) {
      rgba.add((pixel shr 16) and 0xFF)
      rgba.add((pixel shr 8) and 0xFF)
      rgba.add(pixel and 0xFF)
      rgba.add((pixel shr 24) and 0xFF)
    }
    if (scaled !== bitmap) scaled.recycle()
    bitmap.recycle()
    return FrameScopeRecord(
      uri = uriString,
      timeUs = timeUs,
      width = width,
      height = height,
      pixels = rgba
    )
  }

  private fun decode(context: Context, uriString: String, timeUs: Long): Bitmap {
    val uri = Uri.parse(uriString)
    val mime = context.contentResolver.getType(uri).orEmpty()
    if (mime.startsWith("image/") || uriString.lowercase().matches(Regex(".*\\.(png|jpe?g|webp|bmp)$"))) {
      return context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
        ?: throw IllegalStateException("Could not decode image $uriString")
    }
    val retriever = MediaMetadataRetriever()
    return try {
      retriever.setDataSource(context, uri)
      retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST)
        ?: retriever.frameAtTime
        ?: throw IllegalStateException("Could not sample a frame from $uriString")
    } finally {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        retriever.release()
      }
    }
  }
}
