package expo.modules.dantemediaengine

import android.graphics.Color
import androidx.media3.common.Effect
import androidx.media3.effect.AlphaScale
import androidx.media3.effect.Crop
import androidx.media3.effect.ScaleAndRotateTransformation
import org.json.JSONObject

/**
 * Shared preview + Phase 10 export effect chain.
 * HDR stays disabled: every GlEffect is constructed with useHdr=false.
 */
object DanteEffectChainFactory {
  fun videoEffects(json: JSONObject, timeSeconds: Float = 0f): List<Effect> {
    val effects = mutableListOf<Effect>()
    val stack = json.optJSONArray("effects")
    if (stack != null) {
      for (index in 0 until stack.length()) {
        val item = stack.optJSONObject(index) ?: continue
        val kind = item.optString("kind")
        if (kind == "blur") {
          val radius = item.optJSONObject("uniforms")?.optDouble("u_radius", 4.0)?.toFloat() ?: 4f
          val intensity = item.optJSONObject("uniforms")?.optDouble("uIntensity", 1.0)?.toFloat() ?: 1f
          effects.add(DanteNamedGlEffect(NamedEffectParams("blur", intensity, timeSeconds, mapOf("radius" to radius), "horizontal")))
          effects.add(DanteNamedGlEffect(NamedEffectParams("blur", intensity, timeSeconds, mapOf("radius" to radius), "vertical")))
        } else if (kind.isNotBlank()) {
          effects.add(namedEffectFromJson(item, timeSeconds))
        }
      }
    }
    val blendMode = json.optString("blendMode", "normal")
    if (blendMode.isNotBlank() && blendMode != "normal") {
      effects.add(BlendGlEffect(blendModeCode(blendMode), json.optDouble("opacity", 1.0).toFloat()))
    }
    effects.add(colorGradeFromJson(json))
    val lutPath = json.optString("lutPath")
    val lutIntensity = json.optDouble("lutIntensity", 0.0).toFloat()
    if (lutPath.isNotBlank() && lutPath != "null" && lutIntensity > 0f) {
      effects.add(LutGlEffect(lutPath, lutIntensity))
    }
    transitionFromJson(json.optJSONObject("transition"))?.let { effects.add(it) }
    backgroundRemovalFromJson(json.optJSONObject("backgroundRemoval"))?.let { effects.add(it) }
    frameBlendFromJson(json)?.let { effects.add(it) }
    return effects
  }

  private fun frameBlendFromJson(json: JSONObject): DanteFrameBlendEffect? {
    val enabled = json.optBoolean("frameBlendEnabled", false)
    val amount = json.optDouble("frameBlendAmount", 0.0).toFloat()
    if (!enabled || amount <= 0.01f) return null
    return DanteFrameBlendEffect(true, amount)
  }

  private fun backgroundRemovalFromJson(json: JSONObject?): DanteBackgroundRemovalEffect? {
    if (json == null || !json.optBoolean("enabled", false)) return null
    val fill = parseHex(json.optString("fillColor", "#000000"))
    return DanteBackgroundRemovalEffect(
      BackgroundRemovalParams(
        enabled = true,
        mode = json.optString("mode", "blur"),
        fillR = fill[0],
        fillG = fill[1],
        fillB = fill[2],
        maskPath = json.optString("maskPath").ifBlank { null },
        maskDir = json.optString("maskDir").ifBlank { null },
        maskFps = json.optInt("maskFps", 15).coerceIn(8, 30),
        feather = json.optDouble("feather", 0.12).toFloat()
      )
    )
  }

  fun exportVideoEffects(videoEffectsJson: String): List<Effect> {
    val json = JSONObject(videoEffectsJson.ifBlank { "{}" })
    val effects = mutableListOf<Effect>()
    effects.addAll(transformEffects(json))
    effects.addAll(videoEffects(json))
    return effects
  }

