package expo.modules.dantemediaengine

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

object ExportCheckpointStore {
  fun jobDir(outputPath: String): File {
    val output = File(outputPath)
    return File(output.parentFile ?: output, "dante-export-checkpoints").apply { mkdirs() }
  }

  fun stateFile(outputPath: String): File = File(jobDir(outputPath), "job-state.json")

  fun persist(outputPath: String, payload: JSONObject) {
    val file = stateFile(outputPath)
    file.parentFile?.mkdirs()
    file.writeText(payload.toString())
  }

  fun load(outputPath: String): JSONObject? {
    val file = stateFile(outputPath)
    if (!file.exists()) return null
    return try {
      JSONObject(file.readText())
    } catch (_: Exception) {
      null
    }
  }

  fun markSegment(outputPath: String, index: Int, segmentPath: String, total: Int) {
    val current = load(outputPath) ?: JSONObject()
    val completed = current.optJSONArray("completedSegments") ?: JSONArray()
    var exists = false
    for (i in 0 until completed.length()) {
      if (completed.getJSONObject(i).optInt("index") == index) {
        exists = true
        break
      }
    }
    if (!exists) {
      completed.put(JSONObject().put("index", index).put("path", segmentPath).put("completedAt", System.currentTimeMillis()))
    }
    current.put("outputPath", outputPath)
    current.put("totalSegments", total)
    current.put("completedSegments", completed)
    current.put("status", if (completed.length() >= total) "segments-complete" else "running")
    current.put(
      "message",
      if (completed.length() >= total) {
        "Semua segmen ekspor selesai. Menggabungkan hasil akhir."
      } else {
        "Segmen ${completed.length()} dari $total selesai. Ekspor dapat dilanjutkan jika terputus."
      }
    )
    persist(outputPath, current)
  }

  fun completedSegmentPaths(outputPath: String): List<String> {
    val current = load(outputPath) ?: return emptyList()
    val completed = current.optJSONArray("completedSegments") ?: return emptyList()
    return (0 until completed.length()).mapNotNull { index ->
      val path = completed.getJSONObject(index).optString("path")
      if (path.isNotBlank() && File(path).exists() && File(path).length() > 0) path else null
    }
  }

  fun clear(outputPath: String) {
    jobDir(outputPath).deleteRecursively()
  }
}
