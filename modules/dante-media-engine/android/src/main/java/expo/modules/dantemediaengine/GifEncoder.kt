package expo.modules.dantemediaengine

import java.io.ByteArrayOutputStream
import kotlin.math.ceil
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class GifEncodeOptions(
  val width: Int,
  val height: Int,
  val fps: Int,
  val colors: Int = 256,
  val dither: Boolean = true,
  val loop: Boolean = true
)

object GifEncoder {
  fun encode(frames: List<ByteArray>, options: GifEncodeOptions): ByteArray {
    require(frames.isNotEmpty()) { "GIF needs at least one frame" }
    val palette = medianCut(frames, options.width, options.height, options.colors.coerceIn(2, 256))
    val indexed = frames.map { quantize(it, options.width, options.height, palette, options.dither) }
    val out = ByteArrayOutputStream()
    out.write("GIF89a".toByteArray())
    writeShort(out, options.width)
    writeShort(out, options.height)
    val paletteBits = max(1, ceil(log2(palette.size.toDouble())).toInt())
    val tableSize = 1 shl paletteBits
    out.write(0x80 or ((paletteBits - 1) and 7))
    out.write(0)
    out.write(0)
    for (i in 0 until tableSize) {
      val color = palette.getOrElse(i) { intArrayOf(0, 0, 0) }
      out.write(color[0]); out.write(color[1]); out.write(color[2])
    }
    if (options.loop) {
      out.write(0x21); out.write(0xff); out.write(0x0b)
      out.write("NETSCAPE2.0".toByteArray())
      out.write(byteArrayOf(0x03, 0x01, 0x00, 0x00, 0x00))
    }
    val delays = delays(frames.size, options.fps)
    indexed.forEachIndexed { index, pixels ->
      out.write(byteArrayOf(0x21, 0xf9.toByte(), 0x04, 0x00))
      writeShort(out, delays[index])
      out.write(0); out.write(0)
      out.write(0x2c)
      writeShort(out, 0); writeShort(out, 0)
      writeShort(out, options.width); writeShort(out, options.height)
      out.write(0)
      val minCodeSize = max(2, paletteBits)
      out.write(minCodeSize)
      val compressed = lzw(pixels, minCodeSize)
      var offset = 0
      while (offset < compressed.size) {
        val size = min(255, compressed.size - offset)
        out.write(size)
        out.write(compressed, offset, size)
        offset += size
      }
      out.write(0)
    }
    out.write(0x3b)
    return out.toByteArray()
  }

  fun startsWithHeader(bytes: ByteArray): Boolean {
    return bytes.size >= 6 && String(bytes, 0, 6) == "GIF89a"
  }

  private fun delays(frameCount: Int, fps: Int): IntArray {
    val target = 100.0 / max(1, fps)
    val result = IntArray(frameCount)
    var emitted = 0
    for (i in 0 until frameCount) {
      val ideal = ((i + 1) * target).roundToInt()
      val delay = max(2, ideal - emitted)
      result[i] = delay
      emitted += delay
    }
    return result
  }

  private fun medianCut(frames: List<ByteArray>, width: Int, height: Int, maxColors: Int): List<IntArray> {
    val samples = ArrayList<IntArray>()
    val step = max(1, (width * height) / 2048)
    for (frame in frames) {
      var i = 0
      while (i < width * height) {
        val o = i * 4
        if (o + 2 < frame.size) samples.add(intArrayOf(frame[o].toInt() and 255, frame[o + 1].toInt() and 255, frame[o + 2].toInt() and 255))
        i += step
      }
    }
    var boxes: MutableList<MutableList<IntArray>> = mutableListOf(samples)
    while (boxes.size < maxColors) {
      boxes.sortByDescending { range(it) }
      val box = boxes.removeAt(0)
      if (box.size < 2) {
        boxes.add(box)
        break
      }
      val channel = widest(box)
      box.sortBy { it[channel] }
      val mid = box.size / 2
      boxes.add(box.subList(0, mid).map { it.copyOf() }.toMutableList())
      boxes.add(box.subList(mid, box.size).map { it.copyOf() }.toMutableList())
    }
    return boxes.map { average(it) }
  }