  fun transformEffects(json: JSONObject): List<Effect> {
    val effects = mutableListOf<Effect>()
    val crop = json.optJSONObject("crop")
    if (crop != null) {
      val x = crop.optDouble("x", 0.0).toFloat()
      val y = crop.optDouble("y", 0.0).toFloat()
      val w = crop.optDouble("w", 1.0).toFloat().coerceIn(0.01f, 1f)
      val h = crop.optDouble("h", 1.0).toFloat().coerceIn(0.01f, 1f)
      val left = x * 2f - 1f
      val right = (x + w) * 2f - 1f
      val top = 1f - y * 2f
      val bottom = 1f - (y + h) * 2f
      if (x > 0f || y > 0f || w < 1f || h < 1f) {
        effects.add(Crop(left, right, bottom, top))
      }
    }
    val scaleX = json.optDouble("scaleX", 1.0).toFloat() * if (json.optBoolean("flipH")) -1f else 1f
    val scaleY = json.optDouble("scaleY", 1.0).toFloat() * if (json.optBoolean("flipV")) -1f else 1f
    val rotation = json.optDouble("rotation", 0.0).toFloat() + json.optDouble("fineAngle", 0.0).toFloat()
    if (scaleX != 1f || scaleY != 1f || rotation != 0f) {
      effects.add(
        ScaleAndRotateTransformation.Builder()
          .setScale(scaleX, scaleY)
          .setRotationDegrees(rotation)
          .build()
      )
    }
    val opacity = json.optDouble("opacity", 1.0).toFloat().coerceIn(0f, 1f)
    if (opacity < 0.999f) {
      effects.add(AlphaScale(opacity))
    }
    val positionKeys = json.optJSONArray("positionKeyframes")
    val posX = json.optDouble("posX", 0.5).toFloat()
    val posY = json.optDouble("posY", 0.5).toFloat()
    if ((positionKeys != null && positionKeys.length() > 0) || posX != 0.5f || posY != 0.5f) {
      effects.add(DanteTranslateEffect(posX, posY, positionKeys))
    }
    val chroma = json.optJSONObject("chroma")
    val mask = json.optJSONObject("mask")
    val chromaEnabled = chroma?.optBoolean("enabled", false) == true
    val maskKind = when (mask?.optString("kind", "none")) {
      "rectangle" -> 1
      "circle" -> 2
      "linear" -> 3
      "mirror" -> 4
      else -> 0
    }
    if (chromaEnabled || maskKind != 0) {
      val key = parseHex(chroma?.optString("color", "#00FF00") ?: "#00FF00")
      effects.add(
        ChromaMaskGlEffect(
          ChromaMaskParams(
            chromaEnabled = chromaEnabled,
            keyR = key[0],
            keyG = key[1],
            keyB = key[2],
            similarity = chroma?.optDouble("similarity", 0.4)?.toFloat() ?: 0.4f,
            smoothness = chroma?.optDouble("smoothness", 0.1)?.toFloat() ?: 0.1f,
            spill = chroma?.optDouble("spill", 0.1)?.toFloat() ?: 0.1f,
            chromaFeather = chroma?.optDouble("feather", 0.0)?.toFloat() ?: 0f,
            choke = chroma?.optDouble("choke", 0.0)?.toFloat() ?: 0f,
            showMatte = chroma?.optBoolean("showMatte", false) == true,
            maskKind = maskKind,
            maskX = mask?.optDouble("x", 0.1)?.toFloat() ?: 0.1f,
            maskY = mask?.optDouble("y", 0.1)?.toFloat() ?: 0.1f,
            maskW = mask?.optDouble("w", 0.8)?.toFloat() ?: 0.8f,
            maskH = mask?.optDouble("h", 0.8)?.toFloat() ?: 0.8f,
            feather = mask?.optDouble("feather", 0.0)?.toFloat() ?: 0f,
            invert = mask?.optBoolean("invert", false) == true,
            maskRotation = mask?.optDouble("rotation", 0.0)?.toFloat() ?: 0f
          )
        )
      )
    }
    return effects
  }

  private fun parseHex(hex: String): FloatArray {
    val normalized = hex.removePrefix("#")
    if (normalized.length < 6) {
      return floatArrayOf(0f, 1f, 0f)
    }
    return try {
      floatArrayOf(
        Color.parseColor("#$normalized").let { Color.red(it) / 255f },
        Color.green(Color.parseColor("#$normalized")) / 255f,
        Color.blue(Color.parseColor("#$normalized")) / 255f
      )
    } catch (_: Exception) {
      floatArrayOf(
        normalized.substring(0, 2).toInt(16) / 255f,
        normalized.substring(2, 4).toInt(16) / 255f,
        normalized.substring(4, 6).toInt(16) / 255f
      )
    }
  }
}
