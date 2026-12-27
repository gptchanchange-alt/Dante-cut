package expo.modules.dantemediaengine

import android.content.Context
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import org.json.JSONObject

data class TransitionShaderParams(
  val kind: String,
  val progress: Float,
  val outgoingOpacity: Float,
  val incomingOpacity: Float,
  val wipe: Float,
  val blur: Float,
  val zoom: Float,
  val spin: Float,
  val direction: Int
)

class TransitionGlEffect(private val params: TransitionShaderParams) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return TransitionShaderProgram(params)
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = params.progress <= 0f && params.kind != "fade"
}

private class TransitionShaderProgram(
  private val params: TransitionShaderParams
) : DanteBaseShaderProgram(false, FRAGMENT) {
  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    drawQuad(inputTexId, presentationTimeUs) {
      program.setFloatUniform("uProgress", params.progress)
      program.setFloatUniform("uOutOpacity", params.outgoingOpacity)
      program.setFloatUniform("uWipe", params.wipe)
      program.setFloatUniform("uBlur", params.blur)
      program.setFloatUniform("uZoom", params.zoom)
      program.setFloatUniform("uSpin", params.spin)
      program.setIntUniform("uDirection", params.direction)
      program.setIntUniform("uKind", kindCode(params.kind))
    }
  }

  companion object {
    private const val FRAGMENT = """
      precision mediump float;
      uniform sampler2D uTexSampler;
      varying vec2 vTexSamplingCoord;
      uniform vec2 uTexel;
      uniform float uProgress;
      uniform float uOutOpacity;
      uniform float uWipe;
      uniform float uBlur;
      uniform float uZoom;
      uniform float uSpin;
      uniform int uDirection;
      uniform int uKind;

      vec4 sampleBlur(vec2 uv, float amount) {
        vec4 sum = vec4(0.0);
        for (int i = -2; i <= 2; i++) {
          sum += texture2D(uTexSampler, uv + vec2(float(i), float(i)) * uTexel * amount * 18.0);
        }
        return sum / 5.0;
      }

      void main() {
        vec2 uv = vTexSamplingCoord;
        vec4 src = texture2D(uTexSampler, uv);
        if (uKind == 1) {
          gl_FragColor = vec4(src.rgb * uOutOpacity, src.a * uOutOpacity);
          return;
        }
        if (uKind == 2 || uKind == 3) {
          gl_FragColor = vec4(mix(src.rgb, src.rgb * 0.15, uProgress), src.a);
          return;
        }
        if (uKind == 4) {
          float edge = uDirection == 1 ? uv.x : uDirection == 2 ? 1.0 - uv.x : uDirection == 3 ? uv.y : 1.0 - uv.y;
          float mask = smoothstep(uWipe - 0.04, uWipe + 0.04, edge);
          gl_FragColor = vec4(src.rgb * mask, src.a);
          return;
        }
        if (uKind == 5 || uKind == 10) {
          vec2 shift = uDirection == 1 ? vec2(-uProgress, 0.0) : uDirection == 2 ? vec2(uProgress, 0.0) : uDirection == 3 ? vec2(0.0, -uProgress) : vec2(0.0, uProgress);
          gl_FragColor = texture2D(uTexSampler, clamp(uv + shift, 0.0, 1.0));
          return;
        }
        if (uKind == 6) {
          vec2 zoomUv = (uv - 0.5) / max(uZoom, 0.001) + 0.5;
          gl_FragColor = texture2D(uTexSampler, clamp(zoomUv, 0.0, 1.0));
          return;
        }
        if (uKind == 7) {
          gl_FragColor = sampleBlur(uv, max(uBlur, 0.001));
          return;
        }
        if (uKind == 8) {
          float a = radians(uSpin);
          vec2 c = uv - 0.5;
          vec2 r = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a)) + 0.5;
          gl_FragColor = texture2D(uTexSampler, clamp(r, 0.0, 1.0));
          return;
        }
        if (uKind == 9) {
          float shift = (fract(sin(floor(uv.y * 24.0) + uProgress * 12.0) * 43758.5453) - 0.5) * 0.08 * uProgress;
          vec4 g = texture2D(uTexSampler, vec2(fract(uv.x + shift), uv.y));
          g.r = texture2D(uTexSampler, uv + vec2(0.02 * uProgress, 0.0)).r;
          gl_FragColor = g;
          return;
        }
        if (uKind == 11) {
          float flash = smoothstep(0.35, 0.5, uProgress) * (1.0 - smoothstep(0.5, 0.7, uProgress));
          gl_FragColor = vec4(mix(src.rgb, vec3(1.0), flash), src.a);
          return;
        }
        if (uKind == 12) {
          float edge = abs(uv.x - 0.5) * 2.0;
          float mask = smoothstep(uProgress - 0.08, uProgress + 0.02, edge);
          gl_FragColor = vec4(src.rgb * mask, src.a);
          return;
        }
        if (uKind == 13) {
          float dist = distance(uv, vec2(0.5));
          float mask = smoothstep(uProgress * 0.75, uProgress * 0.75 + 0.04, dist);
          gl_FragColor = vec4(src.rgb * (1.0 - mask), src.a);
          return;
        }
        if (uKind == 14) {
          float edge = (uv.x + uv.y) * 0.5;
          float mask = smoothstep(uProgress - 0.05, uProgress + 0.05, edge);
          gl_FragColor = vec4(src.rgb * mask, src.a);
          return;
        }
        if (uKind == 15) {
          float burn = smoothstep(0.0, 1.0, uProgress);
          vec3 burned = mix(src.rgb, vec3(1.0, 0.45, 0.08), burn * 0.65);
          gl_FragColor = vec4(burned * (1.0 - burn * 0.35), src.a);
          return;
        }
        if (uKind == 16) {
          gl_FragColor = vec4(src.rgb * (1.0 - uProgress), src.a);
          return;
        }
        if (uKind >= 100) {
          gl_FragColor = vec4(mix(src.rgb, src.rgb * (1.0 - uProgress * 0.15), uProgress), src.a);
          return;
        }
        gl_FragColor = src;
      }
    """
  }
}

