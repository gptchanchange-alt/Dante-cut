package expo.modules.dantemediaengine

import android.content.ContentValues
import android.content.Context
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import java.io.FileInputStream

internal object GalleryPublisher {
  fun publishGif(context: Context, sourcePath: String, displayName: String): String {
    val source = File(sourcePath.removePrefix("file://"))
    if (!source.exists() || source.length() <= 0L) {
      throw IllegalStateException("Exported GIF is missing")
    }
    val safeName = displayName.ifBlank { "DanteCut-${System.currentTimeMillis()}.gif" }
    val values = ContentValues().apply {
      put(MediaStore.Images.Media.DISPLAY_NAME, safeName)
      put(MediaStore.Images.Media.MIME_TYPE, "image/gif")
      if (Build.VERSION.SDK_INT >= 29) {
        put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/DanteCut")
        put(MediaStore.Images.Media.IS_PENDING, 1)
      }
    }
    val uri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
      ?: throw IllegalStateException("Gallery could not create Pictures/DanteCut")
    context.contentResolver.openOutputStream(uri)?.use { output ->
      FileInputStream(source).use { input -> input.copyTo(output) }
    }
    if (Build.VERSION.SDK_INT >= 29) {
      values.clear()
      values.put(MediaStore.Images.Media.IS_PENDING, 0)
      context.contentResolver.update(uri, values, null, null)
    }
    return uri.toString()
  }

  fun publishMp4(context: Context, sourcePath: String, displayName: String): String {
    val source = File(sourcePath.removePrefix("file://"))
    if (!source.exists() || source.length() <= 0L) {
      throw IllegalStateException("Exported video is missing")
    }
    val safeName = displayName.ifBlank { "DanteCut-${System.currentTimeMillis()}.mp4" }
    return if (Build.VERSION.SDK_INT >= 29) {
      publishScoped(context, source, safeName)
    } else {
      publishLegacy(context, source, safeName)
    }
  }

  private fun publishScoped(context: Context, source: File, displayName: String): String {
    val values = ContentValues().apply {
      put(MediaStore.Video.Media.DISPLAY_NAME, displayName)
      put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
      put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/DanteCut")
      put(MediaStore.Video.Media.IS_PENDING, 1)
    }
    val resolver = context.contentResolver
    val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
      ?: throw IllegalStateException("Gallery could not create Movies/DanteCut")
    try {
      resolver.openOutputStream(uri)?.use { output ->
        FileInputStream(source).use { input -> input.copyTo(output) }
      } ?: throw IllegalStateException("Gallery could not write the exported video")
      values.clear()
      values.put(MediaStore.Video.Media.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
      return uri.toString()
    } catch (error: Exception) {
      try {
        resolver.delete(uri, null, null)
      } catch (_: Exception) {
      }
      throw error
    }
  }

  private fun publishLegacy(context: Context, source: File, displayName: String): String {
    val movies = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
    val folder = File(movies, "DanteCut")
    if (!folder.exists() && !folder.mkdirs()) {
      throw IllegalStateException("Gallery folder Movies/DanteCut could not be created")
    }
    val target = File(folder, displayName)
    source.copyTo(target, overwrite = true)
    MediaScannerConnection.scanFile(context, arrayOf(target.absolutePath), arrayOf("video/mp4"), null)
    return Uri.fromFile(target).toString()
  }
}
