package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import java.io.File
import java.io.FileOutputStream

internal object FrameExtractor {
  fun extractFrame(context: Context, uriString: String, outputPath: String, timeUs: Long, format: String): FrameExtractRecord {
    val output = File(outputPath)
    output.parentFile?.mkdirs()
    val uri = Uri.parse(uriString)
    val mime = context.contentResolver.getType(uri).orEmpty()
    val bitmap = if (mime.startsWith("image/") || uriString.lowercase().matches(Regex(".*\\.(png|jpe?g|webp|bmp)$"))) {
      context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
        ?: throw IllegalStateException("Could not decode image $uriString")
    } else {
      decodeVideoFrame(context, uri, uriString, timeUs)
    }
    val compressFormat = if (format.equals("png", ignoreCase = true)) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG
    FileOutputStream(output).use { stream ->
      bitmap.compress(compressFormat, 92, stream)
    }
    val record = FrameExtractRecord(
      uri = uriString,
      outputPath = output.absolutePath,
      timeUs = timeUs,
      width = bitmap.width,
      height = bitmap.height,
      format = if (compressFormat == Bitmap.CompressFormat.PNG) "png" else "jpeg"
    )
    bitmap.recycle()
    return record
  }

  private fun decodeVideoFrame(context: Context, uri: Uri, uriString: String, timeUs: Long): Bitmap {
    val retriever = MediaMetadataRetriever()
    return try {
      retriever.setDataSource(context, uri)
      retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST)
        ?: retriever.frameAtTime
        ?: throw IllegalStateException("Could not extract a frame from $uriString")
    } finally {
      retriever.release()
    }
  }
}
