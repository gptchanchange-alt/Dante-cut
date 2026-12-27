package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.OverlaySettings
import androidx.media3.common.SpeedParameters
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.effect.StaticOverlaySettings
import androidx.media3.effect.TextOverlay
import androidx.media3.transformer.AudioEncoderSettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

object ExportEngine {
  private val main = Handler(Looper.getMainLooper())
  private var transformer: Transformer? = null
  private val status = AtomicReference("idle")
  private val error = AtomicReference<String?>(null)
  private val outputPath = AtomicReference<String?>(null)
  @Volatile private var progress: Int = 0
  @Volatile private var appContext: Context? = null

  fun markRunning(path: String?) {
    status.set("running")
    error.set(null)
    progress = 0
    if (!path.isNullOrBlank()) outputPath.set(path)
  }

  fun markCompleted(path: String) {
    status.set("completed")
    error.set(null)
    progress = 100
    outputPath.set(path)
  }

  fun start(context: Context, requestJson: String): ExportProgressRecord {
    if (status.get() == "running" && transformer != null) {
      throw IllegalStateException("An export is already running")
    }
    appContext = context.applicationContext
    val request = JSONObject(requestJson)
    if (request.optString("container", "mp4") == "mov") {
      throw IllegalStateException("MOV output is not supported by the Media3 MP4 muxer")
    }
    val output = File(request.getString("outputPath"))
    output.parentFile?.mkdirs()
    if (output.exists()) output.delete()
    val storage = StorageProbe.snapshot(output.parentFile?.absolutePath ?: output.absolutePath)
    val durationUs = estimateDurationUs(request)
    val required = (((request.optLong("videoBitrate", 12_000_000) + request.optLong("audioBitrate", 192_000)) / 8.0) * (durationUs / 1_000_000.0) * 1.15).toLong()
    if (storage.availableBytes < required) {
      throw IllegalStateException("Not enough storage: need $required bytes, available ${storage.availableBytes} bytes")
    }
    status.set("running")
    error.set(null)
    progress = 0
    outputPath.set(output.absolutePath)
    prepareBackgroundMasks(context, request)
    ReverseMp4Builder.rewriteReversedClips(context, request)
    ExportCheckpointStore.persist(
      output.absolutePath,
      JSONObject()
        .put("status", "running")
        .put("message", "Ekspor dimulai. Progres disimpan agar dapat dipulihkan.")
        .put("outputPath", output.absolutePath)
        .put("restartPolicy", "resume-completed-segments")
    )
    val started = CountDownLatch(1)
    val startError = AtomicReference<String?>(null)
    main.post {
      try {
        val colorProfile = request.optString("colorProfile", "sdr")
        val hdrMode = HdrToneMap.modeForProfile(colorProfile)
        val videoMime = if (colorProfile == "hdr10") "video/hevc" else request.optString("videoMime", "video/avc")
        val composition = buildComposition(request, hdrMode)
        val encoderFactory = DefaultEncoderFactory.Builder(context)
          .setRequestedVideoEncoderSettings(
            VideoEncoderSettings.Builder().setBitrate(request.optInt("videoBitrate", 12_000_000)).build()
          )
          .setRequestedAudioEncoderSettings(
            AudioEncoderSettings.Builder().setBitrate(request.optInt("audioBitrate", 192_000)).build()
          )
          .setEnableFallback(true)
          .build()
        val created = Transformer.Builder(context)
          .setVideoMimeType(videoMime)
          .setAudioMimeType(request.optString("audioMime", "audio/mp4a-latm"))
          .setEncoderFactory(encoderFactory)
          .build()
        val usedFallback = AtomicReference(false)
        lateinit var listener: Transformer.Listener
        listener = object : Transformer.Listener {
          override fun onCompleted(composition: Composition, exportResult: ExportResult) {
            progress = 100
            status.set("completed")
          }

          override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
            val message = exportException.message ?: "Export failed"
            if (!usedFallback.get() && (colorProfile == "hdr10" || message.contains("HDR", ignoreCase = true) || message.contains("tone", ignoreCase = true))) {
              usedFallback.set(true)
              try {
                val retry = Transformer.Builder(context)
                  .setVideoMimeType("video/avc")
                  .setAudioMimeType(request.optString("audioMime", "audio/mp4a-latm"))
                  .setEncoderFactory(encoderFactory)
                  .build()
                retry.addListener(this)
                transformer = retry
                retry.start(buildComposition(request, HdrToneMap.fallbackMode()), output.absolutePath)
                return
              } catch (_: Exception) {
              }
            }
            status.set("failed")
            error.set(message)
          }
        }
        created.addListener(listener)
        transformer = created
        created.start(composition, output.absolutePath)
      } catch (failure: Exception) {
        status.set("failed")
        error.set(failure.message ?: "Export failed")
        startError.set(failure.message)
      } finally {
        started.countDown()
      }
    }
    if (!started.await(15, TimeUnit.SECONDS)) {
      status.set("failed")
      error.set("Export failed to start on the Media3 looper")
    }
    startError.get()?.let { throw IllegalStateException(it) }
    return snapshot()
  }

  fun poll(): ExportProgressRecord {
    val current = transformer
    if (current != null && status.get() == "running") {
      val holder = ProgressHolder()
      val latch = CountDownLatch(1)
      main.post {
        try {
          val state = current.getProgress(holder)
          if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
            progress = holder.progress
          }
        } finally {
          latch.countDown()
        }
      }
      latch.await(2, TimeUnit.SECONDS)
    }
    return snapshot()
  }

  fun fail(message: String): ExportProgressRecord {
    status.set("failed")
    error.set(message)
    return snapshot()
  }

  fun cancel(): ExportProgressRecord {
    val latch = CountDownLatch(1)
    main.post {
      try {
        transformer?.cancel()
        transformer = null
      } finally {
        latch.countDown()
      }
    }
    latch.await(5, TimeUnit.SECONDS)
    status.set("cancelled")
    error.set("Export cancelled")
    outputPath.get()?.let { path ->
      val file = File(path)
      if (file.exists()) file.delete()
    }
    return snapshot()
  }

  fun snapshot(): ExportProgressRecord {
    return ExportProgressRecord(
      status = status.get(),
      progress = progress / 100.0,
      outputPath = outputPath.get(),
      error = error.get(),
      restartPolicy = "restart-from-beginning"
    )
  }

  private fun prepareBackgroundMasks(context: Context, request: JSONObject) {
    fun scan(array: JSONArray?) {
      if (array == null) return
      for (index in 0 until array.length()) {
        val clip = array.getJSONObject(index)
        if (clip.has("clips")) {
          scan(clip.optJSONArray("clips"))
          continue
        }
        val effects = JSONObject(clip.optString("effectsJson", "{}"))
        val removal = effects.optJSONObject("backgroundRemoval") ?: continue
        if (!removal.optBoolean("enabled", false)) continue
        val uri = clip.optString("uri")
        if (uri.isBlank()) continue
        val dir = File(DiskCache.masksDir(context), DiskCache.key(uri, clip.optLong("inUs"), clip.optLong("durationUs")))
        val fps = if (removal.optString("maskQuality") == "halus") 24 else removal.optInt("maskFps", 15).let { if (it >= 24) 24 else 15 }
        try {
          SelfieSegmenterEngine.generateSequence(
            context,
            uri,
            dir.absolutePath,
            clip.optLong("inUs"),
            clip.optLong("durationUs"),
            fps
          )
          removal.put("maskDir", dir.absolutePath)
          removal.put("maskFps", fps)
          effects.put("backgroundRemoval", removal)
          clip.put("effectsJson", effects.toString())
        } catch (_: Exception) {
        }
      }
    }
    scan(request.optJSONArray("videoClips"))
    scan(request.optJSONArray("videoTracks"))
  }

  private fun buildComposition(request: JSONObject, hdrMode: Int = HdrToneMap.preferredMode()): Composition {
    val sequences = mutableListOf<EditedMediaItemSequence>()
    val videoTracks = request.optJSONArray("videoTracks")
    if (videoTracks != null && videoTracks.length() > 0) {
      for (index in 0 until videoTracks.length()) {
        val sequence = sequenceForTrack(videoTracks.getJSONObject(index), request, audioOnly = false)
        if (sequence != null) sequences.add(sequence)
      }
    } else {
      val fallback = sequenceFromClips(request.optJSONArray("videoClips"), request, audioOnly = false)
      if (fallback != null) sequences.add(fallback)
    }
    val audioTracks = request.optJSONArray("audioTracks")
    if (audioTracks != null && audioTracks.length() > 0) {
      for (index in 0 until audioTracks.length()) {
        val sequence = sequenceForTrack(audioTracks.getJSONObject(index), request, audioOnly = true)
        if (sequence != null) sequences.add(sequence)
      }
    } else {
      val fallback = sequenceFromClips(request.optJSONArray("audioClips"), request, audioOnly = true)
      if (fallback != null) sequences.add(fallback)
    }
    if (sequences.isEmpty()) {
      throw IllegalStateException("Export needs at least one clip with media")
    }
    val overlays = overlayEffect(request.optJSONArray("overlays"), request.optInt("width", 1080))
    val presentation = Presentation.createForWidthAndHeight(
      request.optInt("width", 1920),
      request.optInt("height", 1080),
      Presentation.LAYOUT_SCALE_TO_FIT
    )
    val compositionEffects = mutableListOf<androidx.media3.common.Effect>(presentation)
    if (overlays != null) compositionEffects.add(overlays)
    return Composition.Builder(sequences)
      .setEffects(Effects(emptyList(), compositionEffects))
      .setHdrMode(hdrMode)
      .build()
  }

  private fun sequenceForTrack(track: JSONObject, request: JSONObject, audioOnly: Boolean): EditedMediaItemSequence? {
    return sequenceFromClips(track.optJSONArray("clips"), request, audioOnly)
  }

  private fun sequenceFromClips(array: JSONArray?, request: JSONObject, audioOnly: Boolean): EditedMediaItemSequence? {
    if (array == null || array.length() == 0) return null
    val clips = (0 until array.length()).map { array.getJSONObject(it) }
      .filter { it.optString("uri").isNotBlank() }
      .sortedBy { it.optLong("timelineStartUs") }
    if (clips.isEmpty()) return null
    val trackTypes = if (audioOnly) {
      setOf(C.TRACK_TYPE_AUDIO)
    } else {
      setOf(C.TRACK_TYPE_AUDIO, C.TRACK_TYPE_VIDEO)
    }
    val builder = EditedMediaItemSequence.Builder(trackTypes)
    if (audioOnly) builder.experimentalSetForceAudioTrack(true)
    var cursor = 0L
    for (clip in clips) {
      val start = clip.optLong("timelineStartUs")
      if (start > cursor) {
        builder.addGap(start - cursor)
      }
      builder.addItem(buildItem(clip, request, audioOnly))
      cursor = start + clip.optLong("durationUs")
    }
    return builder.build()
  }

  private fun buildItem(clip: JSONObject, request: JSONObject, audioOnly: Boolean): EditedMediaItem {
    val media = MediaItem.Builder()
      .setUri(Uri.parse(clip.optString("uri")))
      .setClippingConfiguration(
        MediaItem.ClippingConfiguration.Builder()
          .setStartPositionUs(clip.optLong("inUs").coerceAtLeast(0))
          .setEndPositionUs(
            clip.optLong("outUs").takeIf { it > clip.optLong("inUs") }
              ?: (clip.optLong("inUs") + clip.optLong("durationUs").coerceAtLeast(33_333L))
          )
          .build()
      )
      .build()
    val videoEffects = if (audioOnly) emptyList() else DanteEffectChainFactory.exportVideoEffects(clip.optString("effectsJson", "{}"))
    val audioJson = JSONObject(clip.optString("audioJson", "{}"))
    val bands = audioJson.optJSONArray("eq")
    val bandsDb = FloatArray(5) { index ->
      bands?.optDouble(index, 0.0)?.toFloat() ?: 0f
    }
    val audioProcessors = DanteAudioProcessorFactory.exportChain(
      gainDb = audioJson.optDouble("gainDb", 0.0).toFloat(),
      volume = audioJson.optDouble("volume", clip.optDouble("volume", 1.0)).toFloat(),
      pan = audioJson.optDouble("pan", 0.0).toFloat(),
      mono = audioJson.optBoolean("mono", false),
      bandsDb = bandsDb,
      thresholdDb = audioJson.optDouble("thresholdDb", -18.0).toFloat(),
      ratio = audioJson.optDouble("ratio", 3.0).toFloat(),
      ceilingDb = audioJson.optDouble("ceilingDb", -1.0).toFloat(),
      gateDb = audioJson.optDouble("gateDb", -48.0).toFloat(),
      noiseReduction = audioJson.optDouble("noiseReduction", 0.0).toFloat(),
      fadeInUs = audioJson.optLong("fadeInUs"),
      fadeOutUs = audioJson.optLong("fadeOutUs"),
      durationUs = clip.optLong("durationUs"),
      speed = clip.optDouble("speed", 1.0).toFloat(),
      pitch = audioJson.optDouble("pitch", 0.0).toFloat()
    )
    val builder = EditedMediaItem.Builder(media)
      .setEffects(Effects(audioProcessors, videoEffects))
      .setRemoveAudio(clip.optBoolean("removeAudio", false))
      .setRemoveVideo(audioOnly)
      .setSpeed(SpeedParameters(speedProviderFor(clip), true))
    if (!audioOnly && clip.optString("kind") == "image") {
      builder.setDurationUs(clip.optLong("durationUs"))
      builder.setFrameRate(request.optInt("fps", 30))
      builder.setRemoveAudio(true)
    }
    return builder.build()
  }

  private fun overlayEffect(array: JSONArray?, canvasWidth: Int): OverlayEffect? {
    if (array == null || array.length() == 0) return null
    val overlays = mutableListOf<androidx.media3.effect.TextureOverlay>()
    for (index in 0 until array.length()) {
      val item = array.getJSONObject(index)
      item.put("canvasWidth", canvasWidth)
      val startUs = item.optLong("startUs")
      val endUs = item.optLong("endUs", Long.MAX_VALUE)
      if (item.optString("kind") == "sticker" || item.optString("stickerId").isNotBlank()) {
        overlays.add(StickerBitmapOverlay(item, startUs, endUs))
        continue
      }
      val text = item.optString("text")
      val color = parseColor(item.optString("color", "#FFFFFF"))
      val animationIn = item.optString("animationIn", "none")
      val fontFamily = item.optString("fontFamily")
      overlays.add(FontTextOverlay(appContext, item, startUs, endUs, text, color, animationIn, fontFamily))
    }
    return OverlayEffect(overlays)
  }

  private fun speedProviderFor(clip: JSONObject): SpeedProvider {
    val samples = clip.optJSONArray("speedSamples")
    if (samples != null && samples.length() >= 2) {
      return CurveSpeed(samples, clip.optDouble("speed", 1.0).toFloat())
    }
    return ConstantSpeed(clip.optDouble("speed", 1.0).toFloat())
  }

  private fun animatedText(text: String, animation: String, timeUs: Long, startUs: Long, endUs: Long): String {
    if (animation != "ketik" && animation != "typewriter") return text
    val duration = 400_000L
    val progress = ((timeUs - startUs).toFloat() / duration).coerceIn(0f, 1f)
    val count = (text.length * progress).toInt().coerceIn(0, text.length)
    return text.take(count)
  }

  private fun animatedAlpha(animation: String, timeUs: Long, startUs: Long, endUs: Long): Float {
    if (timeUs < startUs || timeUs > endUs) return 0f
    val duration = 400_000L
    val incoming = ((timeUs - startUs).toFloat() / duration).coerceIn(0f, 1f)
    val outgoing = ((endUs - timeUs).toFloat() / duration).coerceIn(0f, 1f)
    val fade = incoming * outgoing
    return when (animation) {
      "fade", "pudar-halus", "geser-naik", "slide-up", "zoom-masuk", "pantul", "pop", "gelombang" -> fade
      "kilau" -> (0.55f + 0.45f * kotlin.math.abs(kotlin.math.sin(incoming * Math.PI).toFloat())) * outgoing
      else -> if (timeUs < startUs || timeUs > endUs) 0f else 1f
    }
  }

  private fun estimateDurationUs(request: JSONObject): Long {
    var max = 1_000_000L
    fun scan(array: JSONArray?) {
      if (array == null) return
      for (index in 0 until array.length()) {
        val clip = array.getJSONObject(index)
        if (clip.has("clips")) {
          scan(clip.optJSONArray("clips"))
        } else {
          max = maxOf(max, clip.optLong("timelineStartUs") + clip.optLong("durationUs"))
        }
      }
    }
    scan(request.optJSONArray("videoClips"))
    scan(request.optJSONArray("audioClips"))
    scan(request.optJSONArray("videoTracks"))
    scan(request.optJSONArray("audioTracks"))
    return max
  }

  private fun parseColor(hex: String): Int {
    return try {
      Color.parseColor(hex)
    } catch (_: Exception) {
      Color.WHITE
    }
  }
}

