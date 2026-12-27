package expo.modules.dantemediaengine

import android.content.Context
import java.io.File

object PerformanceEngine {
  fun report(context: Context): PerformanceReportRecord {
    val runtime = RuntimeMonitor.snapshot(context)
    val codecs = ExportCapabilities.codecHardwareFlags()
    val previewHeight = when {
      runtime.lowMemory || runtime.availMemBytes < 400_000_000L -> 360
      (runtime.thermalStatus ?: 0) >= 3 -> 480
      runtime.availMemBytes < 900_000_000L -> 540
      else -> 720
    }
    return PerformanceReportRecord(
      previewHeight = previewHeight,
      lowMemory = runtime.lowMemory,
      thermalStatus = runtime.thermalStatus,
      thermalStatusLabel = runtime.thermalStatusLabel,
      hardwareCodecs = codecs.count { it.hardwareAccelerated == true },
      softwareCodecs = codecs.count { it.softwareOnly == true },
      cpuFallback = true
    )
  }

  fun cacheStats(directories: List<String>, maxBytes: Long): CacheStatsRecord {
    val files = directories.flatMap { dir ->
      File(DiskCache.nativePath(dir)).walkTopDown().filter { it.isFile }.toList()
    }.sortedBy { it.lastModified() }
    var total = files.sumOf { it.length() }
    var evicted = 0
    var evictedBytes = 0L
    for (file in files) {
      if (total <= maxBytes) break
      val size = file.length()
      if (file.delete()) {
        total -= size
        evicted += 1
        evictedBytes += size
      }
    }
    return CacheStatsRecord(
      fileCount = files.size - evicted,
      totalBytes = total,
      evictedFiles = evicted,
      evictedBytes = evictedBytes,
      maxBytes = maxBytes
    )
  }

  fun persistCrashState(path: String, payload: String) {
    val file = File(path)
    file.parentFile?.mkdirs()
    file.writeText(payload)
  }

  fun readCrashState(path: String): String? {
    val file = File(path)
    return if (file.exists()) file.readText() else null
  }
}
