package expo.modules.dantemediaengine

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.audio.SonicAudioProcessor
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

class GainAudioProcessor : BaseAudioProcessor() {
  @Volatile var gainDb: Float = 0f
  @Volatile var volume: Float = 1f

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    return if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) {
      inputAudioFormat
    } else {
      AudioProcessor.AudioFormat.NOT_SET
    }
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val gain = (10.0.pow((gainDb / 20f).toDouble()) * volume).toFloat()
    val output = replaceOutputBuffer(inputBuffer.remaining())
    while (inputBuffer.remaining() >= 2) {
      val sample = inputBuffer.short.toInt()
      val next = (sample * gain).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
      output.putShort(next.toShort())
    }
    output.flip()
  }
}

class PanAudioProcessor : BaseAudioProcessor() {
  @Volatile var pan: Float = 0f

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    return if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) inputAudioFormat else AudioProcessor.AudioFormat.NOT_SET
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val clamped = pan.coerceIn(-1f, 1f)
    val angle = ((clamped + 1f) * PI / 4.0)
    val leftGain = cos(angle).toFloat()
    val rightGain = sin(angle).toFloat()
    val output = replaceOutputBuffer(inputBuffer.remaining())
    var channel = 0
    val channels = max(1, inputAudioFormat.channelCount)
    while (inputBuffer.remaining() >= 2) {
      val sample = inputBuffer.short.toInt()
      val gain = when {
        channels < 2 -> 1f
        channel == 0 -> leftGain
        else -> rightGain
      }
      output.putShort((sample * gain).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
      channel = (channel + 1) % channels
    }
    output.flip()
  }
}

class MonoFoldAudioProcessor : BaseAudioProcessor() {
  @Volatile var enabled: Boolean = false

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    return if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) inputAudioFormat else AudioProcessor.AudioFormat.NOT_SET
  }

  override fun isActive(): Boolean = enabled && super.isActive()

  override fun queueInput(inputBuffer: ByteBuffer) {
    val channels = max(1, inputAudioFormat.channelCount)
    val output = replaceOutputBuffer(inputBuffer.remaining())
    if (!enabled || channels < 2) {
      output.put(inputBuffer)
      output.flip()
      return
    }
    while (inputBuffer.remaining() >= channels * 2) {
      var sum = 0
      repeat(channels) { sum += inputBuffer.short.toInt() }
      val mono = (sum / channels).toShort()
      repeat(channels) { output.putShort(mono) }
    }
    output.flip()
  }
}

class EqualizerAudioProcessor : BaseAudioProcessor() {
  @Volatile var bandsDb: FloatArray = floatArrayOf(0f, 0f, 0f, 0f, 0f)
  private val filters = Array(5) { Biquad() }
  private var configuredRate = 0
  private var configuredChannels = 0

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    return if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) inputAudioFormat else AudioProcessor.AudioFormat.NOT_SET
  }

  override fun onFlush() {
    filters.forEach { it.reset() }
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val channels = max(1, inputAudioFormat.channelCount)
    val sampleRate = max(1, inputAudioFormat.sampleRate)
    if (sampleRate != configuredRate || channels != configuredChannels) {
      configureFilters(sampleRate)
      configuredRate = sampleRate
      configuredChannels = channels
    }
    val output = replaceOutputBuffer(inputBuffer.remaining())
    var channel = 0
    while (inputBuffer.remaining() >= 2) {
      var sample = inputBuffer.short / 32768f
      for (band in filters.indices) {
        sample = filters[band].process(sample, channel)
      }
      val pcm = (sample * 32767f).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
      output.putShort(pcm.toShort())
      channel = (channel + 1) % channels
    }
    output.flip()
  }

  private fun configureFilters(sampleRate: Int) {
    val centers = floatArrayOf(60f, 250f, 1000f, 4000f, 12000f)
    for (index in filters.indices) {
      val gainDb = bandsDb.getOrElse(index) { 0f }
      filters[index].setPeaking(sampleRate.toFloat(), centers[index], 1.0f, gainDb)
    }
  }
}