private class ConstantSpeed(private val speed: Float) : SpeedProvider {
  override fun getSpeed(timeUs: Long): Float = speed.coerceIn(0.25f, 8f)
  override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
}

private class CurveSpeed(samples: JSONArray, fallback: Float) : SpeedProvider {
  private val times = LongArray(samples.length())
  private val speeds = FloatArray(samples.length())

  init {
    for (index in 0 until samples.length()) {
      val item = samples.getJSONObject(index)
      times[index] = item.optLong("sourceUs")
      speeds[index] = item.optDouble("speed", fallback.toDouble()).toFloat().coerceIn(0.25f, 4f)
    }
  }

  override fun getSpeed(timeUs: Long): Float {
    if (times.isEmpty()) return 1f
    if (timeUs <= times[0]) return speeds[0]
    for (index in 0 until times.size - 1) {
      if (timeUs >= times[index] && timeUs <= times[index + 1]) {
        val span = (times[index + 1] - times[index]).coerceAtLeast(1L).toFloat()
        val mix = (timeUs - times[index]).toFloat() / span
        return (speeds[index] + (speeds[index + 1] - speeds[index]) * mix).coerceIn(0.25f, 4f)
      }
    }
    return speeds.last()
  }

  override fun getNextSpeedChangeTimeUs(timeUs: Long): Long {
    for (time in times) {
      if (time > timeUs) return time
    }
    return C.TIME_UNSET
  }
}

