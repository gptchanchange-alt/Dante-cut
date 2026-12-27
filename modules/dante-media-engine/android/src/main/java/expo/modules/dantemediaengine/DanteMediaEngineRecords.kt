package expo.modules.dantemediaengine

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class EngineInfoRecord(
  @Field val engineName: String = "dante-media-engine",
  @Field val engineVersion: String = "0.1.0",
  @Field val androidSdkInt: Int = 0,
  @Field val androidRelease: String = "",
  @Field val manufacturer: String = "",
  @Field val model: String = "",
  @Field val supportedAbis: List<String> = emptyList(),
  @Field val mediaCodecAvailable: Boolean = false,
  @Field val mediaExtractorAvailable: Boolean = false,
  @Field val storageAccessFrameworkAvailable: Boolean = false
) : Record

class CodecInfoRecord(
  @Field val name: String = "",
  @Field val canonicalName: String = "",
  @Field val isEncoder: Boolean = false,
  @Field val supportedTypes: List<String> = emptyList(),
  @Field val isHardwareAccelerated: Boolean? = null,
  @Field val isSoftwareOnly: Boolean? = null,
  @Field val isVendor: Boolean? = null
) : Record

class CodecCatalogRecord(
  @Field val codecCount: Int = 0,
  @Field val decoderCount: Int = 0,
  @Field val encoderCount: Int = 0,
  @Field val videoDecoderMimes: List<String> = emptyList(),
  @Field val videoEncoderMimes: List<String> = emptyList(),
  @Field val audioDecoderMimes: List<String> = emptyList(),
  @Field val audioEncoderMimes: List<String> = emptyList(),
  @Field val codecs: List<CodecInfoRecord> = emptyList()
) : Record

class CodecLifecycleRecord(
  @Field val mimeType: String = "",
  @Field val decoderCreated: Boolean = false,
  @Field val decoderName: String? = null,
  @Field val decoderError: String? = null,
  @Field val encoderCreated: Boolean = false,
  @Field val encoderName: String? = null,
  @Field val encoderError: String? = null
) : Record

class MediaTrackRecord(
  @Field val index: Int = 0,
  @Field val mimeType: String? = null,
  @Field val language: String? = null,
  @Field val durationUs: Long? = null,
  @Field val width: Int? = null,
  @Field val height: Int? = null,
  @Field val frameRate: Double? = null,
  @Field val rotationDegrees: Int? = null,
  @Field val channelCount: Int? = null,
  @Field val sampleRate: Int? = null,
  @Field val bitrate: Int? = null
) : Record

class MediaProbeRecord(
  @Field val uri: String = "",
  @Field val trackCount: Int = 0,
  @Field val tracks: List<MediaTrackRecord> = emptyList()
) : Record

class SafCapabilitiesRecord(
  @Field val openDocumentAction: String = "",
  @Field val openDocumentTreeAction: String = "",
  @Field val persistableReadPermission: Boolean = false,
  @Field val documentUiResolvable: Boolean = false,
  @Field val persistedUriPermissionCount: Int = 0
) : Record

class SafDocumentRecord(
  @Field val uri: String = "",
  @Field val displayName: String? = null,
  @Field val mimeType: String? = null,
  @Field val sizeBytes: Long? = null,
  @Field val canRead: Boolean = false,
  @Field val exists: Boolean = false,
  @Field val persistedReadPermission: Boolean = false
) : Record

class SafPickResultRecord(
  @Field val cancelled: Boolean = false,
  @Field val documents: List<SafDocumentRecord> = emptyList()
) : Record

class RuntimeSnapshotRecord(
  @Field val availMemBytes: Long = 0,
  @Field val totalMemBytes: Long = 0,
  @Field val lowMemory: Boolean = false,
  @Field val thresholdBytes: Long = 0,
  @Field val runtimeMaxMemoryBytes: Long = 0,
  @Field val runtimeTotalMemoryBytes: Long = 0,
  @Field val runtimeFreeMemoryBytes: Long = 0,
  @Field val thermalStatus: Int? = null,
  @Field val thermalStatusLabel: String? = null
) : Record

class Media3InfoRecord(
  @Field val transformerClass: String = "",
  @Field val effectClass: String = "",
  @Field val commonClass: String = "",
  @Field val linked: Boolean = false
) : Record

class AssetMetadataRecord(
  @Field val uri: String = "",
  @Field val displayName: String? = null,
  @Field val mimeType: String? = null,
  @Field val kind: String = "image",
  @Field val durationUs: Long? = null,
  @Field val width: Int? = null,
  @Field val height: Int? = null,
  @Field val frameRate: Double? = null,
  @Field val codec: String? = null,
  @Field val audioChannels: Int? = null,
  @Field val sampleRate: Int? = null,
  @Field val fileSize: Long? = null,
  @Field val rotationDegrees: Int? = null,
  @Field val exists: Boolean = false,
  @Field val persistedReadPermission: Boolean = false
) : Record

