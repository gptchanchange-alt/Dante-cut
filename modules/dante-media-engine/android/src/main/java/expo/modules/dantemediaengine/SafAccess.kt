package expo.modules.dantemediaengine

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import androidx.documentfile.provider.DocumentFile

internal object SafAccess {
  const val OPEN_DOCUMENT_REQUEST_CODE = 0xDA7E
  const val CREATE_DOCUMENT_REQUEST_CODE = 0xDA7F

  fun createOpenDocumentIntent(mimeType: String, allowMultiple: Boolean): Intent {
    return Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = mimeType.ifBlank { "*/*" }
      putExtra(
        Intent.EXTRA_MIME_TYPES,
        arrayOf("video/*", "audio/*", "image/*", "font/*", "application/octet-stream", "text/*")
      )
      putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
    }
  }

  fun createCreateDocumentIntent(fileName: String, mimeType: String): Intent {
    return Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = mimeType.ifBlank { "application/json" }
      putExtra(Intent.EXTRA_TITLE, fileName.ifBlank { "project.dcp" })
      addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
      addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
    }
  }

  fun writeText(context: Context, uriString: String, contents: String) {
    val uri = Uri.parse(uriString)
    context.contentResolver.openOutputStream(uri, "wt")?.use { stream ->
      stream.write(contents.toByteArray(Charsets.UTF_8))
      stream.flush()
    } ?: throw IllegalStateException("Could not write $uriString")
    takePersistableWritePermission(context, uri)
  }

  fun readText(context: Context, uriString: String): String {
    val uri = Uri.parse(uriString)
    return context.contentResolver.openInputStream(uri)?.use { stream ->
      stream.readBytes().toString(Charsets.UTF_8)
    } ?: throw IllegalStateException("Could not read $uriString")
  }

  fun copyFileToUri(context: Context, sourcePath: String, uriString: String): String {
    val source = java.io.File(sourcePath)
    if (!source.exists()) {
      throw IllegalStateException("Source file $sourcePath does not exist")
    }
    val uri = Uri.parse(uriString)
    context.contentResolver.openOutputStream(uri, "w")?.use { output ->
      source.inputStream().use { input -> input.copyTo(output) }
    } ?: throw IllegalStateException("Could not write $uriString")
    takePersistableWritePermission(context, uri)
    return uriString
  }

  fun copyToFile(context: Context, uriString: String, destPath: String): String {
    val dest = java.io.File(destPath)
    dest.parentFile?.mkdirs()
    val uri = Uri.parse(uriString)
    context.contentResolver.openInputStream(uri)?.use { input ->
      dest.outputStream().use { output -> input.copyTo(output) }
    } ?: throw IllegalStateException("Could not copy $uriString")
    return dest.absolutePath
  }

  fun takePersistableWritePermission(context: Context, uri: Uri) {
    try {
      context.contentResolver.takePersistableUriPermission(
        uri,
        Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION
      )
    } catch (_: SecurityException) {
      // Temporary grants still allow the current write.
    }
  }

  fun capabilities(context: Context): SafCapabilitiesRecord {
    val intent = createOpenDocumentIntent("*/*", allowMultiple = true)
    val resolvable = intent.resolveActivity(context.packageManager) != null
    return SafCapabilitiesRecord(
      openDocumentAction = Intent.ACTION_OPEN_DOCUMENT,
      openDocumentTreeAction = Intent.ACTION_OPEN_DOCUMENT_TREE,
      persistableReadPermission = true,
      documentUiResolvable = resolvable,
      persistedUriPermissionCount = context.contentResolver.persistedUriPermissions.size
    )
  }

  fun inspect(context: Context, uriString: String): SafDocumentRecord {
    val uri = Uri.parse(uriString)
    val document = DocumentFile.fromSingleUri(context, uri)
    val persisted = context.contentResolver.persistedUriPermissions.any { permission ->
      permission.uri == uri && permission.isReadPermission
    }

    var displayName = document?.name
    var sizeBytes = document?.length()?.takeIf { it >= 0 }
    val mimeType = try {
      document?.type ?: context.contentResolver.getType(uri)
    } catch (_: SecurityException) {
      null
    }

    if (displayName == null || sizeBytes == null) {
      try {
      context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
        val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
        if (cursor.moveToFirst()) {
          if (displayName == null && nameIndex >= 0) {
            displayName = cursor.getString(nameIndex)
          }
          if (sizeBytes == null && sizeIndex >= 0 && !cursor.isNull(sizeIndex)) {
            sizeBytes = cursor.getLong(sizeIndex)
          }
        }
      }
      } catch (_: SecurityException) {
        return SafDocumentRecord(
          uri = uriString,
          displayName = displayName,
          mimeType = mimeType,
          sizeBytes = sizeBytes,
          canRead = false,
          exists = false,
          persistedReadPermission = persisted
        )
      }
    }

    val readable = try {
      document?.canRead() ?: false
    } catch (_: SecurityException) {
      false
    }
    val exists = try {
      document?.exists() ?: false
    } catch (_: SecurityException) {
      false
    }
    return SafDocumentRecord(
      uri = uriString,
      displayName = displayName,
      mimeType = mimeType,
      sizeBytes = sizeBytes,
      canRead = readable,
      exists = exists,
      persistedReadPermission = persisted
    )
  }

  fun takePersistableReadPermission(context: Context, uri: Uri) {
    try {
      context.contentResolver.takePersistableUriPermission(
        uri,
        Intent.FLAG_GRANT_READ_URI_PERMISSION
      )
    } catch (_: SecurityException) {
      // Some providers grant temporary read access without persistable rights.
    }
  }

  fun collectUris(data: Intent?): List<Uri> {
    if (data == null) {
      return emptyList()
    }
    val uris = linkedSetOf<Uri>()
    data.data?.let { uris.add(it) }
    val clipData = data.clipData
    if (clipData != null) {
      for (index in 0 until clipData.itemCount) {
        clipData.getItemAt(index).uri?.let { uris.add(it) }
      }
    }
    return uris.toList()
  }
}
