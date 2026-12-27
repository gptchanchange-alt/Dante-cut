package expo.modules.dantemediaengine

import android.app.ActivityManager
import android.content.Context
import android.media.MediaCodecList
import android.media.MediaFormat
import android.opengl.EGL14
import android.opengl.GLES20

object DevicePerformanceProfile {
  fun probe(context: Context): Map<String, Any> {
    val infos = MediaCodecList(MediaCodecList.ALL_CODECS).codecInfos.filter { !it.isEncoder }
    var maxInstances = 1
    var maxWidth = 0
    var maxHeight = 0
    for (info in infos) {
      for (mime in info.supportedTypes) {
        if (!mime.startsWith("video/")) continue
        val caps = runCatching { info.getCapabilitiesForType(mime) }.getOrNull() ?: continue
        maxInstances = maxOf(maxInstances, caps.maxSupportedInstances)
        val video = caps.videoCapabilities ?: continue
        maxWidth = maxOf(maxWidth, video.supportedWidths.upper)
        maxHeight = maxOf(maxHeight, video.supportedHeights.upper)
      }
    }
    val activity = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    return mapOf(
      "maxDecoderInstances" to maxInstances,
      "maxConcurrentVideoLayers" to maxOf(1, maxInstances - 1),
      "maxWidth" to maxWidth,
      "maxHeight" to maxHeight,
      "memoryClassMb" to activity.memoryClass,
      "glesVersion" to glesVersion()
    )
  }

  fun encoderSupports(mime: String, width: Int, height: Int, fps: Double): Boolean {
    val infos = MediaCodecList(MediaCodecList.ALL_CODECS).codecInfos.filter { it.isEncoder && it.supportedTypes.contains(mime) }
    return infos.any { info ->
      val video = runCatching { info.getCapabilitiesForType(mime).videoCapabilities }.getOrNull() ?: return@any false
      runCatching { video.areSizeAndRateSupported(width, height, fps) || video.areSizeAndRateSupported(height, width, fps) }.getOrDefault(false)
    }
  }

  private fun glesVersion(): Int {
    return try {
      val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
      if (display == EGL14.EGL_NO_DISPLAY) 2 else 3
    } catch (_: Exception) {
      2
    }
  }
}
