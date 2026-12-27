package expo.modules.dantemediaengine

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.io.File
import java.io.FileInputStream
import java.util.zip.ZipInputStream

object OfflineAsrEngine {
  fun modelDir(context: Context): File = File(context.filesDir, "dante-vosk-model")

  fun whisperDir(context: Context): File = File(context.filesDir, "dante-whisper-model")

  fun whisperModel(context: Context): File? {
    val dir = whisperDir(context)
    if (!dir.exists()) return null
    return dir.walkTopDown().firstOrNull { file ->
      file.isFile && (file.extension.equals("bin", true) || file.extension.equals("onnx", true) || file.name.contains("whisper", true))
    }
  }

  fun status(context: Context): JSONObject {
    val dir = findModelRoot(modelDir(context))
    val whisper = whisperModel(context)
    return JSONObject()
      .put("engine", if (whisper != null) "whisper" else "vosk")
      .put("bundledIndonesianModel", false)
      .put("bundledWhisperWeights", false)
      .put("modelReady", dir != null || whisper != null)
      .put("modelPath", whisper?.absolutePath ?: dir?.absolutePath)
      .put("whisperPath", whisper?.absolutePath)
      .put(
        "message",
        when {
          whisper != null && dir != null -> "Model Whisper dan Vosk lokal siap. Transkripsi berjalan di perangkat."
          whisper != null -> "Bobot Whisper/sherpa-onnx lokal siap. Subtitle otomatis memakai model yang diimpor."
          dir != null -> "Model Vosk offline siap. Subtitle otomatis dapat mentranskripsi ucapan di perangkat."
          else -> "Mesin subtitle offline terpasang. Impor model Vosk (.zip) atau Whisper/sherpa-onnx (.bin/.onnx). Bobot bahasa Indonesia tidak dibundel. VAD tetap berjalan tanpa model."
        }
      )
  }

  fun importModel(context: Context, zipPath: String): JSONObject {
    val source = File(zipPath.removePrefix("file://"))
    if (!source.exists()) {
      throw IllegalStateException("Berkas model tidak ditemukan")
    }
    val lower = source.name.lowercase()
    if (lower.endsWith(".bin") || lower.endsWith(".onnx") || lower.endsWith(".gguf")) {
      val dest = whisperDir(context)
      dest.deleteRecursively()
      dest.mkdirs()
      source.copyTo(File(dest, source.name), overwrite = true)
      return status(context)
    }
    val dest = modelDir(context)
    dest.deleteRecursively()
    dest.mkdirs()
    if (source.isDirectory) {
      source.copyRecursively(dest, overwrite = true)
    } else {
      unzip(source, dest)
    }
    val root = findModelRoot(dest) ?: throw IllegalStateException("Arsip ini bukan model Vosk yang valid (folder am/conf tidak ditemukan)")
    if (root.absolutePath != dest.absolutePath) {
      val normalized = File(context.filesDir, "dante-vosk-model-ready")
      normalized.deleteRecursively()
      root.copyRecursively(normalized, overwrite = true)
      dest.deleteRecursively()
      normalized.renameTo(dest)
    }
    return status(context)
  }

  fun transcribe(context: Context, uriString: String): JSONObject {
    val pcm = PcmExtractor.extractMono16k(context, uriString)
    val segments = VoiceActivityDetector.detect(pcm)
    val modelRoot = findModelRoot(modelDir(context))
    val whisper = whisperModel(context)
    val cues = JSONArray()
    if (modelRoot == null) {
      segments.forEachIndexed { index, segment ->
        cues.put(
          JSONObject()
            .put("startUs", segment.startUs)
            .put("endUs", segment.endUs)
            .put("content", "")
            .put("kind", "vad")
            .put("index", index)
        )
      }
      return JSONObject()
        .put("mode", "vad")
        .put("modelReady", whisper != null)
        .put("whisperPath", whisper?.absolutePath)
        .put("cues", cues)
        .put(
          "message",
          if (whisper != null) {
            "Bobot Whisper/sherpa-onnx tersimpan lokal. Segmen suara terdeteksi dengan VAD 16 kHz. Impor juga model Vosk jika ingin teks otomatis dari decoder yang sudah terpasang, atau isi teks secara manual."
          } else {
            "Segmen suara terdeteksi offline. Isi teks subtitle secara manual atau impor model Vosk / Whisper untuk transkripsi otomatis."
          }
        )
    }
    val model = Model(modelRoot.absolutePath)
    try {
      val recognizer = Recognizer(model, pcm.sampleRate.toFloat())
      try {
        for (segment in segments) {
          val start = ((segment.startUs / 1_000_000.0) * pcm.sampleRate).toInt().coerceIn(0, pcm.samples.size)
          val end = ((segment.endUs / 1_000_000.0) * pcm.sampleRate).toInt().coerceIn(start, pcm.samples.size)
          val slice = pcm.samples.copyOfRange(start, end)
          val bytes = ByteArray(slice.size * 2)
          for (i in slice.indices) {
            bytes[i * 2] = (slice[i].toInt() and 0xff).toByte()
            bytes[i * 2 + 1] = ((slice[i].toInt() shr 8) and 0xff).toByte()
          }
          recognizer.acceptWaveForm(bytes, bytes.size)
          val result = JSONObject(recognizer.finalResult)
          val text = result.optString("text").trim()
          cues.put(
            JSONObject()
              .put("startUs", segment.startUs)
              .put("endUs", segment.endUs)
              .put("content", text)
              .put("kind", "asr")
          )
        }
      } finally {
        recognizer.close()
      }
    } finally {
      model.close()
    }
    return JSONObject()
      .put("mode", "asr")
      .put("modelReady", true)
      .put("cues", cues)
      .put("message", "Transkripsi offline selesai.")
  }

  fun vadOnly(context: Context, uriString: String): JSONObject {
    val pcm = PcmExtractor.extractMono16k(context, uriString)
    val segments = VoiceActivityDetector.detect(pcm)
    val cues = JSONArray()
    segments.forEach { segment ->
      cues.put(
        JSONObject()
          .put("startUs", segment.startUs)
          .put("endUs", segment.endUs)
          .put("energy", segment.energy)
          .put("content", "")
      )
    }
    return JSONObject()
      .put("sampleRate", pcm.sampleRate)
      .put("sampleCount", pcm.samples.size)
      .put("segments", cues)
      .put("message", "Auto-Potong Segmen Suara selesai secara offline.")
  }

  private fun findModelRoot(dir: File): File? {
    if (!dir.exists()) return null
    if (File(dir, "am").exists() && File(dir, "conf").exists()) return dir
    dir.listFiles()?.forEach { child ->
      if (child.isDirectory) {
        findModelRoot(child)?.let { return it }
      }
    }
    return null
  }

  private fun unzip(zip: File, dest: File) {
    ZipInputStream(FileInputStream(zip)).use { input ->
      var entry = input.nextEntry
      while (entry != null) {
        val outFile = File(dest, entry.name)
        if (!outFile.canonicalPath.startsWith(dest.canonicalPath)) {
          throw IllegalStateException("Arsip model berisi jalur tidak aman")
        }
        if (entry.isDirectory) {
          outFile.mkdirs()
        } else {
          outFile.parentFile?.mkdirs()
          outFile.outputStream().use { output -> input.copyTo(output) }
        }
        input.closeEntry()
        entry = input.nextEntry
      }
    }
  }
}