  private fun quantize(frame: ByteArray, width: Int, height: Int, palette: List<IntArray>, dither: Boolean): ByteArray {
    val out = ByteArray(width * height)
    val error = if (dither) FloatArray(width * height * 3) else null
    for (y in 0 until height) {
      for (x in 0 until width) {
        val i = y * width + x
        val o = i * 4
        var r = frame[o].toInt() and 255
        var g = frame[o + 1].toInt() and 255
        var b = frame[o + 2].toInt() and 255
        if (error != null) {
          r = clamp(r + error[i * 3])
          g = clamp(g + error[i * 3 + 1])
          b = clamp(b + error[i * 3 + 2])
        }
        val index = nearest(r, g, b, palette)
        out[i] = index.toByte()
        if (error != null) {
          val chosen = palette[index]
          val er = (r - chosen[0]).toFloat()
          val eg = (g - chosen[1]).toFloat()
          val eb = (b - chosen[2]).toFloat()
          spread(error, width, height, x + 1, y, er, eg, eb, 7f / 16f)
          spread(error, width, height, x - 1, y + 1, er, eg, eb, 3f / 16f)
          spread(error, width, height, x, y + 1, er, eg, eb, 5f / 16f)
          spread(error, width, height, x + 1, y + 1, er, eg, eb, 1f / 16f)
        }
      }
    }
    return out
  }

  private fun lzw(indices: ByteArray, minCodeSize: Int): ByteArray {
    val clear = 1 shl minCodeSize
    val end = clear + 1
    var codeSize = minCodeSize + 1
    var nextCode = end + 1
    val dict = HashMap<String, Int>()
    fun reset() {
      dict.clear()
      for (i in 0 until clear) dict[i.toString()] = i
      codeSize = minCodeSize + 1
      nextCode = end + 1
    }
    reset()
    val bits = ArrayList<Int>()
    var acc = 0
    var accBits = 0
    fun write(code: Int) {
      acc = acc or (code shl accBits)
      accBits += codeSize
      while (accBits >= 8) {
        bits.add(acc and 255)
        acc = acc shr 8
        accBits -= 8
      }
    }
    write(clear)
    var w = (indices[0].toInt() and 255).toString()
    for (i in 1 until indices.size) {
      val k = (indices[i].toInt() and 255).toString()
      val wk = "$w,$k"
      if (dict.containsKey(wk)) {
        w = wk
      } else {
        write(dict[w] ?: 0)
        if (nextCode < 4096) {
          dict[wk] = nextCode
          nextCode += 1
          if (nextCode == (1 shl codeSize) && codeSize < 12) codeSize += 1
        } else {
          write(clear)
          reset()
        }
        w = k
      }
    }
    write(dict[w] ?: 0)
    write(end)
    if (accBits > 0) bits.add(acc and 255)
    return ByteArray(bits.size) { bits[it].toByte() }
  }

  private fun nearest(r: Int, g: Int, b: Int, palette: List<IntArray>): Int {
    var best = 0
    var bestDist = Int.MAX_VALUE
    palette.forEachIndexed { index, color ->
      val d = (r - color[0]) * (r - color[0]) + (g - color[1]) * (g - color[1]) + (b - color[2]) * (b - color[2])
      if (d < bestDist) {
        bestDist = d
        best = index
      }
    }
    return best
  }

  private fun range(box: List<IntArray>): Int = max(span(box, 0), max(span(box, 1), span(box, 2)))
  private fun widest(box: List<IntArray>): Int {
    val r = span(box, 0); val g = span(box, 1); val b = span(box, 2)
    return if (r >= g && r >= b) 0 else if (g >= b) 1 else 2
  }
  private fun span(box: List<IntArray>, channel: Int): Int {
    var minV = 255; var maxV = 0
    for (c in box) { minV = min(minV, c[channel]); maxV = max(maxV, c[channel]) }
    return maxV - minV
  }
  private fun average(box: List<IntArray>): IntArray {
    if (box.isEmpty()) return intArrayOf(0, 0, 0)
    var r = 0; var g = 0; var b = 0
    for (c in box) { r += c[0]; g += c[1]; b += c[2] }
    return intArrayOf(r / box.size, g / box.size, b / box.size)
  }
  private fun spread(error: FloatArray, width: Int, height: Int, x: Int, y: Int, er: Float, eg: Float, eb: Float, factor: Float) {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    val i = (y * width + x) * 3
    error[i] += er * factor
    error[i + 1] += eg * factor
    error[i + 2] += eb * factor
  }
  private fun clamp(value: Float): Int = min(255, max(0, value.roundToInt()))
  private fun clamp(value: Int): Int = min(255, max(0, value))
  private fun writeShort(out: ByteArrayOutputStream, value: Int) {
    out.write(value and 255)
    out.write((value shr 8) and 255)
  }
}
