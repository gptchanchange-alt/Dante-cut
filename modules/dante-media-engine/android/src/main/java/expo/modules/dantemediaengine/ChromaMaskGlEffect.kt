package expo.modules.dantemediaengine

import android.content.Context
import android.opengl.GLES20
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram

data class ChromaMaskParams(
  val chromaEnabled: Boolean = false,
  val keyR: Float = 0f,
  val keyG: Float = 1f,
  val keyB: Float = 0f,
  val similarity: Float = 0.4f,
  val smoothness: Float = 0.1f,
  val spill: Float = 0.1f,
  val chromaFeather: Float = 0f,
  val choke: Float = 0f,
  val showMatte: Boolean = false,
  val maskKind: Int = 0,
  val maskX: Float = 0.1f,
  val maskY: Float = 0.1f,
  val maskW: Float = 0.8f,
  val maskH: Float = 0.8f,
  val feather: Float = 0f,
  val invert: Boolean = false,
  val maskRotation: Float = 0f
)

class ChromaMaskGlEffect(private val params: ChromaMaskParams) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return ChromaMaskShaderProgram(params, useHdr)
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean {
    return !params.chromaEnabled && params.maskKind == 0
  }
}

private class ChromaMaskShaderProgram(
  private val params: ChromaMaskParams,
  useHdr: Boolean
) : BaseGlShaderProgram(useHdr, 1) {
  private val program: GlProgram = try {
    GlProgram(VERTEX, FRAGMENT)
  } catch (error: Exception) {
    throw VideoFrameProcessingException.from(error)
  }

  init {
    program.setBufferAttribute(
      "aFramePosition",
      GlUtil.getNormalizedCoordinateBounds(),
      2
    )
  }

  override fun configure(inputWidth: Int, inputHeight: Int): Size = Size(inputWidth, inputHeight)

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    try {
      program.use()
      program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
      program.setFloatsUniform("uKeyColor", floatArrayOf(params.keyR, params.keyG, params.keyB))
      program.setFloatUniform("uSimilarity", params.similarity)
      program.setFloatUniform("uSmoothness", params.smoothness)
      program.setFloatUniform("uSpill", params.spill)
      program.setFloatUniform("uChromaFeather", params.chromaFeather)
      program.setFloatUniform("uChoke", params.choke)
      program.setIntUniform("uShowMatte", if (params.showMatte) 1 else 0)
      program.setIntUniform("uChromaEnabled", if (params.chromaEnabled) 1 else 0)
      program.setIntUniform("uMaskKind", params.maskKind)
      program.setFloatsUniform("uMask", floatArrayOf(params.maskX, params.maskY, params.maskW, params.maskH))
      program.setFloatUniform("uFeather", params.feather)
      program.setIntUniform("uInvert", if (params.invert) 1 else 0)
      program.setFloatUniform("uMaskRotation", params.maskRotation)
      program.bindAttributesAndUniforms()
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
      GlUtil.checkGlError()
    } catch (error: Exception) {
      throw VideoFrameProcessingException.from(error, presentationTimeUs)
    }
  }

  override fun release() {
    super.release()
    try {
      program.delete()
    } catch (_: Exception) {
    }
  }

  companion object {
    private const val VERTEX = """
      attribute vec4 aFramePosition;
      varying vec2 vTexSamplingCoord;
      void main() {
        gl_Position = aFramePosition;
        vTexSamplingCoord = vec2(aFramePosition.x * 0.5 + 0.5, aFramePosition.y * 0.5 + 0.5);
      }
    """

    private const val FRAGMENT = """
      precision mediump float;
      uniform sampler2D uTexSampler;
      varying vec2 vTexSamplingCoord;
      uniform vec3 uKeyColor;
      uniform float uSimilarity;
      uniform float uSmoothness;
      uniform float uSpill;
      uniform float uChromaFeather;
      uniform float uChoke;
      uniform int uShowMatte;
      uniform int uChromaEnabled;
      uniform int uMaskKind;
      uniform vec4 uMask;
      uniform float uFeather;
      uniform int uInvert;
      uniform float uMaskRotation;

      vec2 cbcr(vec3 c) {
        return vec2(dot(c, vec3(-0.168736, -0.331264, 0.5)), dot(c, vec3(0.5, -0.418688, -0.081312)));
      }

      float chromaAlpha(vec3 pixel) {
        float dist = distance(cbcr(pixel), cbcr(uKeyColor));
        float alpha = smoothstep(uSimilarity, uSimilarity + max(uSmoothness, 0.0001), dist);
        if (uChoke > 0.0) alpha = clamp((alpha - uChoke) / max(0.0001, 1.0 - uChoke), 0.0, 1.0);
        if (uChoke < 0.0) alpha = clamp(alpha / max(0.0001, 1.0 + uChoke), 0.0, 1.0);
        return alpha;
      }

      vec3 suppressSpill(vec3 pixel) {
        float amount = clamp(uSpill, 0.0, 1.0);
        if (uKeyColor.g >= uKeyColor.r && uKeyColor.g >= uKeyColor.b) {
          float limit = (pixel.r + pixel.b) * 0.5;
          pixel.g = mix(pixel.g, min(pixel.g, limit), amount);
          return pixel;
        }
        if (uKeyColor.b > uKeyColor.g && uKeyColor.b >= uKeyColor.r) {
          float limit = (pixel.r + pixel.g) * 0.5;
          pixel.b = mix(pixel.b, min(pixel.b, limit), amount);
          return pixel;
        }
        return vec3(
          pixel.r - (pixel.r - (pixel.g + pixel.b) * 0.5) * amount * uKeyColor.r,
          pixel.g - (pixel.g - (pixel.r + pixel.b) * 0.5) * amount * uKeyColor.g,
          pixel.b - (pixel.b - (pixel.r + pixel.g) * 0.5) * amount * uKeyColor.b
        );
      }

      vec2 rotateMaskUv(vec2 uv) {
        vec2 center = vec2(uMask.x + uMask.z * 0.5, uMask.y + uMask.w * 0.5);
        float angle = -uMaskRotation * 3.14159265 / 180.0;
        vec2 delta = uv - center;
        float c = cos(angle);
        float s = sin(angle);
        return vec2(center.x + delta.x * c - delta.y * s, center.y + delta.x * s + delta.y * c);
      }

      float maskAlpha(vec2 uv) {
        if (uMaskKind == 0) return 1.0;
        uv = rotateMaskUv(uv);
        float inside = 0.0;
        if (uMaskKind == 1 || uMaskKind == 3) {
          float left = uMask.x;
          float top = uMask.y;
          float right = uMask.x + uMask.z;
          float bottom = uMask.y + uMask.w;
          float dx = min(uv.x - left, right - uv.x);
          float dy = min(uv.y - top, bottom - uv.y);
          float edge = min(dx, dy);
          inside = uFeather > 0.0 ? clamp(edge / uFeather, 0.0, 1.0) : (edge >= 0.0 ? 1.0 : 0.0);
          if (uMaskKind == 3) {
            float t = clamp((uv.x - left) / max(uMask.z, 0.000001), 0.0, 1.0);
            inside *= t;
          }
        } else if (uMaskKind == 4) {
          vec2 center = vec2(uMask.x + uMask.z * 0.5, uMask.y + uMask.w * 0.5);
          float dist = abs(uv.x - center.x) / max(uMask.z * 0.5, 0.000001);
          inside = uFeather > 0.0 ? clamp((1.0 - dist) / max(uFeather, 0.000001), 0.0, 1.0) : (dist <= 1.0 ? 1.0 : 0.0);
        } else if (uMaskKind == 2) {
          vec2 center = vec2(uMask.x + uMask.z * 0.5, uMask.y + uMask.w * 0.5);
          vec2 radius = vec2(max(uMask.z * 0.5, 0.000001), max(uMask.w * 0.5, 0.000001));
          float n = length((uv - center) / radius);
          inside = uFeather > 0.0 ? clamp((1.0 - n) / max(uFeather, 0.000001), 0.0, 1.0) : (n <= 1.0 ? 1.0 : 0.0);
        }
        return uInvert == 1 ? 1.0 - inside : inside;
      }

      void main() {
        vec4 color = texture2D(uTexSampler, vTexSamplingCoord);
        vec3 rgb = color.rgb;
        float alpha = color.a;
        if (uChromaEnabled == 1) {
          float keyed = chromaAlpha(rgb);
          if (uChromaFeather > 0.0) {
            float n = chromaAlpha(texture2D(uTexSampler, vTexSamplingCoord + vec2(0.002, 0.0)).rgb);
            keyed = mix(keyed, n, clamp(uChromaFeather, 0.0, 1.0));
          }
          alpha *= keyed;
          rgb = suppressSpill(rgb);
          if (uShowMatte == 1) {
            gl_FragColor = vec4(vec3(alpha), 1.0);
            return;
          }
        }
        alpha *= maskAlpha(vTexSamplingCoord);
        gl_FragColor = vec4(rgb, alpha);
      }
    """
  }
}
