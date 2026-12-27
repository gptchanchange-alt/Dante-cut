package expo.modules.dantemediaengine

import android.content.Context
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import org.json.JSONObject

data class NamedEffectParams(
  val kind: String,
  val intensity: Float,
  val time: Float,
  val values: Map<String, Float>,
  val mode: String = ""
)

class DanteNamedGlEffect(private val params: NamedEffectParams) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return DanteNamedShaderProgram(params)
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = params.intensity <= 0.001f
}

private class DanteNamedShaderProgram(
  private val params: NamedEffectParams
) : DanteBaseShaderProgram(false, fragmentFor(params.kind)) {
  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    drawQuad(inputTexId, presentationTimeUs) {
      program.setFloatUniform("uIntensity", params.intensity)
      program.setFloatUniform("uTime", params.time + presentationTimeUs / 1_000_000f)
      program.setFloatUniform("uRadius", params.values["radius"] ?: 4f)
      program.setFloatUniform("uAmount", params.values["amount"] ?: 0.5f)
      program.setFloatUniform("uThreshold", params.values["threshold"] ?: 0.7f)
      program.setFloatUniform("uSoftness", params.values["softness"] ?: 0.35f)
      program.setFloatUniform("uSize", params.values["size"] ?: 8f)
      program.setFloatUniform("uSlice", params.values["slice"] ?: 0.08f)
      program.setFloatUniform("uOffsetX", params.values["offsetX"] ?: 0.02f)
      program.setFloatUniform("uOffsetY", params.values["offsetY"] ?: 0.03f)
      program.setFloatUniform("uBlur", params.values["blur"] ?: 0.04f)
      program.setFloatUniform("uOpacity", params.values["opacity"] ?: 0.55f)
      program.setFloatUniform("uHue", params.values["hue"] ?: 0.08f)
      program.setFloatUniform("uAngle", params.values["angle"] ?: 0f)
      program.setFloatUniform("uSamples", params.values["samples"] ?: 8f)
      program.setFloatUniform("uDistance", params.values["distance"] ?: 0.02f)
      program.setFloatUniform("uBrightness", params.values["brightness"] ?: 0f)
      program.setFloatUniform("uContrast", params.values["contrast"] ?: 0f)
      program.setFloatUniform("uSaturation", params.values["saturation"] ?: 0f)
      program.setIntUniform("uHorizontal", if (params.mode == "horizontal") 1 else 0)
      program.setIntUniform("uWave", if (params.mode == "wave") 1 else 0)
    }
  }
}

internal fun namedEffectFromJson(json: JSONObject, time: Float): DanteNamedGlEffect {
  val kind = json.optString("kind")
  val uniforms = json.optJSONObject("uniforms") ?: JSONObject()
  val values = mutableMapOf<String, Float>()
  val keys = uniforms.keys()
  while (keys.hasNext()) {
    val key = keys.next()
    val raw = uniforms.opt(key)
    if (raw is Number) {
      values[key.removePrefix("u_")] = raw.toFloat()
    }
  }
  val mode = uniforms.optString("u_mode", json.optString("mode"))
  return DanteNamedGlEffect(
    NamedEffectParams(
      kind = kind,
      intensity = uniforms.optDouble("uIntensity", json.optDouble("intensity", 1.0)).toFloat().coerceIn(0f, 1f),
      time = time,
      values = values,
      mode = mode
    )
  )
}

private fun fragmentFor(kind: String): String = when (kind) {
  "blur" -> BLUR
  "sharpen" -> SHARPEN
  "glow" -> GLOW
  "vignette" -> VIGNETTE
  "grain" -> GRAIN
  "noise" -> NOISE
  "glitch" -> GLITCH
  "chromatic" -> CHROMATIC
  "pixelate" -> PIXELATE
  "distort" -> DISTORT
  "lightLeak" -> LIGHT_LEAK
  "dropShadow" -> DROP_SHADOW
  "color" -> COLOR
  "beauty" -> BEAUTY
  "motionBlur" -> MOTION_BLUR
  else -> PASSTHROUGH
}

private const val PASSTHROUGH = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  void main() { gl_FragColor = texture2D(uTexSampler, vTexSamplingCoord); }
"""

private const val BLUR = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform vec2 uTexel;
  uniform float uIntensity;
  uniform float uRadius;
  uniform int uHorizontal;
  void main() {
    vec2 dir = uHorizontal == 1 ? vec2(uTexel.x, 0.0) : vec2(0.0, uTexel.y);
    float r = max(uRadius, 0.5);
    vec4 sum = vec4(0.0);
    float wsum = 0.0;
    for (int i = -6; i <= 6; i++) {
      float fi = float(i);
      float w = exp(-0.5 * (fi * fi) / max(r * r * 0.25, 0.0001));
      sum += texture2D(uTexSampler, vTexSamplingCoord + dir * fi * r * 0.35) * w;
      wsum += w;
    }
    vec4 blurred = sum / max(wsum, 0.0001);
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    gl_FragColor = mix(src, blurred, clamp(uIntensity, 0.0, 1.0));
  }
"""

