package expo.modules.dantemediaengine

import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import android.os.Build

object ExportCapabilities {
  private val resolutionPresets = listOf(
    Triple("480p", 854, 480),
    Triple("720p", 1280, 720),
    Triple("1080p", 1920, 1080),
    Triple("1440p", 2560, 1440),
    Triple("4k", 3840, 2160)
  )
  private val frameRateCandidates = listOf(24, 25, 30, 50, 60)

  fun probe(): ExportCapabilityRecord {
    val infos = MediaCodecList(MediaCodecList.ALL_CODECS).codecInfos.filter { it.isEncoder }
    val h264Infos = infos.filter { it.supportedTypes.contains(MediaFormat.MIMETYPE_VIDEO_AVC) }
    val h265Infos = infos.filter { it.supportedTypes.contains(MediaFormat.MIMETYPE_VIDEO_HEVC) }
    val aac = infos.any { it.supportedTypes.contains(MediaFormat.MIMETYPE_AUDIO_AAC) }
    val videoCaps = (h265Infos + h264Infos).mapNotNull { info ->
      val mime = if (info.supportedTypes.contains(MediaFormat.MIMETYPE_VIDEO_HEVC) && h265Infos.contains(info)) {
        MediaFormat.MIMETYPE_VIDEO_HEVC
      } else {
        MediaFormat.MIMETYPE_VIDEO_AVC
      }
      runCatching { info.getCapabilitiesForType(mime).videoCapabilities }.getOrNull()
    }
    val maxWidth = videoCaps.maxOfOrNull { it.supportedWidths.upper } ?: 0
    val maxHeight = videoCaps.maxOfOrNull { it.supportedHeights.upper } ?: 0
    val resolutions = resolutionPresets.filter { (_, width, height) ->
      videoCaps.any { caps -> sizeSupported(caps, width, height) }
    }.map { it.first }
    val frameRates = frameRateCandidates.filter { fps ->
      videoCaps.any { caps ->
        val width = maxWidth.coerceAtMost(1920).coerceAtLeast(640)
        val height = maxHeight.coerceAtMost(1080).coerceAtLeast(360)
        runCatching { caps.areSizeAndRateSupported(width, height, fps.toDouble()) }.getOrDefault(false)
      }
    }
    val hardware = infos.any { info ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        info.isHardwareAccelerated && (
          info.supportedTypes.contains(MediaFormat.MIMETYPE_VIDEO_AVC) ||
            info.supportedTypes.contains(MediaFormat.MIMETYPE_VIDEO_HEVC)
          )
      } else {
        !info.name.startsWith("OMX.google") && !info.name.startsWith("c2.android") &&
          (info.supportedTypes.contains(MediaFormat.MIMETYPE_VIDEO_AVC) ||
            info.supportedTypes.contains(MediaFormat.MIMETYPE_VIDEO_HEVC))
      }
    }
    val hdr10 = probeHdr10Hevc(h265Infos)
    return ExportCapabilityRecord(
      h264 = h264Infos.isNotEmpty(),
      h265 = h265Infos.isNotEmpty(),
      aac = aac,
      mov = false,
      movReason = "Media3 DefaultMuxer and Android MediaMuxer write MPEG-4/MP4. QuickTime MOV is not exposed.",
      maxWidth = maxWidth,
      maxHeight = maxHeight,
      frameRates = if (frameRates.isEmpty()) listOf(30) else frameRates,
      resolutions = if (resolutions.isEmpty() && h264Infos.isNotEmpty()) listOf("480p", "720p", "1080p") else resolutions,
      hardwareEncode = hardware,
      cpuFallback = true,
      hdr10Hevc = hdr10.first,
      hdr10Hardware = hdr10.second
    )
  }

  private fun probeHdr10Hevc(h265Infos: List<MediaCodecInfo>): Pair<Boolean, Boolean> {
    var any = false
    var hardware = false
    for (info in h265Infos) {
      val caps = runCatching { info.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_HEVC) }.getOrNull() ?: continue
      val profiles = caps.profileLevels?.map { it.profile }.orEmpty()
      val main10 = profiles.contains(MediaCodecInfo.CodecProfileLevel.HEVCProfileMain10) ||
        profiles.contains(MediaCodecInfo.CodecProfileLevel.HEVCProfileMain10HDR10)
      if (!main10) continue
      any = true
      val isHardware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        info.isHardwareAccelerated
      } else {
        !info.name.startsWith("OMX.google") && !info.name.startsWith("c2.android")
      }
      if (isHardware) hardware = true
    }
    return any to hardware
  }

  fun codecHardwareFlags(): List<CodecHardwareRecord> {
    return MediaCodecList(MediaCodecList.ALL_CODECS).codecInfos.map { info ->
      val hardware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) info.isHardwareAccelerated else null
      CodecHardwareRecord(
        name = info.name,
        encoder = info.isEncoder,
        mimeTypes = info.supportedTypes.toList(),
        hardwareAccelerated = hardware,
        softwareOnly = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) info.isSoftwareOnly else null
      )
    }
  }

  private fun sizeSupported(caps: MediaCodecInfo.VideoCapabilities, width: Int, height: Int): Boolean {
    return runCatching {
      caps.isSizeSupported(width, height) || caps.isSizeSupported(height, width)
    }.getOrDefault(false)
  }
}