private class FontTextOverlay(
  private val context: Context?,
  private val item: JSONObject,
  private val startUs: Long,
  private val endUs: Long,
  private val text: String,
  private val color: Int,
  private val animationIn: String,
  private val fontFamily: String
) : BitmapOverlay() {
  private val empty = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)

  override fun getBitmap(presentationTimeUs: Long): Bitmap {
    if (presentationTimeUs < startUs || presentationTimeUs > endUs) return empty
    val visible = animatedVisibleText(text, animationIn, presentationTimeUs, startUs, endUs)
    if (visible.isBlank()) return empty
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      this.color = color
      textSize = (item.optDouble("fontSize", 42.0) * item.optDouble("scale", 1.0) * (item.optDouble("canvasWidth", 1080.0) / 360.0)).toFloat()
      typeface = resolveTypeface(context, fontFamily)
      textAlign = Paint.Align.LEFT
    }
    val width = (paint.measureText(visible) + 24f).toInt().coerceAtLeast(8)
    val height = (paint.textSize + 28f).toInt().coerceAtLeast(8)
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    Canvas(bitmap).drawText(visible, 12f, paint.textSize + 8f, paint)
    return bitmap
  }

  override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
    val alpha = animatedVisibleAlpha(animationIn, presentationTimeUs, startUs, endUs)
    val position = overlayPosition(item, presentationTimeUs)
    return StaticOverlaySettings.Builder()
      .setBackgroundFrameAnchor(position.first * 2f - 1f, 1f - position.second * 2f)
      .setOverlayFrameAnchor(0f, 0f)
      .setAlphaScale(alpha)
      .build()
  }
}

