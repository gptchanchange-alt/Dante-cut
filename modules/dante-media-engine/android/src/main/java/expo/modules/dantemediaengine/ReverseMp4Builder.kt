package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import java.io.File

/**
 * Builds a real reversed MP4 from decoded frames so Media3 export can play the clip backward.
 */
internal object ReverseMp4Builder {
  fun reverseClip(context: Context, uriString: String, inUs: Long, outUs: Long, output: File, fps: Int = 15): File {
    output.parentFile?.mkdirs()
    if (output.exists()) output.delete()
    val start = inUs.coerceAtLeast(0)
    val end = if (outUs > start) outUs else start + 1_000_000
    val stepUs = (1_000_000L / fps.coerceIn(8, 30))
    val frames = mutableListOf<File>()
    val directory = File(output.parentFile, output.nameWithoutExtension + "-frames")
    directory.mkdirs()
    var timeUs = end
    var index = 0
    while (timeUs >= start && index < 900) {
      val framePath = File(directory, "rev_${index.toString().padStart(5, '0')}.jpg")
      FrameExtractor.extractFrame(context, uriString, framePath.absolutePath, timeUs, "jpeg")
      if (framePath.exists() && framePath.length() > 0) {
        frames.add(framePath)
      }
      timeUs -= stepUs
      index += 1
    }
    if (frames.isEmpty()) {
      throw IllegalStateException("Tidak ada frame untuk memutar balik klip")
    }
    encodeJpegSequence(frames, output, fps)
    directory.deleteRecursively()
    return output
  }

  private fun encodeJpegSequence(frames: List<File>, output: File, fps: Int) {
    val first = BitmapFactory.decodeFile(frames.first().absolutePath)
      ?: throw IllegalStateException("Frame balik tidak dapat dibaca")
    val width = first.width - (first.width % 2)
    val height = first.height - (first.height % 2)
    first.recycle()
    val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
      setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar)
      setInteger(MediaFormat.KEY_BIT_RATE, 4_000_000)
      setInteger(MediaFormat.KEY_FRAME_RATE, fps)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
    }
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
    codec.start()
    val muxer = MediaMuxer(output.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    val mux = MuxState()
    val info = MediaCodec.BufferInfo()
    val frameDurationUs = 1_000_000L / fps
    try {
      frames.forEachIndexed { index, file ->
        val bitmap = BitmapFactory.decodeFile(file.absolutePath) ?: return@forEachIndexed
        val scaled = if (bitmap.width != width || bitmap.height != height) {
          Bitmap.createScaledBitmap(bitmap, width, height, true)
        } else {
          bitmap
        }
        val inputIndex = codec.dequeueInputBuffer(100_000)
        if (inputIndex >= 0) {
          val input = codec.getInputBuffer(inputIndex) ?: return@forEachIndexed
          input.clear()
          val yuv = bitmapToNv12(scaled, width, height)
          input.put(yuv)
          codec.queueInputBuffer(inputIndex, 0, yuv.size, index * frameDurationUs, 0)
        }
        drain(codec, muxer, info, false, mux)
        if (scaled !== bitmap) scaled.recycle()
        bitmap.recycle()
      }
      val inputIndex = codec.dequeueInputBuffer(100_000)
      if (inputIndex >= 0) {
        codec.queueInputBuffer(inputIndex, 0, 0, frames.size * frameDurationUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
      }
      drain(codec, muxer, info, true, mux)
    } finally {
      try {
        codec.stop()
      } catch (_: Exception) {
      }
      codec.release()
      if (mux.started) {
        try {
          muxer.stop()
        } catch (_: Exception) {
        }
      }
      muxer.release()
    }
    if (!output.exists() || output.length() <= 0L || mux.track < 0) {
      throw IllegalStateException("Encoder putar balik gagal menulis MP4")
    }
  }

  private class MuxState {
    var track: Int = -1
    var started: Boolean = false
  }

  private fun drain(codec: MediaCodec, muxer: MediaMuxer, info: MediaCodec.BufferInfo, end: Boolean, mux: MuxState) {
    var idle = 0
    while (true) {
      val outputIndex = codec.dequeueOutputBuffer(info, if (end) 100_000 else 0)
      if (outputIndex == MediaCodec.INFO_TRY_AGAIN_LATER) {
        if (!end) break
        idle += 1
        if (idle > 40) break
        continue
      }
      if (outputIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
        mux.track = muxer.addTrack(codec.outputFormat)
        muxer.start()
        mux.started = true
        continue
      }
      if (outputIndex >= 0) {
        val encoded = codec.getOutputBuffer(outputIndex)
        if (encoded != null && info.size > 0 && mux.started) {
          encoded.position(info.offset)
          encoded.limit(info.offset + info.size)
          muxer.writeSampleData(mux.track, encoded, info)
        }
        codec.releaseOutputBuffer(outputIndex, false)
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
      }
    }
  }

  private fun bitmapToNv12(bitmap: Bitmap, width: Int, height: Int): ByteArray {
    val argb = IntArray(width * height)
    bitmap.getPixels(argb, 0, width, 0, 0, width, height)
    val yuv = ByteArray(width * height * 3 / 2)
    var yIndex = 0
    var uvIndex = width * height
    for (y in 0 until height) {
      for (x in 0 until width) {
        val color = argb[y * width + x]
        val r = (color shr 16) and 0xff
        val g = (color shr 8) and 0xff
        val b = color and 0xff
        val yValue = ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
        yuv[yIndex++] = yValue.coerceIn(0, 255).toByte()
        if (y % 2 == 0 && x % 2 == 0 && uvIndex + 1 < yuv.size) {
          val u = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
          val v = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
          yuv[uvIndex++] = u.coerceIn(0, 255).toByte()
          yuv[uvIndex++] = v.coerceIn(0, 255).toByte()
        }
      }
    }
    return yuv
  }

  fun rewriteReversedClips(context: Context, request: org.json.JSONObject) {
    val tracks = request.optJSONArray("videoTracks") ?: return
    val cache = File(context.cacheDir, "dante-reverse")
    cache.mkdirs()
    for (trackIndex in 0 until tracks.length()) {
      val clips = tracks.getJSONObject(trackIndex).optJSONArray("clips") ?: continue
      for (clipIndex in 0 until clips.length()) {
        val clip = clips.getJSONObject(clipIndex)
        val effects = org.json.JSONObject(clip.optString("effectsJson", "{}"))
        if (!effects.optBoolean("reverse", false)) continue
        val uri = clip.optString("uri")
        if (uri.isBlank()) continue
        val output = File(cache, "${clip.optString("id", "clip")}-reverse.mp4")
        reverseClip(context, uri, clip.optLong("inUs"), clip.optLong("outUs"), output)
        val durationUs = clip.optLong("durationUs")
        clip.put("uri", Uri.fromFile(output).toString())
        clip.put("inUs", 0)
        clip.put("outUs", durationUs)
        effects.put("reverse", false)
        clip.put("effectsJson", effects.toString())
      }
    }
  }
}
