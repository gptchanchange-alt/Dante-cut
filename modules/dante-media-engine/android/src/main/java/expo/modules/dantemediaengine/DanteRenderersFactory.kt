package expo.modules.dantemediaengine

import android.content.Context
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink

class DanteRenderersFactory(
  context: Context,
  private val processors: DantePreviewProcessors
) : DefaultRenderersFactory(context) {
  override fun buildAudioSink(
    context: Context,
    enableFloatOutput: Boolean,
    enableAudioTrackPlaybackParams: Boolean
  ): AudioSink {
    return DefaultAudioSink.Builder(context)
      .setAudioProcessorChain(DefaultAudioSink.DefaultAudioProcessorChain(*processors.asArray()))
      .setEnableFloatOutput(enableFloatOutput)
      .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
      .build()
  }
}