private fun resolveTypeface(context: Context?, family: String): Typeface {
  val file = when (family) {
    "Montserrat" -> "fonts/Montserrat.ttf"
    "Poppins" -> "fonts/Poppins-Regular.ttf"
    "BebasNeue" -> "fonts/BebasNeue-Regular.ttf"
    "PlayfairDisplay" -> "fonts/PlayfairDisplay.ttf"
    "Oswald" -> "fonts/Oswald.ttf"
    "Inter" -> "fonts/Inter.ttf"
    "RobotoMono" -> "fonts/RobotoMono.ttf"
    "PlusJakartaSans" -> "fonts/PlusJakartaSans.ttf"
    "Bangers" -> "fonts/Bangers-Regular.ttf"
    "Pacifico" -> "fonts/Pacifico-Regular.ttf"
    else -> null
  }
  if (context != null && file != null) {
    return try {
      Typeface.createFromAsset(context.assets, file)
    } catch (_: Exception) {
      Typeface.SANS_SERIF
    }
  }
  return if (family == "serif") Typeface.SERIF else Typeface.SANS_SERIF
}

private fun animatedVisibleText(text: String, animation: String, timeUs: Long, startUs: Long, endUs: Long): String {
  if (animation != "ketik" && animation != "typewriter") return text
  val duration = 400_000L
  val progress = ((timeUs - startUs).toFloat() / duration).coerceIn(0f, 1f)
  val count = (text.length * progress).toInt().coerceIn(0, text.length)
  return text.take(count)
}

