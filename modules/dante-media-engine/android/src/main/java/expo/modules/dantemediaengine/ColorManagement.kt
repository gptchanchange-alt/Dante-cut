package expo.modules.dantemediaengine

object ColorManagement {
  fun metadata(source: String, output: String, gamma: Float): ColorMetadataRecord {
    val normalizedSource = when (source.lowercase()) {
      "bt601", "bt.601" -> "BT601"
      "srgb" -> "SRGB"
      else -> "BT709"
    }
    val normalizedOutput = when (output.lowercase()) {
      "srgb" -> "SRGB"
      "bt601", "bt.601" -> "BT601"
      else -> "BT709"
    }
    return ColorMetadataRecord(
      sourceProfile = normalizedSource,
      workingSpace = "BT709",
      outputProfile = normalizedOutput,
      gamma = if (gamma > 0f) gamma else if (normalizedOutput == "SRGB") 2.2f else 2.4f,
      colorRange = "LIMITED",
      hdrEnabled = false,
      hdrValidated = false
    )
  }
}
