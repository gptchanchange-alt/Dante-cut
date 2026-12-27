package expo.modules.dantemediaengine

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.io.IOException

internal object MediaExtractorProbe {
  fun probe(context: Context, uriString: String): MediaProbeRecord {
    val uri = Uri.parse(uriString)
    val extractor = MediaExtractor()
    try {
      setDataSource(context, extractor, uri, uriString)
      val tracks = (0 until extractor.trackCount).map { index ->
        toTrack(index, extractor.getTrackFormat(index))
      }
      return MediaProbeRecord(
        uri = uriString,
        trackCount = tracks.size,
        tracks = tracks
      )
    } finally {
      extractor.release()
    }
  }

  private fun setDataSource(
    context: Context,
    extractor: MediaExtractor,
    uri: Uri,
    uriString: String
  ) {
    when (uri.scheme) {
      "file" -> {
        val path = uri.path ?: throw IOException("File URI has no path: $uriString")
        extractor.setDataSource(path)
      }
      else -> {
        context.contentResolver.openFileDescriptor(uri, "r")?.use { descriptor ->
          extractor.setDataSource(descriptor.fileDescriptor)
        } ?: throw IOException("ContentResolver could not open $uriString")
      }
    }
  }

  private fun toTrack(index: Int, format: MediaFormat): MediaTrackRecord {
    return MediaTrackRecord(
      index = index,
      mimeType = format.stringOrNull(MediaFormat.KEY_MIME),
      language = format.stringOrNull(MediaFormat.KEY_LANGUAGE),
      durationUs = format.longOrNull(MediaFormat.KEY_DURATION),
      width = format.intOrNull(MediaFormat.KEY_WIDTH),
      height = format.intOrNull(MediaFormat.KEY_HEIGHT),
      frameRate = format.frameRateOrNull(),
      rotationDegrees = format.intOrNull(MediaFormat.KEY_ROTATION),
      channelCount = format.intOrNull(MediaFormat.KEY_CHANNEL_COUNT),
      sampleRate = format.intOrNull(MediaFormat.KEY_SAMPLE_RATE),
      bitrate = format.intOrNull(MediaFormat.KEY_BIT_RATE)
    )
  }

  private fun MediaFormat.stringOrNull(key: String): String? {
    return if (containsKey(key)) getString(key) else null
  }

  private fun MediaFormat.intOrNull(key: String): Int? {
    return if (containsKey(key)) getInteger(key) else null
  }

  private fun MediaFormat.longOrNull(key: String): Long? {
    return if (containsKey(key)) getLong(key) else null
  }

  private fun MediaFormat.frameRateOrNull(): Double? {
    if (!containsKey(MediaFormat.KEY_FRAME_RATE)) {
      return null
    }
    return try {
      getFloat(MediaFormat.KEY_FRAME_RATE).toDouble()
    } catch (_: ClassCastException) {
      getInteger(MediaFormat.KEY_FRAME_RATE).toDouble()
    }
  }
}
