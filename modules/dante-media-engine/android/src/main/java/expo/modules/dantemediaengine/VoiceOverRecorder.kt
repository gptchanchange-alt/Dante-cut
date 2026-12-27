package expo.modules.dantemediaengine

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import java.io.File

internal object VoiceOverRecorder {
  private var recorder: MediaRecorder? = null
  private var outputPath: String? = null

  fun start(context: Context, outputPath: String): VoiceOverRecord {
    stopQuietly()
    val file = File(outputPath)
    file.parentFile?.mkdirs()
    val mediaRecorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      MediaRecorder(context)
    } else {
      @Suppress("DEPRECATION")
      MediaRecorder()
    }
    mediaRecorder.setAudioSource(MediaRecorder.AudioSource.MIC)
    mediaRecorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
    mediaRecorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
    mediaRecorder.setAudioSamplingRate(48_000)
    mediaRecorder.setAudioEncodingBitRate(128_000)
    mediaRecorder.setOutputFile(file.absolutePath)
    mediaRecorder.prepare()
    mediaRecorder.start()
    recorder = mediaRecorder
    this.outputPath = file.absolutePath
    return VoiceOverRecord(recording = true, outputPath = file.absolutePath, durationHintMs = 0)
  }

  fun stop(): VoiceOverRecord {
    val path = outputPath
    val active = recorder
    if (active == null || path == null) {
      return VoiceOverRecord(recording = false, outputPath = path, durationHintMs = 0)
    }
    try {
      active.stop()
    } finally {
      active.reset()
      active.release()
      recorder = null
    }
    val file = File(path)
    return VoiceOverRecord(
      recording = false,
      outputPath = path,
      durationHintMs = if (file.exists()) file.length() else 0
    )
  }

  private fun stopQuietly() {
    try {
      recorder?.stop()
    } catch (_: Exception) {
    }
    recorder?.release()
    recorder = null
  }
}
