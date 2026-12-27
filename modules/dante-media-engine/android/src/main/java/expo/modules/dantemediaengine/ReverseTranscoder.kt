package expo.modules.dantemediaengine

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Media3 Transformer does not reverse a clip in place. This hook extracts frames from the
 * end of the source toward the start and writes a reverse-frame manifest that preview and
 * the later export encoder can consume.
 */
internal object ReverseTranscoder {
  fun enqueue(context: Context, uriString: String, outputDir: String, stepUs: Long = 66_666L): ReverseHookRecord {
    val directory = File(outputDir)
    directory.mkdirs()
    val retriever = MediaMetadataRetriever()
    val frames = JSONArray()
    try {
      retriever.setDataSource(context, Uri.parse(uriString))
      val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      var timeUs = durationMs * 1000
      var index = 0
      while (timeUs >= 0) {
        val framePath = File(directory, "rev_${index.toString().padStart(5, '0')}.jpg").absolutePath
        FrameExtractor.extractFrame(context, uriString, framePath, timeUs, "jpeg")
        frames.put(JSONObject().put("index", index).put("sourceTimeUs", timeUs).put("path", framePath))
        timeUs -= stepUs
        index += 1
        if (index > 900) break
      }
    } finally {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        retriever.release()
      }
    }
    val manifest = File(directory, "reverse-manifest.json")
    manifest.writeText(
      JSONObject()
        .put("uri", uriString)
        .put("frameCount", frames.length())
        .put("frames", frames)
        .put("exportHook", "Media3 export must encode these reversed frames; Transformer has no reverse flag.")
        .toString()
    )
    return ReverseHookRecord(
      uri = uriString,
      manifestPath = manifest.absolutePath,
      frameCount = frames.length(),
      pipeline = "reverse-frame-manifest"
    )
  }
}
