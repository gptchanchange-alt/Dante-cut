package expo.modules.dantemediaengine

import android.content.Context
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import org.json.JSONArray
import org.json.JSONObject

data class ColorGradeParams(
  val brightness: Float = 0f,
  val exposure: Float = 0f,
  val contrast: Float = 0f,
  val saturation: Float = 0f,
  val temperature: Float = 0f,
  val tint: Float = 0f,
  val highlights: Float = 0f,
  val shadows: Float = 0f,
  val whites: Float = 0f,
  val blacks: Float = 0f,
  val whiteBalance: Float = 6500f,
  val lift: FloatArray = floatArrayOf(0f, 0f, 0f),
  val gamma: FloatArray = floatArrayOf(1f, 1f, 1f),
  val gain: FloatArray = floatArrayOf(1f, 1f, 1f),
  val hsl: FloatArray = FloatArray(24),
  val curveLut: FloatArray = FloatArray(0),
  val sourceGamma: Float = 2.4f,
  val outputGamma: Float = 2.4f,
  val beforeAfterSplit: Float = 0f
)

class ColorGradeGlEffect(private val params: ColorGradeParams) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return ColorGradeShaderProgram(params)
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean {
    return params.brightness == 0f && params.exposure == 0f && params.contrast == 0f &&
      params.saturation == 0f && params.temperature == 0f && params.tint == 0f &&
      params.highlights == 0f && params.shadows == 0f && params.whites == 0f && params.blacks == 0f &&
      params.whiteBalance == 6500f && params.curveLut.isEmpty() && params.beforeAfterSplit <= 0f &&
      params.lift.all { it == 0f } && params.gamma.all { it == 1f } && params.gain.all { it == 1f } &&
      params.hsl.all { it == 0f }
  }
}