private const val SHARPEN = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform vec2 uTexel;
  uniform float uIntensity;
  uniform float uAmount;
  void main() {
    vec4 c = texture2D(uTexSampler, vTexSamplingCoord);
    vec4 n = texture2D(uTexSampler, vTexSamplingCoord + vec2(0.0, uTexel.y));
    vec4 s = texture2D(uTexSampler, vTexSamplingCoord - vec2(0.0, uTexel.y));
    vec4 e = texture2D(uTexSampler, vTexSamplingCoord + vec2(uTexel.x, 0.0));
    vec4 w = texture2D(uTexSampler, vTexSamplingCoord - vec2(uTexel.x, 0.0));
    vec4 sharp = c * (1.0 + 4.0 * uAmount) - (n + s + e + w) * uAmount;
    gl_FragColor = mix(c, sharp, clamp(uIntensity, 0.0, 1.0));
  }
"""

private const val GLOW = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform vec2 uTexel;
  uniform float uIntensity;
  uniform float uThreshold;
  uniform float uRadius;
  void main() {
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    vec4 sum = vec4(0.0);
    float wsum = 0.0;
    for (int y = -3; y <= 3; y++) {
      for (int x = -3; x <= 3; x++) {
        vec2 o = vec2(float(x), float(y)) * uTexel * max(uRadius, 1.0) * 0.45;
        vec4 s = texture2D(uTexSampler, vTexSamplingCoord + o);
        float luma = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722));
        float w = max(luma - uThreshold, 0.0);
        sum += s * w;
        wsum += w;
      }
    }
    vec4 bloom = wsum > 0.0001 ? sum / wsum : vec4(0.0);
    gl_FragColor = vec4(mix(src.rgb, src.rgb + bloom.rgb, clamp(uIntensity, 0.0, 1.0)), src.a);
  }
"""

private const val VIGNETTE = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uRadius;
  uniform float uSoftness;
  void main() {
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    float d = distance(vTexSamplingCoord, vec2(0.5));
    float vig = smoothstep(uRadius, uRadius - max(uSoftness, 0.001), d);
    gl_FragColor = vec4(mix(src.rgb, src.rgb * vig, clamp(uIntensity, 0.0, 1.0)), src.a);
  }
"""

private const val GRAIN = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uAmount;
  uniform float uSize;
  uniform float uTime;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    vec2 uv = floor(vTexSamplingCoord / max(uSize, 0.5) * 180.0);
    float n = hash(uv + uTime) * 2.0 - 1.0;
    gl_FragColor = vec4(src.rgb + n * uAmount * uIntensity, src.a);
  }
"""

private const val NOISE = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uAmount;
  uniform float uTime;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    float n = hash(vTexSamplingCoord * 420.0 + uTime) * 2.0 - 1.0;
    gl_FragColor = vec4(src.rgb + n * uAmount * uIntensity, src.a);
  }
"""

private const val GLITCH = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uAmount;
  uniform float uSlice;
  uniform float uTime;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    float band = floor(vTexSamplingCoord.y / max(uSlice, 0.01));
    float shift = (hash(band + floor(uTime * 12.0)) - 0.5) * uAmount * uIntensity;
    vec2 uv = vec2(fract(vTexSamplingCoord.x + shift), vTexSamplingCoord.y);
    vec4 src = texture2D(uTexSampler, uv);
    src.r = texture2D(uTexSampler, uv + vec2(0.01 * uIntensity, 0.0)).r;
    src.b = texture2D(uTexSampler, uv - vec2(0.01 * uIntensity, 0.0)).b;
    gl_FragColor = src;
  }
"""

private const val CHROMATIC = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uAmount;
  void main() {
    vec2 dir = (vTexSamplingCoord - 0.5) * uAmount * uIntensity * 8.0;
    float r = texture2D(uTexSampler, vTexSamplingCoord + dir).r;
    float g = texture2D(uTexSampler, vTexSamplingCoord).g;
    float b = texture2D(uTexSampler, vTexSamplingCoord - dir).b;
    float a = texture2D(uTexSampler, vTexSamplingCoord).a;
    gl_FragColor = vec4(r, g, b, a);
  }
