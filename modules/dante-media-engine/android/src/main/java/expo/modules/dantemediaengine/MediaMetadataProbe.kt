package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns

internal object MediaMetadataProbe {
  fun probe(context: Context, uriString: String): AssetMetadataRecord {
    val uri = Uri.parse(uriString)
    val inspected = SafAccess.inspect(context, uriString)
    val mimeType = inspected.mimeType ?: context.contentResolver.getType(uri)
    val kind = inferKind(mimeType, inspected.displayName ?: uriString)

    var durationUs: Long? = null
    var width: Int? = null
    var height: Int? = null
    var frameRate: Double? = null
    var codec: String? = mimeType
    var audioChannels: Int? = null
    var sampleRate: Int? = null
    var rotation: Int? = null

    if (kind == "video" || kind == "audio") {
      try {
        val extractorProbe = MediaExtractorProbe.probe(context, uriString)
        val videoTrack = extractorProbe.tracks.firstOrNull { track ->
          track.mimeType?.startsWith("video/") == true
        }
        val audioTrack = extractorProbe.tracks.firstOrNull { track ->
          track.mimeType?.startsWith("audio/") == true
        }
        durationUs = listOfNotNull(videoTrack?.durationUs, audioTrack?.durationUs).maxOrNull()
        width = videoTrack?.width
        height = videoTrack?.height
        frameRate = videoTrack?.frameRate
        codec = videoTrack?.mimeType ?: audioTrack?.mimeType ?: codec
        audioChannels = audioTrack?.channelCount
        sampleRate = audioTrack?.sampleRate
        rotation = videoTrack?.rotationDegrees
      } catch (_: Exception) {
        // Fall through to MediaMetadataRetriever for containers the extractor cannot parse.
      }

      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(context, uri)
        durationUs = durationUs ?: retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
          ?.toLongOrNull()
          ?.times(1000)
        width = width ?: retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()
        height = height ?: retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()
        frameRate = frameRate ?: retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CAPTURE_FRAMERATE)
          ?.toDoubleOrNull()
        rotation = rotation ?: retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull()
        sampleRate = sampleRate ?: retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_SAMPLERATE)?.toIntOrNull()
        codec = codec ?: retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE)
      } catch (_: Exception) {
        // Metadata is optional; SAF size/name still populate the library row.
      } finally {
        releaseRetriever(retriever)
      }
    } else if (kind == "image") {
      try {
        context.contentResolver.openInputStream(uri)?.use { stream ->
          val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
          BitmapFactory.decodeStream(stream, null, options)
          width = options.outWidth.takeIf { it > 0 }
          height = options.outHeight.takeIf { it > 0 }
        }
      } catch (_: Exception) {
        // Image bounds are optional.
      }
    }

    return AssetMetadataRecord(
      uri = uriString,
      displayName = inspected.displayName ?: queryDisplayName(context, uri),
      mimeType = mimeType,
      kind = kind,
      durationUs = durationUs,
      width = width,
      height = height,
      frameRate = frameRate,
      codec = codec,
      audioChannels = audioChannels,
      sampleRate = sampleRate,
      fileSize = inspected.sizeBytes,
      rotationDegrees = rotation,
      exists = inspected.exists,
      persistedReadPermission = inspected.persistedReadPermission
    )
  }

  fun inferKind(mimeType: String?, displayName: String): String {
    val mime = mimeType?.lowercase().orEmpty()
    val name = displayName.lowercase()
    return when {
      mime.startsWith("video/") || name.endsWith(".mp4") || name.endsWith(".mov") || name.endsWith(".mkv") || name.endsWith(".webm") -> "video"
      mime.startsWith("audio/") || name.endsWith(".mp3") || name.endsWith(".wav") || name.endsWith(".aac") || name.endsWith(".m4a") || name.endsWith(".flac") -> "audio"
      mime.startsWith("font/") || name.endsWith(".ttf") || name.endsWith(".otf") || name.endsWith(".woff") || name.endsWith(".woff2") -> "font"
      name.endsWith(".cube") || name.endsWith(".3dl") || name.endsWith(".lut") -> "lut"
      else -> "image"
    }
  }

  private fun queryDisplayName(context: Context, uri: Uri): String? {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (index >= 0) {
          return cursor.getString(index)
        }
      }
    }
    return uri.lastPathSegment
  }

  private fun releaseRetriever(retriever: MediaMetadataRetriever) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      retriever.release()
    }
  }
}
