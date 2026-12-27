package expo.modules.dantemediaengine

import android.content.Context
import java.io.File
import java.security.MessageDigest

object DiskCache {
  fun root(context: Context): File = File(context.cacheDir, "dante_cache").apply { mkdirs() }

  fun thumbnailsDir(context: Context): File = File(root(context), "thumbnails").apply { mkdirs() }

  fun waveformsDir(context: Context): File = File(root(context), "waveforms").apply { mkdirs() }

  fun proxiesDir(context: Context): File = File(root(context), "proxies").apply { mkdirs() }

  fun masksDir(context: Context): File = File(root(context), "masks").apply { mkdirs() }

  fun nativePath(value: String): String = value.removePrefix("file://")

  fun key(vararg parts: Any?): String {
    val digest = MessageDigest.getInstance("SHA-256")
    digest.update(parts.joinToString("|") { it?.toString() ?: "" }.toByteArray())
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  fun mediaFingerprint(context: Context, uriString: String): String {
    val digest = MessageDigest.getInstance("SHA-256")
    digest.update(uriString.toByteArray())
    try {
      val uri = android.net.Uri.parse(uriString)
      context.contentResolver.openInputStream(uri)?.use { stream ->
        val buffer = ByteArray(64 * 1024)
        val read = stream.read(buffer)
        if (read > 0) digest.update(buffer, 0, read)
      }
      context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { descriptor ->
        digest.update(descriptor.length.toString().toByteArray())
      }
    } catch (_: Exception) {
      val file = java.io.File(nativePath(uriString))
      if (file.exists()) {
        digest.update(file.length().toString().toByteArray())
        file.inputStream().use { stream ->
          val buffer = ByteArray(64 * 1024)
          val read = stream.read(buffer)
          if (read > 0) digest.update(buffer, 0, read)
        }
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  fun file(dir: File, key: String, extension: String): File {
    dir.mkdirs()
    return File(dir, "$key.$extension")
  }

  fun touch(file: File) {
    if (file.exists()) {
      file.setLastModified(System.currentTimeMillis())
    }
  }

  fun directories(context: Context): List<File> = listOf(
    thumbnailsDir(context),
    waveformsDir(context),
    proxiesDir(context),
    masksDir(context)
  )
}
