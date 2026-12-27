import { NativeModule, requireNativeModule } from 'expo';

import {
  AssetMetadata,
  AudioProcessorInfo,
  CacheStats,
  DevicePerformanceProfile,
  EncoderSupport,
  CodecCatalog,
  CodecLifecycle,
  DcpzPackResult,
  DcpzUnpackResult,
  EngineInfo,
  ColorMetadata,
  CubeLutParseResult,
  ExportCapabilities,
  ExportProgress,
  FrameExtractResult,
  FrameScopeResult,
  Media3Info,
  MediaProbe,
  PerformanceReport,
  ProxyResult,
  ReverseHookResult,
  RuntimeSnapshot,
  SafCapabilities,
  SafCreateResult,
  SafDocument,
  SafPickResult,
  StorageSnapshot,
  ThumbnailResult,
  VoiceOverResult,
  WaveformResult,
} from './DanteMediaEngine.types';

declare class DanteMediaEngineModule extends NativeModule {
  getEngineInfo(): EngineInfo;
  listCodecs(includeCodecDetails: boolean): CodecCatalog;
  probeCodecLifecycle(mimeType: string): CodecLifecycle;
  probeMediaAsync(uri: string): Promise<MediaProbe>;
  probeAssetAsync(uri: string): Promise<AssetMetadata>;
  extractThumbnailAsync(uri: string, cacheDir: string, timeUs: number): Promise<ThumbnailResult>;
  getStorageAccessCapabilities(): SafCapabilities;
  inspectSafUri(uri: string): SafDocument;
  readDocumentAsync(uri: string): Promise<string>;
  writeDocumentAsync(uri: string, contents: string): Promise<void>;
  pickDocumentsAsync(mimeType: string, allowMultiple: boolean): Promise<SafPickResult>;
  createDocumentAsync(fileName: string, mimeType: string, contents: string): Promise<SafCreateResult>;
  getRuntimeSnapshot(): RuntimeSnapshot;
  getMedia3Info(): Media3Info;
  extractWaveformAsync(uri: string, cachePath: string, buckets: number): Promise<WaveformResult>;
  hasRecordAudioPermission(): boolean;
  requestRecordAudioAsync(): Promise<unknown>;
  startVoiceOverAsync(outputPath: string): Promise<VoiceOverResult>;
  stopVoiceOverAsync(): Promise<VoiceOverResult>;
  extractFrameAsync(uri: string, outputPath: string, timeUs: number, format: string): Promise<FrameExtractResult>;
  generateProxyAsync(uri: string, outputPath: string, height: number): Promise<ProxyResult>;
  shouldAutoProxy(width: number, height: number, frameRate: number): boolean;
  getHdrToneMapConfig(): { preferred: string; fallback: string; preferredMode: number; fallbackMode: number };
  extractPcm16kAsync(uri: string): Promise<{ sampleRate: number; channels: number; sampleCount: number }>;
  detectSpeechSegmentsAsync(uri: string): Promise<string>;
  transcribeOfflineAsync(uri: string): Promise<string>;
  getOfflineAsrStatus(): string;
  importOfflineAsrModelAsync(path: string): Promise<string>;
  generateSubjectMaskAsync(uri: string, timeUs: number, outputPath: string): Promise<string>;
  generateSubjectMaskSequenceAsync(uri: string, outputDir: string, startUs: number, durationUs: number, fps: number): Promise<string>;
  trackObjectAsync(uri: string, startUs: number, durationUs: number, boxX: number, boxY: number, boxW: number, boxH: number): Promise<string>;
  prepareExportSegmentsAsync(requestJson: string): Promise<string>;
  recoverExportSegmentsAsync(requestJson: string): Promise<string | null>;
  readExportCheckpointAsync(outputPath: string): Promise<string | null>;
  copyBundledAssetAsync(folder: string, fileName: string): Promise<string>;
  enqueueReverseTranscodeAsync(uri: string, outputDir: string): Promise<ReverseHookResult>;
  copyDocumentAsync(uri: string, destPath: string): Promise<string>;
  getAudioProcessorInfo(): AudioProcessorInfo;
  sampleFrameScopesAsync(uri: string, timeUs: number, maxWidth: number): Promise<FrameScopeResult>;
  parseCubeLutAsync(path: string): Promise<CubeLutParseResult>;
  getColorMetadata(source: string, output: string, gamma: number): ColorMetadata;
  getExportEffectHooks(): string[];
  getExportCapabilities(): ExportCapabilities;
  getStorageSnapshot(path: string): StorageSnapshot;
  startExportAsync(requestJson: string): Promise<ExportProgress>;
  pollExportAsync(): Promise<ExportProgress>;
  cancelExportAsync(): Promise<ExportProgress>;
  packDcpzAsync(outputPath: string, filesJson: string, includeMedia: boolean): Promise<DcpzPackResult>;
  unpackDcpzAsync(archivePath: string, outputDir: string): Promise<DcpzUnpackResult>;
  copyFileToUriAsync(sourcePath: string, uri: string): Promise<string>;
  publishVideoToGalleryAsync(sourcePath: string, displayName: string): Promise<string>;
  createDocumentFromFileAsync(fileName: string, mimeType: string, sourcePath: string): Promise<SafCreateResult>;
  getPerformanceReport(): PerformanceReport;
  manageCachesAsync(directoriesJson: string, maxBytes: number): Promise<CacheStats>;
  persistCrashStateAsync(path: string, payload: string): Promise<void>;
  readCrashStateAsync(path: string): Promise<string | null>;
  startGifExportAsync(requestJson: string): Promise<ExportProgress>;
  estimateGifSizeAsync(requestJson: string): Promise<number>;
  getEncoderSupportAsync(mime: string, width: number, height: number, fps: number): Promise<EncoderSupport>;
  getDevicePerformanceProfile(): DevicePerformanceProfile;
  enqueueProxyAsync(assetUri: string, height: number): Promise<ProxyResult>;
  cancelProxyAsync(assetUri: string): Promise<void>;
  writeAtomicTextAsync(path: string, contents: string): Promise<void>;
  importCubeLutAsync(safUri: string): Promise<CubeLutParseResult>;
  publishGifToGalleryAsync(sourcePath: string, displayName: string): Promise<string>;
}

export default requireNativeModule<DanteMediaEngineModule>('DanteMediaEngine');
