package expo.modules.dantemediaengine

import android.opengl.GLES20
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.effect.BaseGlShaderProgram

internal const val DANTE_VERTEX = """
  attribute vec4 aFramePosition;
  varying vec2 vTexSamplingCoord;
  void main() {
    gl_Position = aFramePosition;
    vTexSamplingCoord = vec2(aFramePosition.x * 0.5 + 0.5, aFramePosition.y * 0.5 + 0.5);
  }
"""

internal abstract class DanteBaseShaderProgram(
  useHdr: Boolean,
  fragment: String
) : BaseGlShaderProgram(useHdr, 1) {
  protected val program: GlProgram = try {
    GlProgram(DANTE_VERTEX, fragment)
  } catch (error: Exception) {
    throw VideoFrameProcessingException.from(error)
  }

  protected var width: Int = 1
  protected var height: Int = 1

  init {
    program.setBufferAttribute("aFramePosition", GlUtil.getNormalizedCoordinateBounds(), 2)
  }

  override fun configure(inputWidth: Int, inputHeight: Int): Size {
    width = inputWidth.coerceAtLeast(1)
    height = inputHeight.coerceAtLeast(1)
    onConfigured(width, height)
    return Size(inputWidth, inputHeight)
  }

  protected open fun onConfigured(inputWidth: Int, inputHeight: Int) {}

  protected fun drawQuad(inputTexId: Int, presentationTimeUs: Long, bind: () -> Unit) {
    try {
      program.use()
      program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
      program.setFloatsUniform("uTexel", floatArrayOf(1f / width, 1f / height))
      bind()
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
}

internal fun hashNoise(x: Float, y: Float): Float {
  val n = Math.sin((x * 12.9898 + y * 78.233).toDouble()) * 43758.5453
  return (n - Math.floor(n)).toFloat()
}
