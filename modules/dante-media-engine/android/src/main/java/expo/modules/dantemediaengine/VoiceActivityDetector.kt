package expo.modules.dantemediaengine

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sqrt

data class SpeechSegment(
  val startUs: Long,
  val endUs: Long,
  val energy: Double
)

object VoiceActivityDetector {
  fun detect(
    pcm: PcmAudio,
    frameMs: Int = 30,
    minSpeechMs: Int = 280,
    hangoverMs: Int = 180,
    energyThreshold: Double = 0.018
  ): List<SpeechSegment> {
    val frameSamples = max(1, pcm.sampleRate * frameMs / 1000)
    val energies = ArrayList<Double>()
    var offset = 0
    while (offset < pcm.samples.size) {
      val end = minOf(pcm.samples.size, offset + frameSamples)
      var sum = 0.0
      var zc = 0
      var previous = 0
      for (index in offset until end) {
        val value = pcm.samples[index] / 32768.0
        sum += value * value
        val sign = if (pcm.samples[index] >= 0) 1 else -1
        if (index > offset && sign != previous) zc += 1
        previous = sign
      }
      val rms = sqrt(sum / max(1, end - offset))
      val zcr = zc.toDouble() / max(1, end - offset)
      energies.add(if (zcr in 0.02..0.45) rms else rms * 0.35)
      offset = end
    }
    val noiseFloor = energies.sorted().let { sorted ->
      if (sorted.isEmpty()) energyThreshold else sorted[(sorted.size * 0.2).toInt().coerceIn(0, sorted.lastIndex)]
    }
    val threshold = max(energyThreshold, noiseFloor * 2.4)
    val hangoverFrames = max(1, hangoverMs / frameMs)
    val minFrames = max(1, minSpeechMs / frameMs)
    val segments = mutableListOf<SpeechSegment>()
    var startFrame = -1
    var silent = 0
    var peak = 0.0
    energies.forEachIndexed { index, energy ->
      val voiced = energy >= threshold
      if (voiced) {
        if (startFrame < 0) startFrame = index
        silent = 0
        peak = max(peak, energy)
      } else if (startFrame >= 0) {
        silent += 1
        if (silent >= hangoverFrames) {
          val endFrame = index - silent + 1
          if (endFrame - startFrame >= minFrames) {
            segments.add(toSegment(startFrame, endFrame, frameMs, peak))
          }
          startFrame = -1
          silent = 0
          peak = 0.0
        }
      }
    }
    if (startFrame >= 0 && energies.size - startFrame >= minFrames) {
      segments.add(toSegment(startFrame, energies.size, frameMs, peak))
    }
    return segments
  }

  fun rms(samples: ShortArray): Double {
    if (samples.isEmpty()) return 0.0
    var sum = 0.0
    for (sample in samples) {
      val value = sample / 32768.0
      sum += value * value
    }
    return sqrt(sum / samples.size)
  }

  fun peakAbs(samples: ShortArray): Int {
    var peak = 0
    for (sample in samples) peak = max(peak, abs(sample.toInt()))
    return peak
  }

  private fun toSegment(startFrame: Int, endFrame: Int, frameMs: Int, energy: Double): SpeechSegment {
    return SpeechSegment(
      startUs = startFrame * frameMs * 1000L,
      endUs = endFrame * frameMs * 1000L,
      energy = energy
    )
  }
}
