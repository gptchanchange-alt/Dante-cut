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
import org.json.JSONArray

class DanteTranslateEffect(
  private val fallbackX: Float,
  private val fallbackY: Float,
  private val keyframes: JSONArray?
) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return TranslateShaderProgram(fallbackX, fallbackY, keyframes, useHdr)
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean {
    val noKeys = keyframes == null || keyframes.length() == 0
    return noKeys && fallbackX == 0.5f && fallbackY == 0.5f
  }
}

private class TranslateShaderProgram(
  private val fallbackX: Float,
  private val fallbackY: Float,
  private val keyframes: JSONArray?,
  useHdr: Boolean
) : BaseGlShaderProgram(useHdr, 1) {
  private val program: GlProgram = try {
    GlProgram(VERTEX, FRAGMENT)
  } catch (error: Exception) {
    throw VideoFrameProcessingException.from(error)
  }

  init {
    program.setBufferAttribute("aFramePosition", GlUtil.getNormalizedCoordinateBounds(), 2)
  }

  override fun configure(inputWidth: Int, inputHeight: Int): Size = Size(inputWidth, inputHeight)

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    try {
      val position = sample(presentationTimeUs)
      program.use()
      program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
      program.setFloatUniform("uOffsetX", (position.first - 0.5f) * 2f)
      program.setFloatUniform("uOffsetY", (0.5f - position.second) * 2f)
      program.bindAttributesAndUniforms()
      GLES20.glClearColor(0f, 0f, 0f, 0f)
      GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
      GlUtil.checkGlError()
    } catch (error: Exception) {
      throw VideoFrameProcessingException.from(error, presentationTimeUs)
    }
  }

  override fun release() {
    super.release()
    program.delete()
  }

  private fun sample(presentationTimeUs: Long): Pair<Float, Float> {
    val keys = keyframes ?: return fallbackX to fallbackY
    if (keys.length() == 0) return fallbackX to fallbackY
    var previous = keys.getJSONObject(0)
    if (presentationTimeUs <= previous.optLong("timeUs")) {
      return previous.optDouble("x", fallbackX.toDouble()).toFloat() to previous.optDouble("y", fallbackY.toDouble()).toFloat()
    }
    for (index in 1 until keys.length()) {
      val next = keys.getJSONObject(index)
      if (presentationTimeUs <= next.optLong("timeUs")) {
        val span = (next.optLong("timeUs") - previous.optLong("timeUs")).coerceAtLeast(1L).toFloat()
        val mix = ((presentationTimeUs - previous.optLong("timeUs")).toFloat() / span).coerceIn(0f, 1f)
        val x = previous.optDouble("x").toFloat() + (next.optDouble("x").toFloat() - previous.optDouble("x").toFloat()) * mix
        val y = previous.optDouble("y").toFloat() + (next.optDouble("y").toFloat() - previous.optDouble("y").toFloat()) * mix
        return x to y
      }
      previous = next
    }
    return previous.optDouble("x", fallbackX.toDouble()).toFloat() to previous.optDouble("y", fallbackY.toDouble()).toFloat()
  }

  companion object {
    private const val VERTEX = """
      attribute vec4 aFramePosition;
      uniform float uOffsetX;
      uniform float uOffsetY;
      varying vec2 vTexSamplingCoord;
      void main() {
        gl_Position = vec4(aFramePosition.x + uOffsetX, aFramePosition.y + uOffsetY, 0.0, 1.0);
        vTexSamplingCoord = vec2(aFramePosition.x * 0.5 + 0.5, aFramePosition.y * 0.5 + 0.5);
      }
    """
    private const val FRAGMENT = """
      precision mediump float;
      uniform sampler2D uTexSampler;
      varying vec2 vTexSamplingCoord;
      void main() {
        if (vTexSamplingCoord.x < 0.0 || vTexSamplingCoord.x > 1.0 || vTexSamplingCoord.y < 0.0 || vTexSamplingCoord.y > 1.0) {
          gl_FragColor = vec4(0.0);
        } else {
          gl_FragColor = texture2D(uTexSampler, vTexSamplingCoord);
        }
      }
    """
  }
}
