package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.opengl.GLES20
import android.opengl.GLUtils
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import java.io.File
import kotlin.math.min

data class BackgroundRemovalParams(
  val enabled: Boolean = false,
  val mode: String = "blur",
  val fillR: Float = 0f,
  val fillG: Float = 0f,
  val fillB: Float = 0f,
  val maskPath: String? = null,
  val maskDir: String? = null,
  val maskFps: Int = 15,
  val feather: Float = 0.12f
)

class DanteBackgroundRemovalEffect(private val params: BackgroundRemovalParams) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return BackgroundRemovalShaderProgram(params, useHdr)
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean = !params.enabled
}

private class BackgroundRemovalShaderProgram(
  private val params: BackgroundRemovalParams,
  useHdr: Boolean
) : BaseGlShaderProgram(useHdr, 1) {
  private val program: GlProgram = try {
    GlProgram(VERTEX, FRAGMENT)
  } catch (error: Exception) {
    throw VideoFrameProcessingException.from(error)
  }
  private var maskTexture = 0
  private var loadedKey: String? = null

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
      val sample = resolveMask(presentationTimeUs)
      if (sample != null && sample.key != loadedKey) {
        uploadMask(sample.bitmap)
        loadedKey = sample.key
      }
      program.use()
      program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
      program.setSamplerTexIdUniform("uMaskSampler", if (maskTexture != 0) maskTexture else inputTexId, 1)
      program.setFloatUniform("uHasMask", if (maskTexture != 0) 1f else 0f)
      program.setFloatUniform("uFeather", params.feather.coerceIn(0.02f, 0.45f))
      program.setFloatUniform(
        "uMode",
        when (params.mode) {
          "transparent" -> 0f
          "solid" -> 1f
          else -> 2f
        }
      )
      program.setFloatsUniform("uFill", floatArrayOf(params.fillR, params.fillG, params.fillB))
      program.bindAttributesAndUniforms()
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
      GlUtil.checkGlError()
    } catch (error: Exception) {
      throw VideoFrameProcessingException.from(error)
    }
  }

  override fun release() {
    super.release()
    if (maskTexture != 0) {
      GLES20.glDeleteTextures(1, intArrayOf(maskTexture), 0)
      maskTexture = 0
    }
    program.delete()
  }

  private data class MaskSample(val key: String, val bitmap: Bitmap)

  private fun resolveMask(presentationTimeUs: Long): MaskSample? {
    val single = params.maskPath?.removePrefix("file://")?.takeIf { it.isNotBlank() && File(it).exists() }
    if (params.maskDir.isNullOrBlank() && single != null) {
      val bitmap = BitmapFactory.decodeFile(single) ?: return null
      return MaskSample(single, bitmap)
    }
    val dir = params.maskDir?.removePrefix("file://") ?: return single?.let { path ->
      BitmapFactory.decodeFile(path)?.let { MaskSample(path, it) }
    }
    val folder = File(dir)
    if (!folder.isDirectory) return null
    val fps = params.maskFps.coerceIn(1, 30)
    val exact = (presentationTimeUs / 1_000_000.0) * fps
    val index0 = exact.toInt().coerceAtLeast(0)
    val fraction = (exact - index0).toFloat().coerceIn(0f, 1f)
    val first = decodeMask(folder, index0) ?: decodeNearest(folder, index0) ?: return null
    val second = decodeMask(folder, index0 + 1)
    if (second == null || fraction <= 0.001f) {
      return MaskSample("mask-$index0", first)
    }
    val blended = blend(first, second, fraction)
    first.recycle()
    second.recycle()
    return MaskSample("mask-$index0-${index0 + 1}-${"%.3f".format(fraction)}", blended)
  }

  private fun decodeMask(folder: File, index: Int): Bitmap? {
    val file = File(folder, "mask_%04d.png".format(index))
    return if (file.exists()) BitmapFactory.decodeFile(file.absolutePath) else null
  }

  private fun decodeNearest(folder: File, index: Int): Bitmap? {
    return folder.listFiles()?.filter { it.name.startsWith("mask_") }?.minByOrNull { file ->
      val value = file.name.removePrefix("mask_").removeSuffix(".png").toIntOrNull() ?: 0
      kotlin.math.abs(value - index)
    }?.let { BitmapFactory.decodeFile(it.absolutePath) }
  }

  private fun blend(a: Bitmap, b: Bitmap, fraction: Float): Bitmap {
    val width = min(a.width, b.width)
    val height = min(a.height, b.height)
    val out = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val left = IntArray(width)
    val right = IntArray(width)
    val mixed = IntArray(width)
    for (y in 0 until height) {
      a.getPixels(left, 0, width, 0, y, width, 1)
      b.getPixels(right, 0, width, 0, y, width, 1)
      for (x in 0 until width) {
        val alphaA = Color.alpha(left[x])
        val alphaB = Color.alpha(right[x])
        val alpha = (alphaA * (1f - fraction) + alphaB * fraction).toInt().coerceIn(0, 255)
        mixed[x] = Color.argb(alpha, 255, 255, 255)
      }
      out.setPixels(mixed, 0, width, 0, y, width, 1)
    }
    return out
  }

  private fun uploadMask(bitmap: Bitmap) {
    if (maskTexture == 0) {
      val textures = IntArray(1)
      GLES20.glGenTextures(1, textures, 0)
      maskTexture = textures[0]
    }
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, maskTexture)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bitmap, 0)
    bitmap.recycle()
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
      uniform sampler2D uMaskSampler;
      uniform float uHasMask;
      uniform float uMode;
      uniform float uFeather;
      uniform vec3 uFill;
      varying vec2 vTexSamplingCoord;
      vec4 sampleBlur(vec2 uv) {
        vec4 sum = vec4(0.0);
        for (int x = -2; x <= 2; x++) {
          for (int y = -2; y <= 2; y++) {
            sum += texture2D(uTexSampler, clamp(uv + vec2(float(x), float(y)) * 0.008, 0.0, 1.0));
          }
        }
        return sum / 25.0;
      }
      float sampleMask(vec2 uv) {
        float sum = 0.0;
        sum += texture2D(uMaskSampler, uv).a * 0.4;
        sum += texture2D(uMaskSampler, clamp(uv + vec2(0.002, 0.0), 0.0, 1.0)).a * 0.15;
        sum += texture2D(uMaskSampler, clamp(uv - vec2(0.002, 0.0), 0.0, 1.0)).a * 0.15;
        sum += texture2D(uMaskSampler, clamp(uv + vec2(0.0, 0.002), 0.0, 1.0)).a * 0.15;
        sum += texture2D(uMaskSampler, clamp(uv - vec2(0.0, 0.002), 0.0, 1.0)).a * 0.15;
        float feather = max(uFeather, 0.02);
        return smoothstep(0.5 - feather, 0.5 + feather, sum);
      }
      void main() {
        vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
        float mask = uHasMask > 0.5 ? sampleMask(vTexSamplingCoord) : 1.0;
        vec4 background = src;
        if (uMode < 0.5) {
          background = vec4(0.0);
        } else if (uMode < 1.5) {
          background = vec4(uFill, 1.0);
        } else {
          background = sampleBlur(vTexSamplingCoord);
        }
        gl_FragColor = mix(background, src, mask);
      }
    """
  }
}