class CompressorLimiterAudioProcessor : BaseAudioProcessor() {
  @Volatile var thresholdDb: Float = -18f
  @Volatile var ratio: Float = 3f
  @Volatile var ceilingDb: Float = -1f
  @Volatile var limiterEnabled: Boolean = true
  @Volatile var attackSec: Float = 0.01f
  @Volatile var releaseSec: Float = 0.1f
  @Volatile var kneeDb: Float = 6f
  @Volatile var makeupDb: Float = 0f
  private var envelope = 0f

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    return if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) inputAudioFormat else AudioProcessor.AudioFormat.NOT_SET
  }

  override fun onFlush() {
    envelope = 0f
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val ceiling = (32767f * 10.0.pow((ceilingDb / 20f).toDouble())).toFloat()
    val sampleRate = max(1, inputAudioFormat.sampleRate).toFloat()
    val attack = kotlin.math.exp(-1.0 / max(1.0, (attackSec * sampleRate).toDouble())).toFloat()
    val release = kotlin.math.exp(-1.0 / max(1.0, (releaseSec * sampleRate).toDouble())).toFloat()
    val output = replaceOutputBuffer(inputBuffer.remaining())
    while (inputBuffer.remaining() >= 2) {
      var sample = inputBuffer.short.toFloat()
      val detector = abs(sample) / 32767f
      envelope = if (detector > envelope) attack * envelope + (1 - attack) * detector else release * envelope + (1 - release) * detector
      val envDb = (20.0 * kotlin.math.log10(max(envelope, 1e-6f).toDouble())).toFloat()
      var gainDb = 0f
      val halfKnee = kneeDb / 2f
      if (envDb > thresholdDb + halfKnee) {
        gainDb = thresholdDb + (envDb - thresholdDb) / max(1f, ratio) - envDb
      } else if (envDb > thresholdDb - halfKnee && kneeDb > 0f) {
        val x = envDb - thresholdDb + halfKnee
        gainDb = ((1f / max(1f, ratio) - 1f) * x * x) / (2f * kneeDb)
      }
      sample *= 10.0.pow(((gainDb + makeupDb) / 20f).toDouble()).toFloat()
      if (limiterEnabled) {
        sample = sample.coerceIn(-ceiling, ceiling)
      }
      output.putShort(sample.toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
    }
    output.flip()
  }
}

class DuckingAudioProcessor : BaseAudioProcessor() {
  @Volatile var curve: FloatArray = floatArrayOf()
  @Volatile var stepUs: Long = 10_000
  private var processedFrames: Long = 0

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    return if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) inputAudioFormat else AudioProcessor.AudioFormat.NOT_SET
  }

  override fun isActive(): Boolean = curve.isNotEmpty() && super.isActive()

  override fun onFlush() {
    processedFrames = 0
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val channels = max(1, inputAudioFormat.channelCount)
    val sampleRate = max(1, inputAudioFormat.sampleRate)
    val output = replaceOutputBuffer(inputBuffer.remaining())
    while (inputBuffer.remaining() >= channels * 2) {
      val timeUs = processedFrames * 1_000_000L / sampleRate
      val index = if (stepUs <= 0) 0 else (timeUs / stepUs).toInt().coerceIn(0, max(0, curve.lastIndex))
      val gain = curve.getOrElse(index) { 1f }
      repeat(channels) {
        val sample = inputBuffer.short.toInt()
        output.putShort((sample * gain).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
      }
      processedFrames += 1
    }
    output.flip()
  }
}

class NoiseGateAudioProcessor : BaseAudioProcessor() {
  @Volatile var gateDb: Float = -48f
  @Volatile var reduction: Float = 0f
  private var previousInput = 0f
  private var previousOutput = 0f

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    return if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) inputAudioFormat else AudioProcessor.AudioFormat.NOT_SET
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val output = replaceOutputBuffer(inputBuffer.remaining())
    while (inputBuffer.remaining() >= 2) {
      val sample = inputBuffer.short
      val normalized = sample / 32767f
      val highPassed = if (reduction > 0.01f) {
        val filtered = 0.92f * (previousOutput + normalized - previousInput)
        previousInput = normalized
        previousOutput = filtered
        filtered
      } else {
        normalized
      }
      val db = 20.0 * kotlin.math.log10(max(1, abs((highPassed * 32767f).toInt())) / 32767.0)
      val gated = if (db < gateDb - reduction * 12f) 0f else highPassed * (1f - reduction * 0.25f)
      output.putShort((gated * 32767f).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
    }
    output.flip()
  }
}

class FadeEnvelopeAudioProcessor : BaseAudioProcessor() {
  @Volatile var fadeInUs: Long = 0
  @Volatile var fadeOutUs: Long = 0
  @Volatile var durationUs: Long = 0
  private var processedFrames: Long = 0

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    return if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) inputAudioFormat else AudioProcessor.AudioFormat.NOT_SET
  }

  override fun onFlush() {
    processedFrames = 0
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val channels = max(1, inputAudioFormat.channelCount)
    val sampleRate = max(1, inputAudioFormat.sampleRate)
    val output = replaceOutputBuffer(inputBuffer.remaining())
    while (inputBuffer.remaining() >= channels * 2) {
      val timeUs = processedFrames * 1_000_000L / sampleRate
      var gain = 1f
      if (fadeInUs > 0 && timeUs < fadeInUs) {
        gain *= timeUs.toFloat() / fadeInUs
      }
      val remaining = durationUs - timeUs
      if (fadeOutUs > 0 && durationUs > 0 && remaining < fadeOutUs) {
        gain *= max(0f, remaining.toFloat() / fadeOutUs)
      }
      repeat(channels) {
        val sample = inputBuffer.short.toInt()
        output.putShort((sample * gain).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
      }
      processedFrames += 1
    }
    output.flip()
  }
}

