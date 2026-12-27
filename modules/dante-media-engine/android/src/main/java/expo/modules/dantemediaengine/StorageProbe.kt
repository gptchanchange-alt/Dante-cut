package expo.modules.dantemediaengine

import android.os.StatFs
import java.io.File

object StorageProbe {
  fun snapshot(path: String): StorageSnapshotRecord {
    val target = File(path.ifBlank { "/" })
    val dir = if (target.isDirectory) target else target.parentFile ?: File("/")
    dir.mkdirs()
    val stat = StatFs(dir.absolutePath)
    return StorageSnapshotRecord(
      path = dir.absolutePath,
      availableBytes = stat.availableBytes,
      totalBytes = stat.totalBytes
    )
  }
}
