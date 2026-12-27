package expo.modules.dantemediaengine

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.min

data class PcmAudio(
  val sampleRate: Int,
  val channels: Int,
  val samples: ShortArray
)

object PcmExtractor {
  const val TARGET_RATE = 16_000

  fun extractMono16k(context: Context, uriString: String, maxDurationUs: Long = 0L): PcmAudio {
    val extractor = MediaExtractor()
    var decoder: MediaCodec? = null
    try {
      setDataSource(context, extractor, Uri.parse(uriString), uriString)
      val trackIndex = (0 until extractor.trackCount).firstOrNull { index ->
        extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: throw IllegalStateException("Tidak ada trek audio pada media ini")
      extractor.selectTrack(trackIndex)
      val format = extractor.getTrackFormat(trackIndex)
      val mime = format.getString(MediaFormat.KEY_MIME) ?: throw IllegalStateException("MIME audio tidak diketahui")
      val sourceRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      val sourceChannels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceAtLeast(1)
      decoder = MediaCodec.createDecoderByType(mime)
      decoder.configure(format, null, null, 0)
      decoder.start()
      val pcm = ByteArrayOutputStream()
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      while (!outputDone) {
        if (!inputDone) {
          val inputIndex = decoder.dequeueInputBuffer(10_000)
          if (inputIndex >= 0) {
            val buffer = decoder.getInputBuffer(inputIndex) ?: continue
            val sampleSize = extractor.readSampleData(buffer, 0)
            val sampleTime = extractor.sampleTime
            if (sampleSize < 0 || (maxDurationUs > 0 && sampleTime > maxDurationUs)) {
              decoder.queueInputBuffer(inputIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              decoder.queueInputBuffer(inputIndex, 0, sampleSize, sampleTime, 0)
              extractor.advance()
            }
          }
        }
        val outputIndex = decoder.dequeueOutputBuffer(info, 10_000)
        if (outputIndex >= 0) {
          val buffer = decoder.getOutputBuffer(outputIndex)
          if (buffer != null && info.size > 0) {
            val chunk = ByteArray(info.size)
            buffer.position(info.offset)
            buffer.get(chunk)
            pcm.write(chunk)
          }
          decoder.releaseOutputBuffer(outputIndex, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
            outputDone = true
          }
        }
      }
      val raw = pcm.toByteArray()
      val shorts = ShortArray(raw.size / 2)
      ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(shorts)
      val mono = downmix(shorts, sourceChannels)
      val resampled = resample(mono, sourceRate, TARGET_RATE)
      return PcmAudio(TARGET_RATE, 1, resampled)
    } finally {
      try {
        decoder?.stop()
      } catch (_: Exception) {
      }
      decoder?.release()
      extractor.release()
    }
  }

  private fun downmix(samples: ShortArray, channels: Int): ShortArray {
    if (channels <= 1) return samples
    val frames = samples.size / channels
    val mono = ShortArray(frames)
    for (frame in 0 until frames) {
      var sum = 0
      for (channel in 0 until channels) {
        sum += samples[frame * channels + channel].toInt()
      }
      mono[frame] = (sum / channels).toShort()
    }
    return mono
  }

  private fun resample(samples: ShortArray, sourceRate: Int, targetRate: Int): ShortArray {
    if (sourceRate == targetRate || samples.isEmpty()) return samples
    val ratio = sourceRate.toDouble() / targetRate.toDouble()
    val outLength = ((samples.size / ratio).toInt()).coerceAtLeast(1)
    val output = ShortArray(outLength)
    for (index in 0 until outLength) {
      val source = index * ratio
      val left = source.toInt().coerceIn(0, samples.lastIndex)
      val right = min(left + 1, samples.lastIndex)
      val mix = (source - left).toFloat()
      output[index] = (samples[left] * (1f - mix) + samples[right] * mix).toInt().toShort()
    }
    return output
  }

  private fun setDataSource(context: Context, extractor: MediaExtractor, uri: Uri, uriString: String) {
    if (uriString.startsWith("content://") || uriString.startsWith("file://")) {
      extractor.setDataSource(context, uri, null)
    } else {
      extractor.setDataSource(uriString)
    }
  }
}
