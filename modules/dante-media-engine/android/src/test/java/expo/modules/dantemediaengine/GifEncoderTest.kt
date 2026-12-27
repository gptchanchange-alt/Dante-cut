package expo.modules.dantemediaengine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GifEncoderTest {
  @Test
  fun encodesGif89aHeaderAndLoopExtension() {
    val frame = ByteArray(8 * 8 * 4) { index -> if (index % 4 == 3) 255.toByte() else 40 }
    val gif = GifEncoder.encode(
      listOf(frame, frame),
      GifEncodeOptions(width = 8, height = 8, fps = 10, colors = 128, dither = true)
    )
    assertTrue(GifEncoder.startsWithHeader(gif))
    assertTrue(String(gif).contains("NETSCAPE2.0"))
    assertEquals(';', gif.last().toInt().toChar())
  }

  @Test
  fun parsesCubeDomainAndOneD() {
    val lut = CubeLutParser.parse(
      """
      TITLE "One"
      LUT_1D_SIZE 2
      DOMAIN_MIN 0 0 0
      DOMAIN_MAX 1 1 1
      0 0 0
      1 1 1
      """.trimIndent()
    )
    assertEquals("1d", lut.kind)
    assertEquals(2, lut.size)
  }
}