private class ColorGradeShaderProgram(
  private val params: ColorGradeParams
) : DanteBaseShaderProgram(false, FRAGMENT) {
  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    drawQuad(inputTexId, presentationTimeUs) {
      program.setFloatUniform("uBrightness", params.brightness)
      program.setFloatUniform("uExposure", params.exposure)
      program.setFloatUniform("uContrast", params.contrast)
      program.setFloatUniform("uSaturation", params.saturation)
      program.setFloatUniform("uTemperature", params.temperature)
      program.setFloatUniform("uTint", params.tint)
      program.setFloatUniform("uHighlights", params.highlights)
      program.setFloatUniform("uShadows", params.shadows)
      program.setFloatUniform("uWhites", params.whites)
      program.setFloatUniform("uBlacks", params.blacks)
      program.setFloatUniform("uWhiteBalance", params.whiteBalance)
      program.setFloatsUniform("uLift", params.lift)
      program.setFloatsUniform("uGamma", params.gamma)
      program.setFloatsUniform("uGain", params.gain)
      program.setFloatUniform("uSourceGamma", params.sourceGamma)
      program.setFloatUniform("uOutputGamma", params.outputGamma)
      program.setFloatUniform("uSplit", params.beforeAfterSplit)
      for (i in 0 until 8) {
        program.setFloatsUniform(
          "uHsl$i",
          floatArrayOf(params.hsl[i * 3], params.hsl[i * 3 + 1], params.hsl[i * 3 + 2])
        )
      }
      program.setIntUniform("uHasCurve", if (params.curveLut.size >= 768) 1 else 0)
      if (params.curveLut.size >= 768) {
        val sample = params.curveLut
        program.setFloatUniform("uCurve0", sample[0])
        program.setFloatUniform("uCurveMid", sample[(sample.size / 2).coerceAtMost(sample.size - 1)])
        program.setFloatUniform("uCurveEnd", sample[sample.size - 1])
      } else {
        program.setFloatUniform("uCurve0", 0f)
        program.setFloatUniform("uCurveMid", 0.5f)
        program.setFloatUniform("uCurveEnd", 1f)
      }
    }
  }

  companion object {
    private const val FRAGMENT = """
      precision mediump float;
      uniform sampler2D uTexSampler;
      varying vec2 vTexSamplingCoord;
      uniform float uBrightness;
      uniform float uExposure;
      uniform float uContrast;
      uniform float uSaturation;
      uniform float uTemperature;
      uniform float uTint;
      uniform float uHighlights;
      uniform float uShadows;
      uniform float uWhites;
      uniform float uBlacks;
      uniform float uWhiteBalance;
      uniform vec3 uLift;
      uniform vec3 uGamma;
      uniform vec3 uGain;
      uniform vec3 uHsl0;
      uniform vec3 uHsl1;
      uniform vec3 uHsl2;
      uniform vec3 uHsl3;
      uniform vec3 uHsl4;
      uniform vec3 uHsl5;
      uniform vec3 uHsl6;
      uniform vec3 uHsl7;
      uniform float uSourceGamma;
      uniform float uOutputGamma;
      uniform float uSplit;
      uniform int uHasCurve;
      uniform float uCurve0;
      uniform float uCurveMid;
      uniform float uCurveEnd;

      vec3 rgb2hsl(vec3 c) {
        float maxc = max(c.r, max(c.g, c.b));
        float minc = min(c.r, min(c.g, c.b));
        float l = (maxc + minc) * 0.5;
        float d = maxc - minc;
        if (d < 0.00001) return vec3(0.0, 0.0, l);
        float s = l > 0.5 ? d / (2.0 - maxc - minc) : d / (maxc + minc);
        float h = 0.0;
        if (maxc == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
        else if (maxc == c.g) h = (c.b - c.r) / d + 2.0;
        else h = (c.r - c.g) / d + 4.0;
        return vec3(h * 60.0, s, l);
      }

      float hue2rgb(float p, float q, float t) {
        if (t < 0.0) t += 1.0;
        if (t > 1.0) t -= 1.0;
        if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
        if (t < 1.0 / 2.0) return q;
        if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
        return p;
      }

      vec3 hsl2rgb(vec3 hsl) {
        float h = mod(hsl.x, 360.0) / 360.0;
        float s = clamp(hsl.y, 0.0, 1.0);
        float l = clamp(hsl.z, 0.0, 1.0);
        if (s < 0.00001) return vec3(l);
        float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
        float p = 2.0 * l - q;
        return vec3(hue2rgb(p, q, h + 1.0 / 3.0), hue2rgb(p, q, h), hue2rgb(p, q, h - 1.0 / 3.0));
      }

      float hueDist(float a, float b) {
        float d = abs(a - b);
        return d > 180.0 ? 360.0 - d : d;
      }

      vec3 applyHsl(vec3 rgb) {
        vec3 hsl = rgb2hsl(rgb);
        float centers[8];
        centers[0] = 0.0; centers[1] = 30.0; centers[2] = 60.0; centers[3] = 120.0;
        centers[4] = 180.0; centers[5] = 240.0; centers[6] = 275.0; centers[7] = 315.0;
        vec3 adj[8];
        adj[0] = uHsl0; adj[1] = uHsl1; adj[2] = uHsl2; adj[3] = uHsl3;
        adj[4] = uHsl4; adj[5] = uHsl5; adj[6] = uHsl6; adj[7] = uHsl7;
        float dh = 0.0; float ds = 0.0; float dl = 0.0;
        for (int i = 0; i < 8; i++) {
          float w = max(0.0, 1.0 - hueDist(hsl.x, centers[i]) / 45.0);
          dh += adj[i].x * w;
          ds += adj[i].y * w;
          dl += adj[i].z * w;
        }
        return hsl2rgb(vec3(hsl.x + dh, hsl.y + ds, hsl.z + dl));
      }

      float applyCurve(float x) {
        if (uHasCurve == 0) return x;
        if (x < 0.5) return mix(uCurve0, uCurveMid, x * 2.0);
        return mix(uCurveMid, uCurveEnd, (x - 0.5) * 2.0);
      }

      void main() {
        vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
        if (uSplit > 0.0 && vTexSamplingCoord.x < uSplit) {
          gl_FragColor = src;
          return;
        }
        vec3 rgb = pow(max(src.rgb, 0.0), vec3(uSourceGamma));
        rgb *= pow(2.0, uExposure);
        rgb += uBrightness;
        rgb = (rgb - 0.5) * (1.0 + uContrast) + 0.5;
        rgb.r += uTemperature * 0.15;
        rgb.b -= uTemperature * 0.15;
        rgb.g += uTint * 0.12;
        float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
        rgb = mix(vec3(luma), rgb, 1.0 + uSaturation);
        rgb += vec3(uHighlights) * max(rgb - 0.5, 0.0);
        rgb += vec3(uShadows) * max(0.5 - rgb, 0.0);
        rgb += vec3(uWhites) * step(0.8, rgb) * 0.2;
        rgb += vec3(uBlacks) * (1.0 - step(0.2, rgb)) * 0.2;
        float wb = (uWhiteBalance - 6500.0) / 5500.0;
        rgb.r += wb * 0.08;
        rgb.b -= wb * 0.08;
        rgb = applyHsl(rgb);
        rgb = rgb + uLift * (1.0 - rgb);
        rgb *= uGain;
        rgb = pow(max(rgb, 0.0), 1.0 / max(uGamma, vec3(0.01)));
        rgb = vec3(applyCurve(rgb.r), applyCurve(rgb.g), applyCurve(rgb.b));
        rgb = pow(clamp(rgb, 0.0, 1.0), vec3(1.0 / max(uOutputGamma, 0.01)));
        gl_FragColor = vec4(rgb, src.a);
      }
    """
  }
}

