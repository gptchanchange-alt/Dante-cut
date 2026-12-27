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

class DanteFrameBlendEffect(
  private val enabled: Boolean,
  private val amount: Float
) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return FrameBlendShaderProgram(enabled, amount.coerceIn(0f, 0.85f), useHdr)
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = !enabled || amount <= 0.01f
}

private class FrameBlendShaderProgram(
  private val enabled: Boolean,
  private val amount: Float,
  useHdr: Boolean
) : BaseGlShaderProgram(useHdr, 1) {
  private val program: GlProgram = try {
    GlProgram(VERTEX, FRAGMENT)
  } catch (error: Exception) {
    throw VideoFrameProcessingException.from(error)
  }
  private var previousTexture = 0
  private var width = 0
  private var height = 0
  private var hasPrevious = false

  init {
    program.setBufferAttribute("aFramePosition", GlUtil.getNormalizedCoordinateBounds(), 2)
  }

  override fun configure(inputWidth: Int, inputHeight: Int): Size {
    width = inputWidth
    height = inputHeight
    return Size(inputWidth, inputHeight)
  }

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    try {
      ensurePreviousTexture()
      program.use()
      program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
      program.setSamplerTexIdUniform("uPrevSampler", if (hasPrevious) previousTexture else inputTexId, 1)
      program.setFloatUniform("uAmount", if (enabled && hasPrevious) amount else 0f)
      program.bindAttributesAndUniforms()
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
      GlUtil.checkGlError()
      copyCurrentToPrevious(inputTexId)
      hasPrevious = true
    } catch (error: Exception) {
      throw VideoFrameProcessingException.from(error, presentationTimeUs)
    }
  }

  override fun release() {
    super.release()
    if (previousTexture != 0) {
      GLES20.glDeleteTextures(1, intArrayOf(previousTexture), 0)
      previousTexture = 0
    }
    program.delete()
  }

  private fun ensurePreviousTexture() {
    if (previousTexture != 0) return
    val textures = IntArray(1)
    GLES20.glGenTextures(1, textures, 0)
    previousTexture = textures[0]
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, previousTexture)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexImage2D(
      GLES20.GL_TEXTURE_2D,
      0,
      GLES20.GL_RGBA,
      width.coerceAtLeast(1),
      height.coerceAtLeast(1),
      0,
      GLES20.GL_RGBA,
      GLES20.GL_UNSIGNED_BYTE,
      null
    )
  }

  private fun copyCurrentToPrevious(inputTexId: Int) {
    val framebuffer = IntArray(1)
    GLES20.glGenFramebuffers(1, framebuffer, 0)
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, framebuffer[0])
    GLES20.glFramebufferTexture2D(
      GLES20.GL_FRAMEBUFFER,
      GLES20.GL_COLOR_ATTACHMENT0,
      GLES20.GL_TEXTURE_2D,
      previousTexture,
      0
    )
    program.use()
    program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
    program.setSamplerTexIdUniform("uPrevSampler", inputTexId, 1)
    program.setFloatUniform("uAmount", 0f)
    program.bindAttributesAndUniforms()
    GLES20.glViewport(0, 0, width.coerceAtLeast(1), height.coerceAtLeast(1))
    GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
    GLES20.glDeleteFramebuffers(1, framebuffer, 0)
    GlUtil.checkGlError()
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
      uniform sampler2D uPrevSampler;
      uniform float uAmount;
      varying vec2 vTexSamplingCoord;
      void main() {
        vec4 current = texture2D(uTexSampler, vTexSamplingCoord);
        vec4 previous = texture2D(uPrevSampler, vTexSamplingCoord);
        gl_FragColor = mix(current, previous, clamp(uAmount, 0.0, 0.85));
      }
    """
  }
}