private fun animatedVisibleAlpha(animation: String, timeUs: Long, startUs: Long, endUs: Long): Float {
  if (timeUs < startUs || timeUs > endUs) return 0f
  val duration = 400_000L
  val incoming = ((timeUs - startUs).toFloat() / duration).coerceIn(0f, 1f)
  val outgoing = ((endUs - timeUs).toFloat() / duration).coerceIn(0f, 1f)
  val fade = incoming * outgoing
  return when (animation) {
    "fade", "pudar-halus", "geser-naik", "slide-up", "zoom-masuk", "pantul", "pop", "gelombang" -> fade
    "kilau" -> (0.55f + 0.45f * kotlin.math.abs(kotlin.math.sin(incoming * Math.PI).toFloat())) * outgoing
    else -> 1f
  }
}

private class StickerBitmapOverlay(
  private val item: JSONObject,
  private val startUs: Long,
  private val endUs: Long
) : BitmapOverlay() {
  private val empty = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
  private val drawn = drawSticker(item.optString("stickerId", "bintang"))

  override fun getBitmap(presentationTimeUs: Long): Bitmap {
    return try {
      if (presentationTimeUs < startUs || presentationTimeUs > endUs) empty else drawn
    } catch (error: Exception) {
      throw VideoFrameProcessingException(error)
    }
  }

  override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
    val visible = presentationTimeUs in startUs..endUs
    val scale = item.optDouble("scale", 1.0).toFloat().coerceIn(0.2f, 4f)
    val fadeUs = 280_000L
    val incoming = ((presentationTimeUs - startUs).toFloat() / fadeUs).coerceIn(0f, 1f)
    val outgoing = ((endUs - presentationTimeUs).toFloat() / fadeUs).coerceIn(0f, 1f)
    val position = overlayPosition(item, presentationTimeUs)
    return StaticOverlaySettings.Builder()
      .setBackgroundFrameAnchor(position.first * 2f - 1f, 1f - position.second * 2f)
      .setOverlayFrameAnchor(0f, 0f)
      .setScale(scale, scale)
      .setRotationDegrees(item.optDouble("rotation", 0.0).toFloat())
      .setAlphaScale(if (visible) incoming * outgoing else 0f)
      .build()
  }
}

