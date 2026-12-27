package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

internal object ThumbnailExtractor {
  fun extract(context: Context, uriString: String, cacheDirPath: String, timeUs: Long = 0L): ThumbnailRecord {
    val cacheDir = File(DiskCache.nativePath(cacheDirPath).ifBlank { DiskCache.thumbnailsDir(context).absolutePath })
    if (!cacheDir.exists()) {
      cacheDir.mkdirs()
    }
    val output = File(cacheDir, "${DiskCache.key(DiskCache.mediaFingerprint(context, uriString), timeUs, "thumb")}.jpg")
    if (output.exists() && output.length() > 0) {
      DiskCache.touch(output)
      return ThumbnailRecord(uri = uriString, thumbnailPath = output.absolutePath, cached = true, width = 0, height = 0)
    }

    val uri = Uri.parse(uriString)
    val mime = context.contentResolver.getType(uri).orEmpty()
    val bitmap = if (mime.startsWith("image/")) {
      decodeSampledImage(context, uri)
    } else {
      decodeVideoFrame(context, uri, timeUs)
    } ?: throw IllegalStateException("Could not extract a thumbnail for $uriString")

    FileOutputStream(output).use { stream ->
      bitmap.compress(Bitmap.CompressFormat.JPEG, 82, stream)
    }
    val width = bitmap.width
    val height = bitmap.height
    bitmap.recycle()
    return ThumbnailRecord(
      uri = uriString,
      thumbnailPath = output.absolutePath,
      cached = false,
      width = width,
      height = height
    )
  }

  private fun decodeVideoFrame(context: Context, uri: Uri, timeUs: Long): Bitmap? {
    val retriever = MediaMetadataRetriever()
    return try {
      retriever.setDataSource(context, uri)
      retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        ?: retriever.frameAtTime
    } finally {
      retriever.release()
    }
  }

  private fun decodeSampledImage(context: Context, uri: Uri): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { stream ->
      BitmapFactory.decodeStream(stream, null, bounds)
    }
    val options = BitmapFactory.Options().apply {
      inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, 512)
    }
    return context.contentResolver.openInputStream(uri)?.use { stream ->
      BitmapFactory.decodeStream(stream, null, options)
    }
  }

  private fun sampleSize(width: Int, height: Int, maxEdge: Int): Int {
    var sample = 1
    var currentWidth = width
    var currentHeight = height
    while (currentWidth / 2 >= maxEdge || currentHeight / 2 >= maxEdge) {
      currentWidth /= 2
      currentHeight /= 2
      sample *= 2
    }
    return sample.coerceAtLeast(1)
  }

  private fun sha256(value: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray())
    return digest.joinToString("") { byte -> "%02x".format(byte) }
  }
}
