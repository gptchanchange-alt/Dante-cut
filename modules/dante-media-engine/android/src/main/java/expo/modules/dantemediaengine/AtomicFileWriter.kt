package expo.modules.dantemediaengine

import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

object AtomicFileWriter {
  fun write(path: String, contents: String) {
    val target = File(DiskCache.nativePath(path))
    target.parentFile?.mkdirs()
    val tmp = File(target.absolutePath + ".tmp")
    FileOutputStream(tmp).use { stream ->
      stream.write(contents.toByteArray(Charsets.UTF_8))
      stream.fd.sync()
    }
    if (target.exists()) {
      val prev = File(target.parentFile, target.name.replace("autosave.dcp", "autosave.prev.dcp"))
      target.copyTo(prev, overwrite = true)
    }
    if (!tmp.renameTo(target)) {
      tmp.copyTo(target, overwrite = true)
      tmp.delete()
    }
  }

  fun sha256(contents: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(contents.toByteArray(Charsets.UTF_8))
    return digest.joinToString("") { "%02x".format(it) }
  }
}
