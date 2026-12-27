package expo.modules.dantemediaengine

import android.content.Context
import java.io.File

object ProxyMediaEngine {
  fun shouldAutoProxy(width: Int, height: Int, frameRate: Double): Boolean {
    val longEdge = maxOf(width, height)
    return longEdge > 1920 || height > 1080 || frameRate >= 59.0
  }

  fun proxyHeight(preferred: Int): Int = if (preferred >= 720) 720 else 540

  fun generate(context: Context, uriString: String, outputPath: String, height: Int = 540): ProxyRecord {
    val resolvedHeight = proxyHeight(height)
    val output = if (outputPath.isBlank()) {
      DiskCache.file(DiskCache.proxiesDir(context), DiskCache.key(DiskCache.mediaFingerprint(context, uriString), resolvedHeight, "proxy"), "mp4")
    } else {
      File(DiskCache.nativePath(outputPath))
    }
    return ProxyGenerator.generate(context, uriString, output.absolutePath, resolvedHeight)
  }
}