class ThumbnailRecord(
  @Field val uri: String = "",
  @Field val thumbnailPath: String = "",
  @Field val cached: Boolean = false,
  @Field val width: Int = 0,
  @Field val height: Int = 0
) : Record

class SafCreateResultRecord(
  @Field val cancelled: Boolean = false,
  @Field val uri: String? = null
) : Record

class WaveformRecord(
  @Field val uri: String = "",
  @Field val cachePath: String = "",
  @Field val peakCount: Int = 0,
  @Field val peaks: List<Double> = emptyList(),
  @Field val sampleCount: Int = 0,
  @Field val cached: Boolean = false
) : Record

class VoiceOverRecord(
  @Field val recording: Boolean = false,
  @Field val outputPath: String? = null,
  @Field val durationHintMs: Long = 0
) : Record

class FrameExtractRecord(
  @Field val uri: String = "",
  @Field val outputPath: String = "",
  @Field val timeUs: Long = 0,
  @Field val width: Int = 0,
  @Field val height: Int = 0,
  @Field val format: String = "jpeg"
) : Record

class ProxyRecord(
  @Field val uri: String = "",
  @Field val proxyPath: String = "",
  @Field val height: Int = 480,
  @Field val completed: Boolean = false
) : Record

class ReverseHookRecord(
  @Field val uri: String = "",
  @Field val manifestPath: String = "",
  @Field val frameCount: Int = 0,
  @Field val pipeline: String = ""
) : Record

class AudioProcessorInfoRecord(
  @Field val processors: List<String> = emptyList(),
  @Field val sonicLinked: Boolean = false
) : Record

class FrameScopeRecord(
  @Field val uri: String = "",
  @Field val timeUs: Long = 0,
  @Field val width: Int = 0,
  @Field val height: Int = 0,
  @Field val pixels: List<Int> = emptyList()
) : Record

class CubeLutRecord(
  @Field val title: String = "",
  @Field val size: Int = 0,
  @Field val sampleCount: Int = 0,
  @Field val valid: Boolean = false
) : Record

class ColorMetadataRecord(
  @Field val sourceProfile: String = "BT709",
  @Field val workingSpace: String = "BT709",
  @Field val outputProfile: String = "BT709",
  @Field val gamma: Float = 2.4f,
  @Field val colorRange: String = "LIMITED",
  @Field val hdrEnabled: Boolean = false,
  @Field val hdrValidated: Boolean = false
) : Record

class ExportCapabilityRecord(
  @Field val h264: Boolean = false,
  @Field val h265: Boolean = false,
  @Field val aac: Boolean = false,
  @Field val mov: Boolean = false,
  @Field val movReason: String = "",
  @Field val maxWidth: Int = 0,
  @Field val maxHeight: Int = 0,
  @Field val frameRates: List<Int> = emptyList(),
  @Field val resolutions: List<String> = emptyList(),
  @Field val hardwareEncode: Boolean = false,
  @Field val cpuFallback: Boolean = true,
  @Field val hdr10Hevc: Boolean = false,
  @Field val hdr10Hardware: Boolean = false
) : Record

class CodecHardwareRecord(
  @Field val name: String = "",
  @Field val encoder: Boolean = false,
  @Field val mimeTypes: List<String> = emptyList(),
  @Field val hardwareAccelerated: Boolean? = null,
  @Field val softwareOnly: Boolean? = null
) : Record

class StorageSnapshotRecord(
  @Field val path: String = "",
  @Field val availableBytes: Long = 0,
  @Field val totalBytes: Long = 0
) : Record

class ExportProgressRecord(
  @Field val status: String = "idle",
  @Field val progress: Double = 0.0,
  @Field val outputPath: String? = null,
  @Field val error: String? = null,
  @Field val restartPolicy: String = "restart-from-beginning"
) : Record

class DcpzPackRecord(
  @Field val path: String = "",
  @Field val fileCount: Int = 0,
  @Field val bytes: Long = 0
) : Record

class DcpzUnpackRecord(
  @Field val outputDir: String = "",
  @Field val fileCount: Int = 0,
  @Field val projectPath: String = "",
  @Field val projectJson: String = "",
  @Field val valid: Boolean = false
) : Record

class PerformanceReportRecord(
  @Field val previewHeight: Int = 720,
  @Field val lowMemory: Boolean = false,
  @Field val thermalStatus: Int? = null,
  @Field val thermalStatusLabel: String? = null,
  @Field val hardwareCodecs: Int = 0,
  @Field val softwareCodecs: Int = 0,
  @Field val cpuFallback: Boolean = true
) : Record

class CacheStatsRecord(
  @Field val fileCount: Int = 0,
  @Field val totalBytes: Long = 0,
  @Field val evictedFiles: Int = 0,
  @Field val evictedBytes: Long = 0,
  @Field val maxBytes: Long = 0
) : Record
