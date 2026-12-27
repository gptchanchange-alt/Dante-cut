package expo.modules.dantemediaengine

import android.Manifest
import android.app.Activity
import android.media.MediaCodec
import android.media.MediaExtractor
import android.os.Build
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DanteMediaEngineModule : Module() {
  private var pendingPickPromise: Promise? = null
  private var pendingCreatePromise: Promise? = null
  private var pendingCreateContents: String? = null
  private var pendingCreateFilePath: String? = null

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("DanteMediaEngine")

    Function("getEngineInfo") {
      EngineInfoRecord(
        engineName = "dante-media-engine",
        engineVersion = "0.7.0",
        androidSdkInt = Build.VERSION.SDK_INT,
        androidRelease = Build.VERSION.RELEASE ?: "",
        manufacturer = Build.MANUFACTURER ?: "",
        model = Build.MODEL ?: "",
        supportedAbis = Build.SUPPORTED_ABIS.toList(),
        mediaCodecAvailable = MediaCodec::class.java.name.isNotBlank(),
        mediaExtractorAvailable = MediaExtractor::class.java.name.isNotBlank(),
        storageAccessFrameworkAvailable = true
      )
    }

    Function("listCodecs") { includeCodecDetails: Boolean ->
      CodecProbe.catalog(includeCodecDetails)
    }

    Function("probeCodecLifecycle") { mimeType: String ->
      CodecProbe.probeLifecycle(mimeType)
    }

    AsyncFunction("probeMediaAsync") { uri: String ->
      MediaExtractorProbe.probe(context, uri)
    }

    AsyncFunction("probeAssetAsync") { uri: String ->
      MediaMetadataProbe.probe(context, uri)
    }

    AsyncFunction("extractThumbnailAsync") { uri: String, cacheDir: String, timeUs: Double ->
      ThumbnailExtractor.extract(context, uri, cacheDir, timeUs.toLong())
    }

    Function("getStorageAccessCapabilities") {
      SafAccess.capabilities(context)
    }

    Function("inspectSafUri") { uri: String ->
      SafAccess.inspect(context, uri)
    }

    AsyncFunction("readDocumentAsync") { uri: String ->
      SafAccess.readText(context, uri)
    }

    AsyncFunction("writeDocumentAsync") { uri: String, contents: String ->
      SafAccess.writeText(context, uri, contents)
    }

    AsyncFunction("pickDocumentsAsync") { mimeType: String, allowMultiple: Boolean, promise: Promise ->
      if (pendingPickPromise != null || pendingCreatePromise != null) {
        promise.reject("E_PICKER_BUSY", "A Storage Access Framework picker is already open.", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "Cannot open the document picker without a foreground activity.", null)
        return@AsyncFunction
      }
      pendingPickPromise = promise
      try {
        activity.startActivityForResult(
          SafAccess.createOpenDocumentIntent(mimeType, allowMultiple),
          SafAccess.OPEN_DOCUMENT_REQUEST_CODE
        )
      } catch (error: Exception) {
        pendingPickPromise = null
        promise.reject("E_PICKER_LAUNCH", error.message, error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("createDocumentAsync") { fileName: String, mimeType: String, contents: String, promise: Promise ->
      if (pendingPickPromise != null || pendingCreatePromise != null) {
        promise.reject("E_PICKER_BUSY", "A Storage Access Framework picker is already open.", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "Cannot create a document without a foreground activity.", null)
        return@AsyncFunction
      }
      pendingCreatePromise = promise
      pendingCreateContents = contents
      pendingCreateFilePath = null
      try {
        activity.startActivityForResult(
          SafAccess.createCreateDocumentIntent(fileName, mimeType),
          SafAccess.CREATE_DOCUMENT_REQUEST_CODE
        )
      } catch (error: Exception) {
        pendingCreatePromise = null
        pendingCreateContents = null
        promise.reject("E_CREATE_LAUNCH", error.message, error)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("createDocumentFromFileAsync") { fileName: String, mimeType: String, sourcePath: String, promise: Promise ->
      if (pendingPickPromise != null || pendingCreatePromise != null) {
        promise.reject("E_PICKER_BUSY", "A Storage Access Framework picker is already open.", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "Cannot create a document without a foreground activity.", null)
        return@AsyncFunction
      }
      pendingCreatePromise = promise
      pendingCreateContents = null
      pendingCreateFilePath = sourcePath
      try {
        activity.startActivityForResult(
          SafAccess.createCreateDocumentIntent(fileName, mimeType),
          SafAccess.CREATE_DOCUMENT_REQUEST_CODE
        )
      } catch (error: Exception) {
        pendingCreatePromise = null
        pendingCreateFilePath = null
        promise.reject("E_CREATE_LAUNCH", error.message, error)
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, payload ->
      when (payload.requestCode) {
        SafAccess.OPEN_DOCUMENT_REQUEST_CODE -> handleOpenDocument(payload.resultCode, payload.data)
        SafAccess.CREATE_DOCUMENT_REQUEST_CODE -> handleCreateDocument(payload.resultCode, payload.data)
      }
    }

    Function("getRuntimeSnapshot") {
      RuntimeMonitor.snapshot(context)
    }

    Function("getMedia3Info") {
      Media3Probe.info()
    }

    AsyncFunction("extractWaveformAsync") { uri: String, cachePath: String, buckets: Int ->
      WaveformExtractor.extract(context, uri, cachePath, if (buckets > 0) buckets else 240)
    }

    Function("hasRecordAudioPermission") {
      appContext.permissions?.hasGrantedPermissions(Manifest.permission.RECORD_AUDIO) == true
    }

    AsyncFunction("requestRecordAudioAsync") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(
        appContext.permissions,
        promise,
        Manifest.permission.RECORD_AUDIO
      )
    }

    AsyncFunction("startVoiceOverAsync") { outputPath: String ->
      if (appContext.permissions?.hasGrantedPermissions(Manifest.permission.RECORD_AUDIO) != true) {
        throw IllegalStateException("RECORD_AUDIO permission is required before voice-over recording.")
      }
      VoiceOverRecorder.start(context, outputPath)
    }

    AsyncFunction("stopVoiceOverAsync") {
      VoiceOverRecorder.stop()
    }

    AsyncFunction("extractFrameAsync") { uri: String, outputPath: String, timeUs: Double, format: String ->
      FrameExtractor.extractFrame(context, uri, outputPath, timeUs.toLong(), format)
    }

    AsyncFunction("generateProxyAsync") { uri: String, outputPath: String, height: Int ->
      ProxyMediaEngine.generate(context, uri, outputPath, if (height > 0) height else 540)
    }

    Function("shouldAutoProxy") { width: Int, height: Int, frameRate: Double ->
      ProxyMediaEngine.shouldAutoProxy(width, height, frameRate)
    }

    Function("getHdrToneMapConfig") {
      mapOf(
        "preferred" to HdrToneMap.MEDIACODEC,
        "fallback" to HdrToneMap.OPENGL,
        "preferredMode" to HdrToneMap.preferredMode(),
        "fallbackMode" to HdrToneMap.fallbackMode()
      )
    }

    AsyncFunction("extractPcm16kAsync") { uri: String ->
      val pcm = PcmExtractor.extractMono16k(context, uri)
      mapOf("sampleRate" to pcm.sampleRate, "channels" to pcm.channels, "sampleCount" to pcm.samples.size)
    }

    AsyncFunction("detectSpeechSegmentsAsync") { uri: String ->
      OfflineAsrEngine.vadOnly(context, uri).toString()
    }

    AsyncFunction("transcribeOfflineAsync") { uri: String ->
      OfflineAsrEngine.transcribe(context, uri).toString()
    }

    Function("getOfflineAsrStatus") {
      OfflineAsrEngine.status(context).toString()
    }

    AsyncFunction("importOfflineAsrModelAsync") { path: String ->
      OfflineAsrEngine.importModel(context, path).toString()
    }

    AsyncFunction("generateSubjectMaskAsync") { uri: String, timeUs: Double, outputPath: String ->
      SelfieSegmenterEngine.generateMask(context, uri, timeUs.toLong(), DiskCache.nativePath(outputPath))
    }

    AsyncFunction("generateSubjectMaskSequenceAsync") { uri: String, outputDir: String, startUs: Double, durationUs: Double, fps: Int ->
      SelfieSegmenterEngine.generateSequence(
        context,
        uri,
        DiskCache.nativePath(outputDir),
        startUs.toLong(),
        durationUs.toLong(),
        if (fps > 0) fps else 15
      )
    }

    AsyncFunction("trackObjectAsync") { uri: String, startUs: Double, durationUs: Double, boxX: Double, boxY: Double, boxW: Double, boxH: Double ->
      MotionTracker.track(
        context,
        uri,
        startUs.toLong(),
        durationUs.toLong(),
        boxX,
        boxY,
        boxW,
        boxH
      )
    }

    AsyncFunction("prepareExportSegmentsAsync") { requestJson: String ->
      SegmentExportEngine.prepareSegments(context, requestJson).toString()
    }

    AsyncFunction("recoverExportSegmentsAsync") { requestJson: String ->
      try {
        SegmentExportEngine.prepareSegments(context, requestJson)
      } catch (_: Exception) {
      }
      SegmentExportEngine.concatIfComplete(context, requestJson)
    }

    AsyncFunction("readExportCheckpointAsync") { outputPath: String ->
      ExportCheckpointStore.load(outputPath)?.toString()
    }

    AsyncFunction("copyBundledAssetAsync") { folder: String, fileName: String ->
      val output = java.io.File(DiskCache.root(context), "$folder/$fileName")
      output.parentFile?.mkdirs()
      context.assets.open("$folder/$fileName").use { input ->
        output.outputStream().use { stream -> input.copyTo(stream) }
      }
      output.absolutePath
    }

    AsyncFunction("enqueueReverseTranscodeAsync") { uri: String, outputDir: String ->
      ReverseTranscoder.enqueue(context, uri, outputDir)
    }

    AsyncFunction("copyDocumentAsync") { uri: String, destPath: String ->
      SafAccess.copyToFile(context, uri, destPath)
    }

    AsyncFunction("sampleFrameScopesAsync") { uri: String, timeUs: Double, maxWidth: Int ->
      FrameScopeSampler.sample(context, uri, timeUs.toLong(), if (maxWidth > 0) maxWidth else 96)
    }

    AsyncFunction("parseCubeLutAsync") { path: String ->
      val lut = CubeLutParser.parseFile(path)
      CubeLutRecord(
        title = lut.title,
        size = lut.size,
        sampleCount = lut.size * lut.size * lut.size,
        valid = true
      )
    }

    Function("getColorMetadata") { source: String, output: String, gamma: Double ->
      ColorManagement.metadata(source, output, gamma.toFloat())
    }

    Function("getExportCapabilities") {
      ExportCapabilities.probe()
    }

    Function("getStorageSnapshot") { path: String ->
      StorageProbe.snapshot(path)
    }

    AsyncFunction("startExportAsync") { requestJson: String ->
      DanteExportService.start(context, requestJson)
    }

    AsyncFunction("startGifExportAsync") { requestJson: String ->
      val path = GifExportEngine.export(context, requestJson)
      ExportEngine.markCompleted(path)
      ExportEngine.poll()
    }

    AsyncFunction("estimateGifSizeAsync") { requestJson: String ->
      GifExportEngine.estimate(context, requestJson)
    }

    AsyncFunction("getEncoderSupportAsync") { mime: String, width: Int, height: Int, fps: Int ->
      mapOf(
        "mime" to mime,
        "width" to width,
        "height" to height,
        "fps" to fps,
        "supported" to DevicePerformanceProfile.encoderSupports(mime, width, height, fps.toDouble())
      )
    }

    Function("getDevicePerformanceProfile") {
      DevicePerformanceProfile.probe(context)
    }

    AsyncFunction("enqueueProxyAsync") { assetUri: String, height: Int ->
      ProxyMediaEngine.generate(context, assetUri, "", if (height > 0) height else 540)
    }

    AsyncFunction("cancelProxyAsync") { _: String ->
      Unit
    }

    AsyncFunction("writeAtomicTextAsync") { path: String, contents: String ->
      AtomicFileWriter.write(path, contents)
    }

    AsyncFunction("importCubeLutAsync") { path: String ->
      val lut = CubeLutParser.parseFile(path)
      CubeLutRecord(
        title = lut.title,
        size = lut.size,
        sampleCount = if (lut.kind == "1d") lut.size else lut.size * lut.size * lut.size,
        valid = true
      )
    }

    AsyncFunction("publishGifToGalleryAsync") { sourcePath: String, displayName: String ->
      GalleryPublisher.publishGif(context, sourcePath, displayName)
    }

    AsyncFunction("pollExportAsync") {
      ExportEngine.poll()
    }

    AsyncFunction("cancelExportAsync") {
      DanteExportService.cancel(context)
    }

    AsyncFunction("packDcpzAsync") { outputPath: String, filesJson: String, includeMedia: Boolean ->
      DcpzArchive.pack(outputPath, filesJson, includeMedia)
    }

    AsyncFunction("unpackDcpzAsync") { archivePath: String, outputDir: String ->
      DcpzArchive.unpack(archivePath, outputDir)
    }

    AsyncFunction("copyFileToUriAsync") { sourcePath: String, uri: String ->
      SafAccess.copyFileToUri(context, sourcePath, uri)
    }

    AsyncFunction("publishVideoToGalleryAsync") { sourcePath: String, displayName: String ->
      GalleryPublisher.publishMp4(context, sourcePath, displayName)
    }

    Function("getPerformanceReport") {
      PerformanceEngine.report(context)
    }

    AsyncFunction("manageCachesAsync") { directoriesJson: String, maxBytes: Double ->
      val array = org.json.JSONArray(directoriesJson)
      val directories = (0 until array.length()).map { array.getString(it) }
      PerformanceEngine.cacheStats(directories, maxBytes.toLong())
    }

    AsyncFunction("persistCrashStateAsync") { path: String, payload: String ->
      PerformanceEngine.persistCrashState(path, payload)
    }

    AsyncFunction("readCrashStateAsync") { path: String ->
      PerformanceEngine.readCrashState(path)
    }

    Function("getExportEffectHooks") {
      listOf(
        "DanteEffectChainFactory",
        "DanteNamedGlEffect",
        "ColorGradeGlEffect",
        "LutGlEffect",
        "TransitionGlEffect",
        "ChromaMaskGlEffect",
        "DanteBackgroundRemovalEffect",
        "DanteFrameBlendEffect",
        "MotionTracker",
        "ProxyMediaEngine",
        "DanteExportService",
        "BlendGlEffect",
        "GifEncoder",
        "GlTransitionCatalog",
        "DevicePerformanceProfile"
      )
    }

    Function("getAudioProcessorInfo") {
      val chain = DanteAudioProcessorFactory.exportChain(
        gainDb = 0f,
        volume = 1f,
        pan = 0f,
        mono = false,
        bandsDb = floatArrayOf(0f, 0f, 0f, 0f, 0f),
        thresholdDb = -18f,
        ratio = 3f,
        ceilingDb = -1f,
        gateDb = -48f,
        fadeInUs = 0L,
        fadeOutUs = 0L,
        durationUs = 0L,
        speed = 1f,
        pitch = 0f
      )
      AudioProcessorInfoRecord(
        processors = chain.map { it.javaClass.simpleName },
        sonicLinked = chain.any { it.javaClass.simpleName.contains("Sonic") }
      )
    }

    View(DantePreviewView::class) {
      Name("DantePreviewView")
      Events("onPlaybackStatus")
      Prop("sourceUri") { view: DantePreviewView, uri: String? ->
        view.setSourceUri(uri)
      }
      Prop("usingProxy") { view: DantePreviewView, usingProxy: Boolean ->
        view.setUsingProxy(usingProxy)
      }
      Prop("paused") { view: DantePreviewView, paused: Boolean ->
        view.setPaused(paused)
      }
      Prop("seekToUs") { view: DantePreviewView, seekToUs: Double ->
        view.setSeekToUs(seekToUs.toLong())
      }
      Prop("muted") { view: DantePreviewView, muted: Boolean ->
        view.setMuted(muted)
      }
      Prop("playbackSpeed") { view: DantePreviewView, playbackSpeed: Double ->
        view.setPlaybackSpeed(playbackSpeed.toFloat())
      }
      Prop("pitch") { view: DantePreviewView, pitch: Double ->
        view.setPitch(pitch.toFloat())
      }
      Prop("volume") { view: DantePreviewView, volume: Double ->
        view.setVolume(volume.toFloat())
      }
      Prop("videoEffectsJson") { view: DantePreviewView, videoEffectsJson: String? ->
        view.setVideoEffectsJson(videoEffectsJson)
      }
      Prop("audioJson") { view: DantePreviewView, audioJson: String? ->
        view.setAudioJson(audioJson)
      }
      Prop("reverse") { view: DantePreviewView, reverse: Boolean ->
        view.setReverse(reverse)
      }
      OnViewDestroys { view: DantePreviewView ->
        view.releasePlayer()
      }
    }
  }

  private fun handleOpenDocument(resultCode: Int, data: android.content.Intent?) {
    val promise = pendingPickPromise ?: return
    pendingPickPromise = null

    if (resultCode != Activity.RESULT_OK) {
      promise.resolve(SafPickResultRecord(cancelled = true, documents = emptyList()))
      return
    }

    val documents = SafAccess.collectUris(data).map { uri ->
      SafAccess.takePersistableReadPermission(context, uri)
      SafAccess.inspect(context, uri.toString())
    }
    promise.resolve(SafPickResultRecord(cancelled = false, documents = documents))
  }

  private fun handleCreateDocument(resultCode: Int, data: android.content.Intent?) {
    val promise = pendingCreatePromise ?: return
    val contents = pendingCreateContents
    val sourcePath = pendingCreateFilePath
    pendingCreatePromise = null
    pendingCreateContents = null
    pendingCreateFilePath = null

    if (resultCode != Activity.RESULT_OK) {
      promise.resolve(SafCreateResultRecord(cancelled = true, uri = null))
      return
    }

    val uri = data?.data
    if (uri == null || (contents == null && sourcePath == null)) {
      promise.reject("E_CREATE_URI", "The document picker did not return a writable URI.", null)
      return
    }

    try {
      if (sourcePath != null) {
        SafAccess.copyFileToUri(context, sourcePath, uri.toString())
      } else {
        SafAccess.writeText(context, uri.toString(), contents!!)
      }
      promise.resolve(SafCreateResultRecord(cancelled = false, uri = uri.toString()))
    } catch (error: Exception) {
      promise.reject("E_CREATE_WRITE", error.message, error)
    }
  }
}
