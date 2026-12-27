package expo.modules.dantemediaengine

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.os.Build

internal object CodecProbe {
  fun catalog(includeCodecDetails: Boolean): CodecCatalogRecord {
    val codecInfos = MediaCodecList(MediaCodecList.ALL_CODECS).codecInfos
    val codecs = if (includeCodecDetails) {
      codecInfos.map { toRecord(it) }
    } else {
      emptyList()
    }

    val videoDecoderMimes = linkedSetOf<String>()
    val videoEncoderMimes = linkedSetOf<String>()
    val audioDecoderMimes = linkedSetOf<String>()
    val audioEncoderMimes = linkedSetOf<String>()
    var decoderCount = 0
    var encoderCount = 0

    codecInfos.forEach { info ->
      if (info.isEncoder) {
        encoderCount += 1
      } else {
        decoderCount += 1
      }
      info.supportedTypes.forEach { mime ->
        val bucket = when {
          mime.startsWith("video/") && info.isEncoder -> videoEncoderMimes
          mime.startsWith("video/") -> videoDecoderMimes
          mime.startsWith("audio/") && info.isEncoder -> audioEncoderMimes
          mime.startsWith("audio/") -> audioDecoderMimes
          else -> null
        }
        bucket?.add(mime)
      }
    }

    return CodecCatalogRecord(
      codecCount = codecInfos.size,
      decoderCount = decoderCount,
      encoderCount = encoderCount,
      videoDecoderMimes = videoDecoderMimes.sorted(),
      videoEncoderMimes = videoEncoderMimes.sorted(),
      audioDecoderMimes = audioDecoderMimes.sorted(),
      audioEncoderMimes = audioEncoderMimes.sorted(),
      codecs = codecs
    )
  }

  fun probeLifecycle(mimeType: String): CodecLifecycleRecord {
    var decoderCreated = false
    var decoderName: String? = null
    var decoderError: String? = null
    var encoderCreated = false
    var encoderName: String? = null
    var encoderError: String? = null

    try {
      val decoder = MediaCodec.createDecoderByType(mimeType)
      decoderCreated = true
      decoderName = decoder.name
      decoder.release()
    } catch (error: Exception) {
      decoderError = error.message ?: error.javaClass.simpleName
    }

    try {
      val encoder = MediaCodec.createEncoderByType(mimeType)
      encoderCreated = true
      encoderName = encoder.name
      encoder.release()
    } catch (error: Exception) {
      encoderError = error.message ?: error.javaClass.simpleName
    }

    return CodecLifecycleRecord(
      mimeType = mimeType,
      decoderCreated = decoderCreated,
      decoderName = decoderName,
      decoderError = decoderError,
      encoderCreated = encoderCreated,
      encoderName = encoderName,
      encoderError = encoderError
    )
  }

  private fun toRecord(info: MediaCodecInfo): CodecInfoRecord {
    val hardware: Boolean?
    val software: Boolean?
    val vendor: Boolean?
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      hardware = info.isHardwareAccelerated
      software = info.isSoftwareOnly
      vendor = info.isVendor
    } else {
      hardware = null
      software = null
      vendor = null
    }

    val canonical = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      info.canonicalName
    } else {
      info.name
    }

    return CodecInfoRecord(
      name = info.name,
      canonicalName = canonical,
      isEncoder = info.isEncoder,
      supportedTypes = info.supportedTypes.toList(),
      isHardwareAccelerated = hardware,
      isSoftwareOnly = software,
      isVendor = vendor
    )
  }
}
