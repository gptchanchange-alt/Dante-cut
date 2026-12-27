package expo.modules.dantemediaengine

import android.content.Context
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.effect.AlphaScale
import androidx.media3.effect.Crop
import androidx.media3.effect.ScaleAndRotateTransformation
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import org.json.JSONObject
import kotlin.math.pow

class DantePreviewView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onPlaybackStatus by EventDispatcher()
  private val playerView = PlayerView(context).apply {
    useController = false
    setShutterBackgroundColor(Color.BLACK)
    setKeepContentOnPlayerReset(true)
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
  }
  private val handler = Handler(Looper.getMainLooper())
  private val processors = DantePreviewProcessors()
  private var player: ExoPlayer? = null
  private var sourceUri: String? = null
  private var pendingSeekUs: Long = 0
  private var paused: Boolean = true
  private var muted: Boolean = false
  private var playbackSpeed: Float = 1f
  private var pitchSemitones: Float = 0f
  private var volume: Float = 1f
  private var videoEffectsJson: String = "{}"
  private var audioJson: String = "{}"
  private var reverse: Boolean = false
  private var seekPosted = false
  private var firstFrameShown = false
  private val proxyBadge = TextView(context).apply {
    text = "PROXY"
    setTextColor(Color.WHITE)
    textSize = 10f
    setPadding(12, 4, 12, 4)
    setBackgroundColor(0x99000000.toInt())
    visibility = GONE
  }

  override val shouldUseAndroidLayout: Boolean = true

  private val progressTick = object : Runnable {
    override fun run() {
      emitStatus(didJustFinish = false, error = null)
      handler.postDelayed(this, 33)
    }
  }

  private val listener = object : Player.Listener {
    override fun onPlaybackStateChanged(playbackState: Int) {
      if (playbackState == Player.STATE_READY && paused && !firstFrameShown) {
        player?.seekTo(pendingSeekUs / 1000)
      }
      if (playbackState == Player.STATE_ENDED) {
        emitStatus(didJustFinish = true, error = null)
      } else {
        emitStatus(didJustFinish = false, error = null)
      }
    }

    override fun onRenderedFirstFrame() {
      firstFrameShown = true
      playerView.setShutterBackgroundColor(Color.TRANSPARENT)
    }

    override fun onPlayerError(error: PlaybackException) {
      emitStatus(didJustFinish = false, error = error.message ?: "Playback error")
    }
  }

  init {
    orientation = VERTICAL
    addView(playerView)
    addView(
      proxyBadge,
      FrameLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
        gravity = Gravity.TOP or Gravity.END
        topMargin = 12
        marginEnd = 12
      }
    )
    ensurePlayer()
  }

  fun setUsingProxy(value: Boolean) {
    proxyBadge.visibility = if (value) VISIBLE else GONE
  }

  fun setSourceUri(uri: String?) {
    if (uri == sourceUri) {
      return
    }
    sourceUri = uri
    val exoPlayer = ensurePlayer()
    if (uri.isNullOrBlank()) {
      exoPlayer.stop()
      exoPlayer.clearMediaItems()
      emitStatus(didJustFinish = false, error = null)
      return
    }
    firstFrameShown = false
    playerView.setShutterBackgroundColor(Color.BLACK)
    exoPlayer.setMediaItem(MediaItem.fromUri(Uri.parse(uri)))
    exoPlayer.prepare()
    exoPlayer.seekTo(pendingSeekUs / 1000)
    exoPlayer.playWhenReady = !paused && !reverse
    applyVideoEffects()
    applyAudio()
  }

  fun setPaused(value: Boolean) {
    paused = value
    player?.playWhenReady = !value && !reverse
    if (value || reverse) {
      handler.removeCallbacks(progressTick)
    } else {
      handler.removeCallbacks(progressTick)
      handler.post(progressTick)
    }
  }

  fun setReverse(value: Boolean) {
    reverse = value
    player?.playWhenReady = !paused && !reverse
    if (paused || reverse) {
      handler.removeCallbacks(progressTick)
    }
  }

  fun setSeekToUs(value: Long) {
    pendingSeekUs = value.coerceAtLeast(0)
    if (seekPosted) return
    seekPosted = true
    handler.post {
      seekPosted = false
      player?.seekTo(pendingSeekUs / 1000)
      emitStatus(didJustFinish = false, error = null)
    }
  }

  fun setMuted(value: Boolean) {
    muted = value
    applyAudio()
  }

  fun setPlaybackSpeed(value: Float) {
    playbackSpeed = value.coerceIn(0.25f, 8f)
    applyPlaybackParameters()
  }

  fun setPitch(value: Float) {
    pitchSemitones = value
    applyPlaybackParameters()
  }

  fun setVolume(value: Float) {
    volume = value.coerceIn(0f, 4f)
    applyAudio()
  }

  fun setVideoEffectsJson(value: String?) {
    videoEffectsJson = value ?: "{}"
    applyVideoEffects()
  }

  fun setAudioJson(value: String?) {
    audioJson = value ?: "{}"
    applyAudio()
  }

  fun releasePlayer() {
    handler.removeCallbacks(progressTick)
    playerView.player = null
    player?.removeListener(listener)
    player?.release()
    player = null
  }

  private fun ensurePlayer(): ExoPlayer {
    val existing = player
    if (existing != null) {
      return existing
    }
    val created = ExoPlayer.Builder(context, DanteRenderersFactory(context, processors)).build()
    created.addListener(listener)
    playerView.player = created
    player = created
    applyPlaybackParameters()
    applyAudio()
    applyVideoEffects()
    return created
  }

  private fun applyPlaybackParameters() {
    val pitch = 2.0.pow((pitchSemitones / 12f).toDouble()).toFloat()
    player?.playbackParameters = PlaybackParameters(playbackSpeed, pitch)
  }

  private fun applyAudio() {
    val json = JSONObject(audioJson.ifBlank { "{}" })
    val bands = json.optJSONArray("eq")
    val eq = FloatArray(5) { index -> bands?.optDouble(index, 0.0)?.toFloat() ?: 0f }
    processors.apply(
      gainDb = json.optDouble("gainDb", 0.0).toFloat(),
      volume = if (muted) 0f else volume * json.optDouble("volume", 1.0).toFloat(),
      panValue = json.optDouble("pan", 0.0).toFloat(),
      monoEnabled = json.optBoolean("mono", false),
      bandsDb = eq,
      thresholdDb = json.optDouble("thresholdDb", -18.0).toFloat(),
      ratio = json.optDouble("ratio", 3.0).toFloat(),
      ceilingDb = json.optDouble("ceilingDb", -1.0).toFloat(),
      gateDb = json.optDouble("gateDb", -48.0).toFloat(),
      noiseReduction = json.optDouble("noiseReduction", 0.0).toFloat(),
      fadeInUs = json.optLong("fadeInUs", 0L),
      fadeOutUs = json.optLong("fadeOutUs", 0L),
      durationUs = json.optLong("durationUs", 0L)
    )
    player?.volume = if (muted) 0f else 1f
  }

  private fun applyVideoEffects() {
    val json = JSONObject(videoEffectsJson.ifBlank { "{}" })
    val effects = mutableListOf<Effect>()
    val crop = json.optJSONObject("crop")
    if (crop != null) {
      val x = crop.optDouble("x", 0.0).toFloat()
      val y = crop.optDouble("y", 0.0).toFloat()
      val w = crop.optDouble("w", 1.0).toFloat().coerceIn(0.01f, 1f)
      val h = crop.optDouble("h", 1.0).toFloat().coerceIn(0.01f, 1f)
      val left = x * 2f - 1f
      val right = (x + w) * 2f - 1f
      val top = 1f - y * 2f
      val bottom = 1f - (y + h) * 2f
      if (x > 0f || y > 0f || w < 1f || h < 1f) {
        effects.add(Crop(left, right, bottom, top))
      }
    }
    val scaleX = json.optDouble("scaleX", 1.0).toFloat() * if (json.optBoolean("flipH")) -1f else 1f
    val scaleY = json.optDouble("scaleY", 1.0).toFloat() * if (json.optBoolean("flipV")) -1f else 1f
    val rotation = json.optDouble("rotation", 0.0).toFloat() + json.optDouble("fineAngle", 0.0).toFloat()
    if (scaleX != 1f || scaleY != 1f || rotation != 0f) {
      effects.add(
        ScaleAndRotateTransformation.Builder()
          .setScale(scaleX, scaleY)
          .setRotationDegrees(rotation)
          .build()
      )
    }
    val opacity = json.optDouble("opacity", 1.0).toFloat().coerceIn(0f, 1f)
    if (opacity < 0.999f) {
      effects.add(AlphaScale(opacity))
    }
    val chroma = json.optJSONObject("chroma")
    val mask = json.optJSONObject("mask")
    val chromaEnabled = chroma?.optBoolean("enabled", false) == true
    val maskKind = when (mask?.optString("kind", "none")) {
      "rectangle" -> 1
      "circle" -> 2
      "linear" -> 3
      "mirror" -> 4
      else -> 0
    }
    if (chromaEnabled || maskKind != 0) {
      val key = parseHex(chroma?.optString("color", "#00FF00") ?: "#00FF00")
      effects.add(
        ChromaMaskGlEffect(
          ChromaMaskParams(
            chromaEnabled = chromaEnabled,
            keyR = key[0],
            keyG = key[1],
            keyB = key[2],
            similarity = chroma?.optDouble("similarity", 0.4)?.toFloat() ?: 0.4f,
            smoothness = chroma?.optDouble("smoothness", 0.1)?.toFloat() ?: 0.1f,
            spill = chroma?.optDouble("spill", 0.1)?.toFloat() ?: 0.1f,
            maskKind = maskKind,
            maskX = mask?.optDouble("x", 0.1)?.toFloat() ?: 0.1f,
            maskY = mask?.optDouble("y", 0.1)?.toFloat() ?: 0.1f,
            maskW = mask?.optDouble("w", 0.8)?.toFloat() ?: 0.8f,
            maskH = mask?.optDouble("h", 0.8)?.toFloat() ?: 0.8f,
            feather = mask?.optDouble("feather", 0.0)?.toFloat() ?: 0f,
            invert = mask?.optBoolean("invert", false) == true,
            maskRotation = mask?.optDouble("rotation", 0.0)?.toFloat() ?: 0f
          )
        )
      )
    }
    effects.addAll(DanteEffectChainFactory.videoEffects(json))
    player?.setVideoEffects(effects)
  }

  private fun parseHex(hex: String): FloatArray {
    val normalized = hex.removePrefix("#")
    if (normalized.length < 6) {
      return floatArrayOf(0f, 1f, 0f)
    }
    return floatArrayOf(
      normalized.substring(0, 2).toInt(16) / 255f,
      normalized.substring(2, 4).toInt(16) / 255f,
      normalized.substring(4, 6).toInt(16) / 255f
    )
  }

  private fun emitStatus(didJustFinish: Boolean, error: String?) {
    val exoPlayer = player
    onPlaybackStatus(
      mapOf(
        "positionUs" to ((exoPlayer?.currentPosition ?: 0L) * 1000),
        "durationUs" to (((exoPlayer?.duration ?: 0L).coerceAtLeast(0L)) * 1000),
        "isPlaying" to (exoPlayer?.isPlaying ?: false),
        "didJustFinish" to didJustFinish,
        "error" to (error ?: "")
      )
    )
  }
}