"""

private const val PIXELATE = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform vec2 uTexel;
  uniform float uIntensity;
  uniform float uSize;
  void main() {
    float px = max(uSize, 1.0);
    vec2 grid = uTexel * px;
    vec2 uv = floor(vTexSamplingCoord / grid) * grid + grid * 0.5;
    vec4 pix = texture2D(uTexSampler, uv);
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    gl_FragColor = mix(src, pix, clamp(uIntensity, 0.0, 1.0));
  }
"""

private const val DISTORT = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uAmount;
  uniform float uTime;
  uniform int uWave;
  void main() {
    vec2 uv = vTexSamplingCoord;
    if (uWave == 1) {
      uv.x += sin(uv.y * 18.0 + uTime * 4.0) * uAmount * 0.08 * uIntensity;
      uv.y += cos(uv.x * 14.0 + uTime * 3.0) * uAmount * 0.06 * uIntensity;
    } else {
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);
      uv = 0.5 + c * (1.0 + uAmount * uIntensity * r2);
    }
    gl_FragColor = texture2D(uTexSampler, clamp(uv, 0.0, 1.0));
  }
"""

private const val LIGHT_LEAK = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uAmount;
  uniform float uHue;
  uniform float uTime;
  void main() {
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    float leak = smoothstep(0.15, 0.95, vTexSamplingCoord.x + 0.15 * sin(uTime));
    vec3 tint = vec3(1.0, 0.55 + uHue, 0.25);
    gl_FragColor = vec4(src.rgb + tint * leak * uAmount * uIntensity, src.a);
  }
"""

private const val DROP_SHADOW = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform vec2 uTexel;
  uniform float uIntensity;
  uniform float uOffsetX;
  uniform float uOffsetY;
  uniform float uBlur;
  uniform float uOpacity;
  void main() {
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    vec2 suv = vTexSamplingCoord - vec2(uOffsetX, uOffsetY);
    float shadow = 0.0;
    for (int i = -2; i <= 2; i++) {
      shadow += texture2D(uTexSampler, suv + vec2(float(i), float(i)) * uTexel * max(uBlur, 0.001) * 40.0).a;
    }
    shadow = (shadow / 5.0) * uOpacity * uIntensity;
    vec3 rgb = mix(vec3(0.0), src.rgb, src.a) + vec3(0.0) * 0.0;
    float alpha = max(src.a, shadow * (1.0 - src.a));
    rgb = mix(vec3(shadow * 0.05), src.rgb, src.a);
    gl_FragColor = vec4(rgb, alpha);
  }
"""

private const val COLOR = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uBrightness;
  uniform float uContrast;
  uniform float uSaturation;
  void main() {
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    vec3 rgb = src.rgb + uBrightness;
    rgb = (rgb - 0.5) * (1.0 + uContrast) + 0.5;
    float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(luma), rgb, 1.0 + uSaturation);
    gl_FragColor = vec4(mix(src.rgb, rgb, clamp(uIntensity, 0.0, 1.0)), src.a);
  }
"""

private const val BEAUTY = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform vec2 uTexel;
  uniform float uIntensity;
  uniform float uAmount;
  void main() {
    vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
    vec4 sum = src;
    sum += texture2D(uTexSampler, vTexSamplingCoord + vec2(uTexel.x, 0.0));
    sum += texture2D(uTexSampler, vTexSamplingCoord - vec2(uTexel.x, 0.0));
    sum += texture2D(uTexSampler, vTexSamplingCoord + vec2(0.0, uTexel.y));
    sum += texture2D(uTexSampler, vTexSamplingCoord - vec2(0.0, uTexel.y));
    vec4 blur = sum / 5.0;
    float skin = smoothstep(0.2, 0.7, src.r) * smoothstep(0.05, 0.45, src.r - src.b);
    gl_FragColor = mix(src, blur, clamp(uAmount * uIntensity * skin, 0.0, 1.0));
  }
"""

private const val MOTION_BLUR = """
  precision mediump float;
  uniform sampler2D uTexSampler;
  varying vec2 vTexSamplingCoord;
  uniform float uIntensity;
  uniform float uAngle;
  uniform float uSamples;
  uniform float uDistance;
  void main() {
    float rad = radians(uAngle);
    vec2 dir = vec2(cos(rad), sin(rad)) * uDistance * uIntensity;
    int samples = int(clamp(uSamples, 2.0, 16.0));
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 16; i++) {
      if (i >= samples) break;
      float t = float(i) / float(samples - 1) - 0.5;
      sum += texture2D(uTexSampler, vTexSamplingCoord + dir * t);
    }
    gl_FragColor = sum / float(samples);
  }
"""
