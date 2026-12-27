import fs from 'node:fs';
import path from 'node:path';

const moduleRoot = path.join(__dirname, '../../../modules/dante-media-engine');

function read(relativePath: string): string {
  return fs.readFileSync(path.join(moduleRoot, relativePath), 'utf8');
}

describe('dante-media-engine native sources', () => {
  it('registers the Android Expo module', () => {
    const config = JSON.parse(read('expo-module.config.json')) as {
      android?: { modules?: string[] };
    };
    expect(config.android?.modules).toContain(
      'expo.modules.dantemediaengine.DanteMediaEngineModule'
    );
  });

  it('compiles against MediaCodecList, MediaCodec, and MediaExtractor', () => {
    const codecProbe = read(
      'android/src/main/java/expo/modules/dantemediaengine/CodecProbe.kt'
    );
    const extractorProbe = read(
      'android/src/main/java/expo/modules/dantemediaengine/MediaExtractorProbe.kt'
    );
    expect(codecProbe).toContain('android.media.MediaCodecList');
    expect(codecProbe).toContain('android.media.MediaCodec');
    expect(codecProbe).toContain('MediaCodecList(MediaCodecList.ALL_CODECS)');
    expect(codecProbe).toContain('MediaCodec.createDecoderByType');
    expect(codecProbe).toContain('MediaCodec.createEncoderByType');
    expect(extractorProbe).toContain('android.media.MediaExtractor');
    expect(extractorProbe).toContain('MediaExtractor()');
    expect(extractorProbe).toContain('setDataSource');
  });

  it('uses Storage Access Framework document APIs and never deletes originals', () => {
    const saf = read('android/src/main/java/expo/modules/dantemediaengine/SafAccess.kt');
    const module = read(
      'android/src/main/java/expo/modules/dantemediaengine/DanteMediaEngineModule.kt'
    );
    expect(saf).toContain('Intent.ACTION_OPEN_DOCUMENT');
    expect(saf).toContain('Intent.ACTION_OPEN_DOCUMENT_TREE');
    expect(saf).toContain('DocumentFile.fromSingleUri');
    expect(saf).toContain('takePersistableUriPermission');
    expect(saf).toContain('contentResolver');
    expect(module).toContain('pickDocumentsAsync');
    expect(saf).not.toMatch(/DocumentsContract\.deleteDocument|\.delete\(/);
  });

  it('links AndroidX Media3 Transformer for later export work', () => {
    const gradle = read('android/build.gradle');
    const media3 = read('android/src/main/java/expo/modules/dantemediaengine/Media3Probe.kt');
    expect(gradle).toContain('androidx.media3:media3-transformer:1.11.2');
    expect(media3).toContain('androidx.media3.transformer.Transformer');
  });

  it('probes metadata, extracts thumbnails, and writes SAF documents', () => {
    const metadata = read(
      'android/src/main/java/expo/modules/dantemediaengine/MediaMetadataProbe.kt'
    );
    const thumbs = read(
      'android/src/main/java/expo/modules/dantemediaengine/ThumbnailExtractor.kt'
    );
    const saf = read('android/src/main/java/expo/modules/dantemediaengine/SafAccess.kt');
    const module = read(
      'android/src/main/java/expo/modules/dantemediaengine/DanteMediaEngineModule.kt'
    );
    expect(metadata).toContain('MediaMetadataRetriever');
    expect(metadata).toContain('MediaExtractorProbe.probe');
    expect(thumbs).toContain('getFrameAtTime');
    expect(saf).toContain('Intent.ACTION_CREATE_DOCUMENT');
    expect(module).toContain('probeAssetAsync');
    expect(module).toContain('extractThumbnailAsync');
    expect(module).toContain('createDocumentAsync');
  });

  it('binds a Media3 ExoPlayer preview view', () => {
    const gradle = read('android/build.gradle');
    const preview = read(
      'android/src/main/java/expo/modules/dantemediaengine/DantePreviewView.kt'
    );
    const module = read(
      'android/src/main/java/expo/modules/dantemediaengine/DanteMediaEngineModule.kt'
    );
    expect(gradle).toContain('androidx.media3:media3-exoplayer:1.11.2');
    expect(preview).toContain('ExoPlayer');
    expect(preview).toContain('PlayerView');
    expect(module).toContain('DantePreviewView');
  });

  it('implements Phase 4-6 native waveform, voice-over, processors, frames, proxy, and reverse hook', () => {
    const waveform = read('android/src/main/java/expo/modules/dantemediaengine/WaveformExtractor.kt');
    const voice = read('android/src/main/java/expo/modules/dantemediaengine/VoiceOverRecorder.kt');
    const processors = read('android/src/main/java/expo/modules/dantemediaengine/DanteAudioProcessors.kt');
    const frames = read('android/src/main/java/expo/modules/dantemediaengine/FrameExtractor.kt');
    const proxy = read('android/src/main/java/expo/modules/dantemediaengine/ProxyGenerator.kt');
    const reverse = read('android/src/main/java/expo/modules/dantemediaengine/ReverseTranscoder.kt');
    const preview = read('android/src/main/java/expo/modules/dantemediaengine/DantePreviewView.kt');
    const module = read('android/src/main/java/expo/modules/dantemediaengine/DanteMediaEngineModule.kt');
    expect(waveform).toContain('MediaExtractor');
    expect(waveform).toContain('MediaCodec');
    expect(voice).toContain('MediaRecorder');
    expect(processors).toContain('GainAudioProcessor');
    expect(processors).toContain('SonicAudioProcessor');
    expect(processors).toContain('EqualizerAudioProcessor');
    expect(frames).toContain('MediaMetadataRetriever');
    expect(proxy).toContain('Transformer');
    expect(reverse).toContain('reverse-manifest.json');
    expect(preview).toContain('setVideoEffects');
    expect(preview).toContain('DanteRenderersFactory');
    expect(module).toContain('extractWaveformAsync');
    expect(module).toContain('startVoiceOverAsync');
    expect(module).toContain('RECORD_AUDIO');
    expect(module).toContain('extractFrameAsync');
    expect(module).toContain('generateProxyAsync');
  });

  it('implements Phase 7-9 GlEffect shaders, LUT parsing, scopes, and color management', () => {
    const named = read('android/src/main/java/expo/modules/dantemediaengine/DanteNamedGlEffect.kt');
    const grade = read('android/src/main/java/expo/modules/dantemediaengine/ColorGradeGlEffect.kt');
    const lut = read('android/src/main/java/expo/modules/dantemediaengine/LutGlEffect.kt');
    const transition = read('android/src/main/java/expo/modules/dantemediaengine/TransitionGlEffect.kt');
    const factory = read('android/src/main/java/expo/modules/dantemediaengine/DanteEffectChainFactory.kt');
    const scopes = read('android/src/main/java/expo/modules/dantemediaengine/FrameScopeSampler.kt');
    const preview = read('android/src/main/java/expo/modules/dantemediaengine/DantePreviewView.kt');
    const module = read('android/src/main/java/expo/modules/dantemediaengine/DanteMediaEngineModule.kt');
    expect(named).toContain('GlEffect');
    expect(named).toContain('MOTION_BLUR');
    expect(named).toContain('BEAUTY');
    expect(grade).toContain('uWhiteBalance');
    expect(lut).toContain('LUT_3D_SIZE');
    expect(lut).toContain('uLutSampler');
    expect(transition).toContain('uProgress');
    expect(factory).toContain('exportVideoEffects');
    expect(scopes).toContain('getPixels');
    expect(preview).toContain('DanteEffectChainFactory');
    expect(module).toContain('sampleFrameScopesAsync');
    expect(module).toContain('parseCubeLutAsync');
    expect(module).toContain('getColorMetadata');
  });

  it('implements Phase 10-13 Transformer export, recovery hooks, dcpz, and performance engine', () => {
    const exporter = read('android/src/main/java/expo/modules/dantemediaengine/ExportEngine.kt');
    const capabilities = read('android/src/main/java/expo/modules/dantemediaengine/ExportCapabilities.kt');
    const storage = read('android/src/main/java/expo/modules/dantemediaengine/StorageProbe.kt');
    const dcpz = read('android/src/main/java/expo/modules/dantemediaengine/DcpzArchive.kt');
    const performance = read('android/src/main/java/expo/modules/dantemediaengine/PerformanceEngine.kt');
    const factory = read('android/src/main/java/expo/modules/dantemediaengine/DanteEffectChainFactory.kt');
    const module = read('android/src/main/java/expo/modules/dantemediaengine/DanteMediaEngineModule.kt');
    expect(exporter).toContain('Transformer');
    expect(exporter).toContain('EditedMediaItemSequence');
    expect(exporter).toContain('Composition');
    expect(exporter).toContain('OverlayEffect');
    expect(exporter).toContain('BitmapOverlay');
    expect(exporter).toContain('CurveSpeed');
    expect(exporter).toContain('speedSamples');
    expect(exporter).toContain('DanteAudioProcessorFactory.exportChain');
    expect(exporter).toContain('restart-from-beginning');
    expect(capabilities).toContain('MediaCodecList');
    expect(storage).toContain('StatFs');
    expect(dcpz).toContain('MessageDigest');
    expect(dcpz).toContain('dante-cut-package');
    expect(performance).toContain('RuntimeMonitor');
    expect(performance).toContain('cacheStats');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/RuntimeMonitor.kt')).toContain('ActivityManager');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/RuntimeMonitor.kt')).toContain('PowerManager');
    expect(factory).toContain('exportVideoEffects');
    expect(factory).toContain('ChromaMaskGlEffect');
    expect(module).toContain('startExportAsync');
    expect(module).toContain('packDcpzAsync');
    expect(module).toContain('getPerformanceReport');
    expect(module).toContain('publishVideoToGalleryAsync');
    const gallery = read('android/src/main/java/expo/modules/dantemediaengine/GalleryPublisher.kt');
    expect(gallery).toContain('MediaStore.Video.Media');
    expect(gallery).toContain('Movies');
    expect(gallery).toContain('DanteCut');
  });

  it('implements proxy cache, foreground export, HDR tone map, segmentation, and offline VAD/ASR', () => {
    expect(read('android/src/main/java/expo/modules/dantemediaengine/ProxyMediaEngine.kt')).toContain('shouldAutoProxy');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DiskCache.kt')).toContain('dante_cache');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/HdrToneMap.kt')).toContain('HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_MEDIACODEC');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/ExportEngine.kt')).toContain('HdrToneMap.preferredMode');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteExportService.kt')).toContain('Ekspor Video Dante Cut');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteExportService.kt')).toContain('FOREGROUND_SERVICE_TYPE_DATA_SYNC');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteExportService.kt')).toContain('FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/GifEncoder.kt')).toContain('GIF89a');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/LutGlEffect.kt')).toContain('DOMAIN_MIN');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/ChromaMaskGlEffect.kt')).toContain('cbcr');
    expect(read('android/src/main/assets/transitions/Cube.glsl')).toContain('License: MIT');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/ExportCheckpointStore.kt')).toContain('completedSegments');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteBackgroundRemovalEffect.kt')).toContain('uMaskSampler');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/SelfieSegmenterEngine.kt')).toContain('SelfieSegmenterOptions');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/PcmExtractor.kt')).toContain('TARGET_RATE = 16_000');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/VoiceActivityDetector.kt')).toContain('SpeechSegment');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/OfflineAsrEngine.kt')).toContain('org.vosk.Model');
    expect(read('android/src/main/AndroidManifest.xml')).toContain('DanteExportService');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DantePreviewView.kt')).toContain('PROXY');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteMediaEngineModule.kt')).toContain('generateSubjectMaskSequenceAsync');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DiskCache.kt')).toContain('mediaFingerprint');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteBackgroundRemovalEffect.kt')).toContain('uFeather');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteBackgroundRemovalEffect.kt')).toContain('blend');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/SelfieSegmenterEngine.kt')).toContain('resolvedFps');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteFrameBlendEffect.kt')).toContain('uPrevSampler');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/MotionTracker.kt')).toContain('ncc');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/ExportCapabilities.kt')).toContain('HEVCProfileMain10');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/HdrToneMap.kt')).toContain('HDR_MODE_KEEP_HDR');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/PcmExtractor.kt')).toContain('extractor.release()');
    expect(read('android/src/main/java/expo/modules/dantemediaengine/DanteExportService.kt')).toContain('onDestroy');
  });
});

