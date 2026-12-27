package expo.modules.dantemediaengine

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

object SegmentExportEngine {
  fun prepareSegments(context: Context, requestJson: String): JSONObject {
    val request = JSONObject(requestJson)
    val outputPath = request.getString("outputPath")
    val clips = collectVideoClips(request)
    val dir = ExportCheckpointStore.jobDir(outputPath)
    val completed = ExportCheckpointStore.completedSegmentPaths(outputPath).toMutableList()
    clips.forEachIndexed { index, clip ->
      val segment = File(dir, "segment_%03d.mp4".format(index))
      if (segment.exists() && segment.length() > 0) {
        if (!completed.contains(segment.absolutePath)) {
          ExportCheckpointStore.markSegment(outputPath, index, segment.absolutePath, clips.size)
        }
        return@forEachIndexed
      }
      exportClip(context, clip, segment.absolutePath)
      ExportCheckpointStore.markSegment(outputPath, index, segment.absolutePath, clips.size)
    }
    val paths = ExportCheckpointStore.completedSegmentPaths(outputPath)
    return JSONObject()
      .put("totalSegments", clips.size)
      .put("completedSegments", paths.size)
      .put("paths", JSONArray(paths))
      .put(
        "message",
        if (paths.size >= clips.size && clips.isNotEmpty()) {
          "Semua segmen tersimpan. Jika ekspor terputus, Dante Cut dapat menggabungkan segmen yang selesai."
        } else {
          "Menyimpan progres segmen ${paths.size} dari ${clips.size}."
        }
      )
  }

  fun concatIfComplete(context: Context, requestJson: String): String? {
    val request = JSONObject(requestJson)
    val outputPath = request.getString("outputPath")
    val clips = collectVideoClips(request)
    val paths = ExportCheckpointStore.completedSegmentPaths(outputPath)
    if (clips.isEmpty() || paths.size < clips.size) return null
    val output = File(outputPath)
    if (output.exists() && output.length() > 0) return output.absolutePath
    concat(context, paths, output.absolutePath)
    return if (output.exists()) output.absolutePath else null
  }

  private fun collectVideoClips(request: JSONObject): List<JSONObject> {
    val clips = mutableListOf<JSONObject>()
    fun scan(array: JSONArray?) {
      if (array == null) return
      for (index in 0 until array.length()) {
        val item = array.getJSONObject(index)
        if (item.has("clips")) scan(item.optJSONArray("clips"))
        else if (item.optString("uri").isNotBlank()) clips.add(item)
      }
    }
    scan(request.optJSONArray("videoTracks"))
    if (clips.isEmpty()) scan(request.optJSONArray("videoClips"))
    return clips.sortedBy { it.optLong("timelineStartUs") }
  }

  private fun exportClip(context: Context, clip: JSONObject, outputPath: String) {
    val output = File(outputPath)
    output.parentFile?.mkdirs()
    if (output.exists()) output.delete()
    val latch = CountDownLatch(1)
    val error = AtomicReference<String?>(null)
    Handler(Looper.getMainLooper()).post {
      val media = MediaItem.Builder()
        .setUri(Uri.parse(clip.optString("uri")))
        .setClippingConfiguration(
          MediaItem.ClippingConfiguration.Builder()
            .setStartPositionUs(clip.optLong("inUs"))
            .setEndPositionUs(
              clip.optLong("outUs").takeIf { it > clip.optLong("inUs") }
                ?: (clip.optLong("inUs") + clip.optLong("durationUs"))
            )
            .build()
        )
        .build()
      val edited = EditedMediaItem.Builder(media).build()
      val composition = Composition.Builder(EditedMediaItemSequence.Builder(edited).build())
        .setHdrMode(HdrToneMap.preferredMode())
        .build()
      val transformer = Transformer.Builder(context).build()
      transformer.addListener(object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          latch.countDown()
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
          error.set(exportException.message ?: "Segment export failed")
          latch.countDown()
        }
      })
      transformer.start(composition, output.absolutePath)
    }
    if (!latch.await(180, TimeUnit.SECONDS)) {
      throw IllegalStateException("Ekspor segmen melebihi batas waktu")
    }
    error.get()?.let { throw IllegalStateException(it) }
  }

  private fun concat(context: Context, paths: List<String>, outputPath: String) {
    val latch = CountDownLatch(1)
    val error = AtomicReference<String?>(null)
    Handler(Looper.getMainLooper()).post {
      val items = paths.map { path ->
        EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(File(path)))).build()
      }
      val composition = Composition.Builder(EditedMediaItemSequence.Builder(items).build())
        .setHdrMode(HdrToneMap.fallbackMode())
        .build()
      val transformer = Transformer.Builder(context).build()
      transformer.addListener(object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          latch.countDown()
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
          error.set(exportException.message ?: "Concat failed")
          latch.countDown()
        }
      })
      transformer.start(composition, outputPath)
    }
    if (!latch.await(180, TimeUnit.SECONDS)) {
      throw IllegalStateException("Penggabungan segmen melebihi batas waktu")
    }
    error.get()?.let { throw IllegalStateException(it) }
  }
}
