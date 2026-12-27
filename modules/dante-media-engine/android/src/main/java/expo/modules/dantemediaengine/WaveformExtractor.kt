package expo.modules.dantemediaengine

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.max

internal object WaveformExtractor {
  fun extract(context: Context, uriString: String, cachePath: String, buckets: Int = 240): WaveformRecord {
    val cacheFile = File(DiskCache.nativePath(cachePath))
    cacheFile.parentFile?.mkdirs()
    if (cacheFile.exists() && cacheFile.length() > 0) {
      cacheFile.setLastModified(System.currentTimeMillis())
      val cached = JSONObject(cacheFile.readText())
      val peaks = cached.getJSONArray("peaks")
      return WaveformRecord(
        uri = uriString,
        cachePath = cachePath,
        peakCount = peaks.length(),
        peaks = (0 until peaks.length()).map { peaks.getDouble(it) },
        sampleCount = cached.optInt("sampleCount"),
        cached = true
      )
    }

    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    val pcm = ArrayList<Float>(16_384)
    try {
    val uri = Uri.parse(uriString)
    setDataSource(context, extractor, uri, uriString)
    val trackIndex = (0 until extractor.trackCount).firstOrNull { index ->
      extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
    } ?: throw IllegalStateException("No audio track in $uriString")
    extractor.selectTrack(trackIndex)
    val format = extractor.getTrackFormat(trackIndex)
    val mime = format.getString(MediaFormat.KEY_MIME) ?: throw IllegalStateException("Audio mime missing")
    codec = MediaCodec.createDecoderByType(mime)
    codec.configure(format, null, null, 0)
    codec.start()

    val info = MediaCodec.BufferInfo()
    var inputDone = false
    var outputDone = false
    var pcmEncoding = AudioFormat.ENCODING_PCM_16BIT
    var loops = 0
    while (!outputDone && loops < 200_000) {
      loops += 1
      if (!inputDone) {
        val inputIndex = codec.dequeueInputBuffer(10_000)
        if (inputIndex >= 0) {
          val buffer = codec.getInputBuffer(inputIndex)!!
          val sampleSize = extractor.readSampleData(buffer, 0)
          if (sampleSize < 0) {
            codec.queueInputBuffer(inputIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            inputDone = true
          } else {
            codec.queueInputBuffer(inputIndex, 0, sampleSize, extractor.sampleTime, 0)
            extractor.advance()
          }
        }
      }
      when (val outputIndex = codec.dequeueOutputBuffer(info, 10_000)) {
        MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
          val outputFormat = codec.outputFormat
          if (outputFormat.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
            pcmEncoding = outputFormat.getInteger(MediaFormat.KEY_PCM_ENCODING)
          }
        }
        MediaCodec.INFO_TRY_AGAIN_LATER -> Unit
        else -> if (outputIndex >= 0) {
          val output = codec.getOutputBuffer(outputIndex)
          if (output != null && info.size > 0) {
            appendPcm(output, info, pcmEncoding, pcm)
          }
          codec.releaseOutputBuffer(outputIndex, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
            outputDone = true
          }
        }
      }
    }
    } finally {
      try {
        codec?.stop()
      } catch (_: Exception) {
      }
      codec?.release()
      extractor.release()
    }

    val peaks = bucketPeaks(pcm, buckets)
    val payload = JSONObject()
      .put("uri", uriString)
      .put("sampleCount", pcm.size)
      .put("peaks", JSONArray(peaks))
    cacheFile.writeText(payload.toString())
    return WaveformRecord(uriString, cachePath, peaks.size, peaks, pcm.size, false)
  }

  private fun appendPcm(buffer: ByteBuffer, info: MediaCodec.BufferInfo, encoding: Int, out: MutableList<Float>) {
    buffer.position(info.offset)
    buffer.limit(info.offset + info.size)
    buffer.order(ByteOrder.nativeOrder())
    when (encoding) {
      AudioFormat.ENCODING_PCM_FLOAT -> {
        while (buffer.remaining() >= 4) {
          out.add(buffer.float)
        }
      }
      AudioFormat.ENCODING_PCM_8BIT -> {
        while (buffer.remaining() >= 1) {
          out.add(((buffer.get().toInt() and 0xFF) - 128) / 128f)
        }
      }
      else -> {
        while (buffer.remaining() >= 2) {
          out.add(buffer.short / 32768f)
        }
      }
    }
  }

  private fun bucketPeaks(samples: List<Float>, buckets: Int): List<Double> {
    if (samples.isEmpty()) {
      return List(buckets) { 0.0 }
    }
    val peaks = MutableList(buckets) { 0.0 }
    val size = samples.size.toDouble() / buckets
    for (bucket in 0 until buckets) {
      val start = (bucket * size).toInt()
      val end = minOf(samples.size, ((bucket + 1) * size).toInt())
      var peak = 0f
      for (i in start until end) {
        peak = max(peak, abs(samples[i]))
      }
      peaks[bucket] = peak.toDouble()
    }
    return peaks
  }

  private fun setDataSource(context: Context, extractor: MediaExtractor, uri: Uri, uriString: String) {
    if (uri.scheme == "file") {
      extractor.setDataSource(uri.path ?: throw IllegalStateException("Missing path for $uriString"))
    } else {
      context.contentResolver.openFileDescriptor(uri, "r")?.use {
        extractor.setDataSource(it.fileDescriptor)
      } ?: throw IllegalStateException("Could not open $uriString")
    }
  }
}