fun transitionFromJson(json: JSONObject?): TransitionGlEffect? {
  if (json == null || !json.optBoolean("active", false)) return null
  val direction = when (json.optJSONObject("params")?.optString("direction") ?: json.optString("direction")) {
    "right" -> 2
    "up" -> 3
    "down" -> 4
    else -> 1
  }
  return TransitionGlEffect(
    TransitionShaderParams(
      kind = json.optString("kind", json.optString("shader")),
      progress = json.optDouble("progress", 0.0).toFloat(),
      outgoingOpacity = json.optDouble("outgoingOpacity", 1.0).toFloat(),
      incomingOpacity = json.optDouble("incomingOpacity", 0.0).toFloat(),
      wipe = json.optDouble("wipe", 0.0).toFloat(),
      blur = json.optDouble("blur", 0.0).toFloat(),
      zoom = json.optDouble("zoom", 1.0).toFloat(),
      spin = json.optDouble("spin", 0.0).toFloat(),
      direction = direction
    )
  )
}

private fun kindCode(kind: String): Int = when {
  kind.startsWith("gl-") -> 100
  kind.contains("fade-black") -> 16
  kind.contains("film-burn") -> 15
  kind.contains("diagonal") -> 14
  kind.contains("circle") -> 13
  kind.contains("curtain") -> 12
  kind.contains("flash") -> 11
  kind.contains("fade") && !kind.contains("cross") -> 1
  kind.contains("cross") -> 3
  kind.contains("dissolve") -> 2
  kind.contains("wipe") -> 4
  kind.contains("blur-slide") -> 7
  kind.contains("slide") -> 5
  kind.contains("zoom") -> 6
  kind.contains("blur") -> 7
  kind.contains("spin") -> 8
  kind.contains("glitch") -> 9
  kind.contains("push") -> 10
  else -> 0
}
