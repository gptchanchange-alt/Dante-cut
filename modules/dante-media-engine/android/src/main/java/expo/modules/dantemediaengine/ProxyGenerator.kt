package expo.modules.dantemediaengine

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

internal object ProxyGenerator {
  fun generate(context: Context, uriString: String, outputPath: String, height: Int = 480): ProxyRecord {
    val output = File(DiskCache.nativePath(outputPath))
    output.parentFile?.mkdirs()
    val firstError = runOnce(context, uriString, output, height, HdrToneMap.preferredMode())
    if (firstError != null) {
      val retryError = runOnce(context, uriString, output, height, HdrToneMap.fallbackMode())
      if (retryError != null) {
        throw IllegalStateException(retryError)
      }
    }
    return ProxyRecord(uri = uriString, proxyPath = output.absolutePath, height = height, completed = output.exists())
  }

  private fun runOnce(context: Context, uriString: String, output: File, height: Int, hdrMode: Int): String? {
    if (output.exists()) output.delete()
    val latch = CountDownLatch(1)
    val error = AtomicReference<String?>(null)
    val started = AtomicBoolean(false)
    Handler(Looper.getMainLooper()).post {
      val bitrate = if (height >= 720) 4_000_000 else 2_000_000
      val encoderFactory = DefaultEncoderFactory.Builder(context)
        .setRequestedVideoEncoderSettings(
          VideoEncoderSettings.Builder()
            .setBitrate(bitrate)
            .setiFrameIntervalSeconds(0f)
            .build()
        )
        .build()
      val transformer = Transformer.Builder(context).setEncoderFactory(encoderFactory).build()
      transformer.addListener(object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          latch.countDown()
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
          error.set(exportException.message ?: "Proxy generation failed")
          latch.countDown()
        }
      })
      val edited = EditedMediaItem.Builder(MediaItem.fromUri(Uri.parse(uriString)))
        .setEffects(Effects(emptyList(), listOf(Presentation.createForHeight(height))))
        .build()
      val composition = Composition.Builder(EditedMediaItemSequence.Builder(edited).build())
        .setHdrMode(hdrMode)
        .build()
      transformer.start(composition, output.absolutePath)
      started.set(true)
    }
    if (!latch.await(120, TimeUnit.SECONDS)) {
      return "Proxy generation timed out"
    }
    return error.get()
  }
}