object DanteAudioProcessorFactory {
  fun previewProcessors(): DantePreviewProcessors = DantePreviewProcessors()

  fun exportChain(
    gainDb: Float,
    volume: Float,
    pan: Float,
    mono: Boolean,
    bandsDb: FloatArray,
    thresholdDb: Float,
    ratio: Float,
    ceilingDb: Float,
    gateDb: Float,
    noiseReduction: Float = 0f,
    fadeInUs: Long,
    fadeOutUs: Long,
    durationUs: Long,
    speed: Float,
    pitch: Float
  ): List<AudioProcessor> {
    val processors = DantePreviewProcessors()
    processors.apply(
      gainDb, volume, pan, mono, bandsDb, thresholdDb, ratio, ceilingDb, gateDb, noiseReduction, fadeInUs, fadeOutUs, durationUs
    )
    val sonic = SonicAudioProcessor().apply {
      setSpeed(speed.coerceIn(0.25f, 8f))
      setPitch(2.0.pow(pitch / 12.0).toFloat())
    }
    return processors.asList() + sonic
  }
}

class DantePreviewProcessors {
  val gain = GainAudioProcessor()
  val pan = PanAudioProcessor()
  val mono = MonoFoldAudioProcessor()
  val eq = EqualizerAudioProcessor()
  val compressor = CompressorLimiterAudioProcessor()
  val gate = NoiseGateAudioProcessor()
  val fade = FadeEnvelopeAudioProcessor()

  fun asArray(): Array<AudioProcessor> = arrayOf(gain, pan, mono, eq, compressor, gate, fade)

  fun asList(): List<AudioProcessor> = asArray().toList()

  fun apply(
    gainDb: Float,
    volume: Float,
    panValue: Float,
    monoEnabled: Boolean,
    bandsDb: FloatArray,
    thresholdDb: Float,
    ratio: Float,
    ceilingDb: Float,
    gateDb: Float,
    noiseReduction: Float = 0f,
    fadeInUs: Long,
    fadeOutUs: Long,
    durationUs: Long
  ) {
    gain.gainDb = gainDb
    gain.volume = volume
    pan.pan = panValue
    mono.enabled = monoEnabled
    eq.bandsDb = bandsDb
    compressor.thresholdDb = thresholdDb
    compressor.ratio = ratio
    compressor.ceilingDb = ceilingDb
    gate.gateDb = gateDb
    gate.reduction = noiseReduction.coerceIn(0f, 1f)
    fade.fadeInUs = fadeInUs
    fade.fadeOutUs = fadeOutUs
    fade.durationUs = durationUs
  }
}

private class Biquad {
  private var b0 = 1f
  private var b1 = 0f
  private var b2 = 0f
  private var a1 = 0f
  private var a2 = 0f
  private val z1 = FloatArray(8)
  private val z2 = FloatArray(8)

  fun reset() {
    z1.fill(0f)
    z2.fill(0f)
  }

  fun setPeaking(sampleRate: Float, centerHz: Float, q: Float, gainDb: Float) {
    val a = 10.0.pow((gainDb / 40f).toDouble()).toFloat()
    val w0 = (2.0 * PI * centerHz / sampleRate).toFloat()
    val alpha = (sin(w0) / (2f * q)).toFloat()
    val cosW = cos(w0).toFloat()
    val b0n = 1 + alpha * a
    val b1n = -2 * cosW
    val b2n = 1 - alpha * a
    val a0n = 1 + alpha / a
    val a1n = -2 * cosW
    val a2n = 1 - alpha / a
    b0 = b0n / a0n
    b1 = b1n / a0n
    b2 = b2n / a0n
    a1 = a1n / a0n
    a2 = a2n / a0n
  }

  fun process(sample: Float, channel: Int): Float {
    val index = channel.coerceIn(0, z1.lastIndex)
    val out = b0 * sample + z1[index]
    z1[index] = b1 * sample - a1 * out + z2[index]
    z2[index] = b2 * sample - a2 * out
    return out
  }
}