fun colorGradeFromJson(json: JSONObject): ColorGradeGlEffect {
  val grade = json.optJSONObject("colorGrade") ?: JSONObject()
  val wheels = json.optJSONObject("wheels") ?: JSONObject()
  val hsl = json.optJSONObject("hsl") ?: JSONObject()
  val management = json.optJSONObject("colorManagement") ?: JSONObject()
  val source = management.optString("source", "bt709")
  val output = management.optJSONObject("output")
  val hues = arrayOf("red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta")
  val hslValues = FloatArray(24)
  hues.forEachIndexed { index, name ->
    val item = hsl.optJSONObject(name)
    hslValues[index * 3] = item?.optDouble("hue", 0.0)?.toFloat() ?: 0f
    hslValues[index * 3 + 1] = item?.optDouble("saturation", 0.0)?.toFloat() ?: 0f
    hslValues[index * 3 + 2] = item?.optDouble("luminance", 0.0)?.toFloat() ?: 0f
  }
  val curve = json.optJSONArray("curveLut") ?: JSONArray()
  val curveLut = FloatArray(curve.length()) { curve.optDouble(it, 0.0).toFloat() }
  return ColorGradeGlEffect(
    ColorGradeParams(
      brightness = grade.optDouble("brightness", 0.0).toFloat(),
      exposure = grade.optDouble("exposure", 0.0).toFloat(),
      contrast = grade.optDouble("contrast", 0.0).toFloat(),
      saturation = grade.optDouble("saturation", 0.0).toFloat(),
      temperature = grade.optDouble("temperature", 0.0).toFloat(),
      tint = grade.optDouble("tint", 0.0).toFloat(),
      highlights = grade.optDouble("highlights", 0.0).toFloat(),
      shadows = grade.optDouble("shadows", 0.0).toFloat(),
      whites = grade.optDouble("whites", 0.0).toFloat(),
      blacks = grade.optDouble("blacks", 0.0).toFloat(),
      whiteBalance = grade.optDouble("whiteBalance", 6500.0).toFloat(),
      lift = wheel(wheels.optJSONObject("lift"), 0f),
      gamma = wheel(wheels.optJSONObject("gamma"), 1f),
      gain = wheel(wheels.optJSONObject("gain"), 1f),
      hsl = hslValues,
      curveLut = curveLut,
      sourceGamma = if (source == "srgb" || source == "bt601") 2.2f else 2.4f,
      outputGamma = output?.optDouble("gamma", 2.4)?.toFloat() ?: 2.4f,
      beforeAfterSplit = json.optDouble("beforeAfterSplit", 0.0).toFloat()
    )
  )
}

private fun wheel(json: JSONObject?, fallback: Float): FloatArray {
  return floatArrayOf(
    json?.optDouble("r", fallback.toDouble())?.toFloat() ?: fallback,
    json?.optDouble("g", fallback.toDouble())?.toFloat() ?: fallback,
    json?.optDouble("b", fallback.toDouble())?.toFloat() ?: fallback
  )
}
