package expo.modules.dantemediaengine

import android.content.Context
import android.opengl.GLES20
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

data class CubeLutData(
  val title: String,
  val size: Int,
  val rgb: FloatArray
)

object CubeLutParser {
  fun parse(text: String): CubeLutData {
    var title = "Untitled LUT"
    var size = 0
    val values = ArrayList<Float>()
    text.lineSequence().forEach { raw ->
      val line = raw.trim()
      if (line.isEmpty() || line.startsWith("#")) return@forEach
      when {
        line.startsWith("TITLE") -> title = line.removePrefix("TITLE").trim().trim('"')
        line.startsWith("LUT_3D_SIZE") -> size = line.split(Regex("\\s+")).getOrNull(1)?.toIntOrNull() ?: 0
        line.startsWith("DOMAIN_") -> Unit
        line.first().isDigit() || line.startsWith("-") || line.startsWith("+") || line.startsWith(".") -> {
          val parts = line.split(Regex("\\s+")).mapNotNull { it.toFloatOrNull() }
          if (parts.size < 3) throw IllegalArgumentException("Invalid LUT sample: $line")
          values.add(parts[0]); values.add(parts[1]); values.add(parts[2])
        }
      }
    }
    if (size < 2 || size > 64) throw IllegalArgumentException("LUT_3D_SIZE must be between 2 and 64")
    if (values.size != size * size * size * 3) {
      throw IllegalArgumentException("LUT lattice is incomplete")
    }
    return CubeLutData(title, size, values.toFloatArray())
  }

  fun parseFile(path: String): CubeLutData {
    val file = File(path.removePrefix("file://"))
    return parse(file.readText())
  }
}

class LutGlEffect(
  private val lutPath: String,
  private val intensity: Float
) : GlEffect {
  override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
    return LutShaderProgram(CubeLutParser.parseFile(lutPath), intensity.coerceIn(0f, 1f))
  }

  override fun isNoOp(inputWidth: Int, inputHeight: Int): Boolean {
    return intensity <= 0.001f || lutPath.isBlank()
  }
}

private class LutShaderProgram(
  private val lut: CubeLutData,
  private val intensity: Float
) : DanteBaseShaderProgram(false, FRAGMENT) {
  private var lutTexId: Int = 0

  override fun onConfigured(inputWidth: Int, inputHeight: Int) {
    if (lutTexId != 0) return
    val atlasW = lut.size * lut.size
    val atlasH = lut.size
    val bytes = ByteBuffer.allocateDirect(atlasW * atlasH * 4).order(ByteOrder.nativeOrder())
    for (b in 0 until lut.size) {
      for (g in 0 until lut.size) {
        for (r in 0 until lut.size) {
          val index = ((b * lut.size + g) * lut.size + r) * 3
          val x = r + b * lut.size
          val y = g
          val offset = (y * atlasW + x) * 4
          bytes.put(offset, (lut.rgb[index] * 255f).toInt().coerceIn(0, 255).toByte())
          bytes.put(offset + 1, (lut.rgb[index + 1] * 255f).toInt().coerceIn(0, 255).toByte())
          bytes.put(offset + 2, (lut.rgb[index + 2] * 255f).toInt().coerceIn(0, 255).toByte())
          bytes.put(offset + 3, 255.toByte())
        }
      }
    }
    bytes.position(0)
    val ids = IntArray(1)
    GLES20.glGenTextures(1, ids, 0)
    lutTexId = ids[0]
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, lutTexId)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexImage2D(
      GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, atlasW, atlasH, 0,
      GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, bytes
    )
  }

  override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
    try {
      program.use()
      program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
      program.setSamplerTexIdUniform("uLutSampler", lutTexId, 1)
      program.setFloatUniform("uIntensity", intensity)
      program.setFloatUniform("uSize", lut.size.toFloat())
      program.bindAttributesAndUniforms()
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    } catch (error: Exception) {
      throw VideoFrameProcessingException.from(error, presentationTimeUs)
    }
  }

  override fun release() {
    if (lutTexId != 0) {
      GLES20.glDeleteTextures(1, intArrayOf(lutTexId), 0)
      lutTexId = 0
    }
    super.release()
  }

  companion object {
    private const val FRAGMENT = """
      precision mediump float;
      uniform sampler2D uTexSampler;
      uniform sampler2D uLutSampler;
      varying vec2 vTexSamplingCoord;
      uniform float uIntensity;
      uniform float uSize;
      vec3 sampleLut(vec3 color) {
        float size = uSize;
        float maxIndex = size - 1.0;
        vec3 scaled = clamp(color, 0.0, 1.0) * maxIndex;
        float b0 = floor(scaled.b);
        float b1 = min(b0 + 1.0, maxIndex);
        float tb = scaled.b - b0;
        vec2 atlas = vec2(size * size, size);
        vec2 uv0 = vec2((scaled.r + b0 * size + 0.5) / atlas.x, (scaled.g + 0.5) / atlas.y);
        vec2 uv1 = vec2((scaled.r + b1 * size + 0.5) / atlas.x, (scaled.g + 0.5) / atlas.y);
        vec3 c0 = texture2D(uLutSampler, uv0).rgb;
        vec3 c1 = texture2D(uLutSampler, uv1).rgb;
        return mix(c0, c1, tb);
      }
      void main() {
        vec4 src = texture2D(uTexSampler, vTexSamplingCoord);
        vec3 graded = sampleLut(src.rgb);
        gl_FragColor = vec4(mix(src.rgb, graded, clamp(uIntensity, 0.0, 1.0)), src.a);
      }
    """
  }
}