private fun overlayPosition(item: JSONObject, presentationTimeUs: Long): Pair<Float, Float> {
  val fallbackX = item.optDouble("x", 0.5).toFloat()
  val fallbackY = item.optDouble("y", 0.5).toFloat()
  val keys = item.optJSONArray("keyframes") ?: return fallbackX to fallbackY
  if (keys.length() == 0) return fallbackX to fallbackY
  var previous = keys.getJSONObject(0)
  if (presentationTimeUs <= previous.optLong("timeUs")) {
    return previous.optDouble("x", fallbackX.toDouble()).toFloat() to previous.optDouble("y", fallbackY.toDouble()).toFloat()
  }
  for (index in 1 until keys.length()) {
    val next = keys.getJSONObject(index)
    if (presentationTimeUs <= next.optLong("timeUs")) {
      val span = (next.optLong("timeUs") - previous.optLong("timeUs")).coerceAtLeast(1L).toFloat()
      val mix = ((presentationTimeUs - previous.optLong("timeUs")).toFloat() / span).coerceIn(0f, 1f)
      val x = previous.optDouble("x").toFloat() + (next.optDouble("x").toFloat() - previous.optDouble("x").toFloat()) * mix
      val y = previous.optDouble("y").toFloat() + (next.optDouble("y").toFloat() - previous.optDouble("y").toFloat()) * mix
      return x to y
    }
    previous = next
  }
  return previous.optDouble("x", fallbackX.toDouble()).toFloat() to previous.optDouble("y", fallbackY.toDouble()).toFloat()
}

