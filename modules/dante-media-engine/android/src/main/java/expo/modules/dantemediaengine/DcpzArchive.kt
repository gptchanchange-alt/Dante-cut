package expo.modules.dantemediaengine

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

object DcpzArchive {
  fun pack(outputPath: String, filesJson: String, includeMedia: Boolean): DcpzPackRecord {
    val files = JSONArray(filesJson)
    val output = File(outputPath)
    output.parentFile?.mkdirs()
    val packed = mutableListOf<Pair<String, ByteArray>>()
    for (index in 0 until files.length()) {
      val item = files.getJSONObject(index)
      val archivePath = item.getString("path")
      val data = if (item.has("contents")) {
        item.getString("contents").toByteArray(Charsets.UTF_8)
      } else {
        val source = File(item.getString("sourcePath"))
        if (!source.exists()) {
          throw IllegalStateException("Cannot pack missing file ${source.absolutePath}")
        }
        source.readBytes()
      }
      packed.add(archivePath to data)
    }
    val manifestFiles = JSONArray()
    packed.forEach { (name, data) ->
      manifestFiles.put(
        JSONObject()
          .put("path", name)
          .put("sha256", sha256(data))
          .put("bytes", data.size)
      )
    }
    val manifest = JSONObject()
      .put("format", "dante-cut-package")
      .put("schemaVersion", 1)
      .put("appSchemaVersion", 4)
      .put("includeMedia", includeMedia)
      .put("files", manifestFiles)
      .toString()
    ZipOutputStream(output.outputStream()).use { zip ->
      write(zip, "manifest.json", manifest.toByteArray())
      packed.forEach { (name, data) -> write(zip, name, data) }
    }
    return DcpzPackRecord(path = output.absolutePath, fileCount = packed.size + 1, bytes = output.length())
  }

  fun unpack(archivePath: String, outputDir: String): DcpzUnpackRecord {
    val dest = File(outputDir)
    dest.mkdirs()
    val extracted = mutableListOf<String>()
    ZipInputStream(File(archivePath).inputStream()).use { zip ->
      var entry = zip.nextEntry
      while (entry != null) {
        if (entry.name.contains("..")) {
          throw IllegalStateException("Refusing to extract unsafe path ${entry.name}")
        }
        val target = File(dest, entry.name)
        target.parentFile?.mkdirs()
        target.outputStream().use { zip.copyTo(it) }
        extracted.add(entry.name)
        zip.closeEntry()
        entry = zip.nextEntry
      }
    }
    val manifestFile = File(dest, "manifest.json")
    if (!manifestFile.exists()) throw IllegalStateException(".dcpz package is missing manifest.json")
    val manifest = JSONObject(manifestFile.readText())
    if (manifest.optString("format") != "dante-cut-package") {
      throw IllegalStateException("File is not a Dante Cut .dcpz package")
    }
    if (manifest.optInt("schemaVersion", 1) > 1) {
      throw IllegalStateException("Unsupported .dcpz schema ${manifest.optInt("schemaVersion")}")
    }
    val files = manifest.optJSONArray("files") ?: JSONArray()
    for (index in 0 until files.length()) {
      val item = files.getJSONObject(index)
      val file = File(dest, item.getString("path"))
      if (!file.exists()) throw IllegalStateException("Missing packaged file ${item.getString("path")}")
      if (sha256(file.readBytes()) != item.getString("sha256")) {
        throw IllegalStateException("Checksum mismatch for ${item.getString("path")}")
      }
    }
    val project = File(dest, "project.dcp")
    if (!project.exists()) throw IllegalStateException(".dcpz package is missing project.dcp")
    return DcpzUnpackRecord(
      outputDir = dest.absolutePath,
      fileCount = extracted.size,
      projectPath = project.absolutePath,
      projectJson = project.readText(),
      valid = true
    )
  }

  private fun write(zip: ZipOutputStream, name: String, data: ByteArray) {
    zip.putNextEntry(ZipEntry(name))
    zip.write(data)
    zip.closeEntry()
  }

  private fun sha256(data: ByteArray): String {
    return MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }
  }
}
