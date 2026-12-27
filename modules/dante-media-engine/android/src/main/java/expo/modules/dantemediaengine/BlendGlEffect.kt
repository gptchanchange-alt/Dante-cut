package expo.modules.dantemediaengine

import android.content.Context
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram

class BlendGlEffect(
  private val mode: Int,
  private val opacity: Float
) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return BlendShaderProgram(mode, opacity)
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = mode == 0 && opacity >= 0.999f
}

private class BlendShaderProgram(
  private val mode: Int,
  private val opacity: Float
) : DanteBaseShaderProgram(false, FRAGMENT) {
  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    drawQuad(inputTexId, presentationTimeUs) {
      program.setIntUniform("uMode", mode)
      program.setFloatUniform("uOpacity", opacity)
    }
  }

  companion object {
    const val FRAGMENT = """
      precision mediump float;
      uniform sampler2D uTexSampler;
      varying vec2 vTexSamplingCoord;
      uniform int uMode;
      uniform float uOpacity;
      vec3 blend(vec3 b, vec3 s, int mode) {
        if (mode == 1) return b * s;
        if (mode == 2) return b + s - b * s;
        if (mode == 3) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
        if (mode == 4) return min(b, s);
        if (mode == 5) return max(b, s);
        if (mode == 6) return mix(2.0 * b * s + b * b * (1.0 - 2.0 * s), sqrt(max(b, vec3(0.0))) * (2.0 * s - 1.0) + 2.0 * b * (1.0 - s), step(0.5, s));
        if (mode == 7) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, s));
        if (mode == 8) return min(vec3(1.0), b / max(1.0 - s, vec3(0.00001)));
        if (mode == 9) return 1.0 - min(vec3(1.0), (1.0 - b) / max(s, vec3(0.00001)));
        if (mode == 10) return min(b + s, vec3(1.0));
        if (mode == 11) return abs(b - s);
        if (mode == 12) return b + s - 2.0 * b * s;
        return s;
      }
      float lum(vec3 c) { return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }
      void main() {
        vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
        vec3 backdrop = vec3(0.0);
        vec3 blended = blend(backdrop, src.rgb, uMode);
        if (uMode == 13) blended = src.rgb;
        if (uMode == 14) blended = src.rgb;
        if (uMode == 15) blended = vec3(lum(src.rgb));
        gl_FragColor = vec4(mix(src.rgb, blended, clamp(uOpacity, 0.0, 1.0)), src.a);
      }
    """
  }
}

fun blendModeCode(mode: String): Int = when (mode) {
  "multiply" -> 1
  "screen" -> 2
  "overlay" -> 3
  "darken" -> 4
  "lighten" -> 5
  "soft-light" -> 6
  "hard-light" -> 7
  "color-dodge" -> 8
  "color-burn" -> 9
  "add" -> 10
  "difference" -> 11
  "exclusion" -> 12
  "hue" -> 13
  "saturation" -> 14
  "luminosity" -> 15
  else -> 0
}