private fun drawSticker(id: String): Bitmap {
  val size = 256
  val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bitmap)
  val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  val accent = Color.parseColor("#7CDBD5")
  when (id) {
    "panah" -> {
      paint.color = accent
      canvas.drawRoundRect(RectF(24f, 108f, 160f, 148f), 8f, 8f, paint)
      val path = Path()
      path.moveTo(150f, 72f)
      path.lineTo(232f, 128f)
      path.lineTo(150f, 184f)
      path.close()
      canvas.drawPath(path, paint)
    }
    "lencana" -> {
      paint.color = Color.parseColor("#F4C27A")
      canvas.drawCircle(128f, 128f, 96f, paint)
      paint.color = Color.parseColor("#0B0D10")
      paint.textSize = 42f
      paint.textAlign = Paint.Align.CENTER
      canvas.drawText("BARU", 128f, 142f, paint)
    }
    "lower-third" -> {
      paint.color = Color.parseColor("#CC0B0D10")
      canvas.drawRect(16f, 168f, 240f, 232f, paint)
      paint.color = accent
      canvas.drawRect(16f, 168f, 28f, 232f, paint)
      paint.color = Color.WHITE
      paint.textSize = 28f
      canvas.drawText("NAMA", 44f, 210f, paint)
    }
    "bingkai-rec" -> {
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = 10f
      paint.color = Color.parseColor("#FF5A5A")
      canvas.drawRoundRect(RectF(18f, 18f, 238f, 238f), 16f, 16f, paint)
      paint.style = Paint.Style.FILL
      canvas.drawCircle(48f, 48f, 12f, paint)
      paint.textSize = 32f
      canvas.drawText("REC", 70f, 58f, paint)
    }
    "lingkaran" -> {
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = 12f
      paint.color = accent
      canvas.drawCircle(128f, 128f, 96f, paint)
    }
    "kotak" -> {
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = 12f
      paint.color = accent
      canvas.drawRoundRect(RectF(36f, 36f, 220f, 220f), 16f, 16f, paint)
    }
    "gelembung" -> {
      paint.color = accent
      canvas.drawRoundRect(RectF(28f, 48f, 228f, 176f), 28f, 28f, paint)
      val path = Path()
      path.moveTo(72f, 176f)
      path.lineTo(96f, 220f)
      path.lineTo(120f, 176f)
      path.close()
      canvas.drawPath(path, paint)
      paint.color = Color.parseColor("#0B0D10")
      paint.textSize = 28f
      canvas.drawText("Catatan", 56f, 124f, paint)
    }
    "kilau" -> {
      paint.color = Color.parseColor("#F4C27A")
      paint.textSize = 140f
      paint.textAlign = Paint.Align.CENTER
      canvas.drawText("✦", 128f, 176f, paint)
    }
    "subscribe", "follow", "like", "share" -> {
      paint.color = if (id == "subscribe") Color.parseColor("#FF3B30") else accent
      canvas.drawRoundRect(RectF(18f, 88f, 238f, 168f), 28f, 28f, paint)
      paint.color = Color.parseColor("#0B0D10")
      paint.textSize = 28f
      paint.textAlign = Paint.Align.CENTER
      canvas.drawText(id.uppercase(), 128f, 138f, paint)
    }
    "centang" -> {
      paint.color = accent
      paint.textSize = 140f
      paint.textAlign = Paint.Align.CENTER
      canvas.drawText("✓", 128f, 176f, paint)
    }
    "hati" -> {
      paint.color = Color.parseColor("#FF5A7A")
      paint.textSize = 140f
      paint.textAlign = Paint.Align.CENTER
      canvas.drawText("♥", 128f, 176f, paint)
    }
    "label-harga" -> {
      paint.color = Color.parseColor("#F4C27A")
      canvas.drawRoundRect(RectF(28f, 78f, 228f, 178f), 18f, 18f, paint)
      paint.color = Color.parseColor("#0B0D10")
      paint.textSize = 36f
      paint.textAlign = Paint.Align.CENTER
      canvas.drawText("Rp", 128f, 140f, paint)
    }
    else -> {
      paint.color = Color.parseColor("#F4C27A")
      paint.textSize = 92f
      paint.textAlign = Paint.Align.CENTER
      canvas.drawText(id.take(8).uppercase(), 128f, 156f, paint)
    }
  }
  return bitmap
}
