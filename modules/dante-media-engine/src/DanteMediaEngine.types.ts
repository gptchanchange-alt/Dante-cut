export type EngineInfo = {
  engineName: string;
  engineVersion: string;
  androidSdkInt: number;
  androidRelease: string;
  manufacturer: string;
  model: string;
  supportedAbis: string[];
  mediaCodecAvailable: boolean;
  mediaExtractorAvailable: boolean;
  storageAccessFrameworkAvailable: boolean;
};

export type CodecInfo = {
  name: string;
  canonicalName: string;
  isEncoder: boolean;
  supportedTypes: string[];
  isHardwareAccelerated: boolean | null;
  isSoftwareOnly: boolean | null;
  isVendor: boolean | null;
};

export type CodecCatalog = {
  codecCount: number;
  decoderCount: number;
  encoderCount: number;
  videoDecoderMimes: string[];
  videoEncoderMimes: string[];
  audioDecoderMimes: string[];
  audioEncoderMimes: string[];
  codecs: CodecInfo[];
};

export type CodecLifecycle = {
  mimeType: string;
  decoderCreated: boolean;
  decoderName: string | null;
  decoderError: string | null;
  encoderCreated: boolean;
  encoderName: string | null;
  encoderError: string | null;
};

export type MediaTrack = {
  index: number;
  mimeType: string | null;
  language: string | null;
  durationUs: number | null;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  rotationDegrees: number | null;
  channelCount: number | null;
  sampleRate: number | null;
  bitrate: number | null;
};

export type MediaProbe = {
  uri: string;
  trackCount: number;
  tracks: MediaTrack[];
};

export type SafCapabilities = {
  openDocumentAction: string;
  openDocumentTreeAction: string;
  persistableReadPermission: boolean;
  documentUiResolvable: boolean;
  persistedUriPermissionCount: number;
};

export type SafDocument = {
  uri: string;
  displayName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  canRead: boolean;
  exists: boolean;
  persistedReadPermission: boolean;
};

export type SafPickResult = {
  cancelled: boolean;
  documents: SafDocument[];
};

export type RuntimeSnapshot = {
  availMemBytes: number;
  totalMemBytes: number;
  lowMemory: boolean;
  thresholdBytes: number;
  runtimeMaxMemoryBytes: number;
  runtimeTotalMemoryBytes: number;
  runtimeFreeMemoryBytes: number;
  thermalStatus: number | null;
  thermalStatusLabel: string | null;
};

export type Media3Info = {
  transformerClass: string;
  effectClass: string;
  commonClass: string;
  linked: boolean;
};

export type AssetMetadata = {
  uri: string;
  displayName: string | null;
  mimeType: string | null;
  kind: 'video' | 'audio' | 'image' | 'font' | 'lut';
  durationUs: number | null;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  codec: string | null;
  audioChannels: number | null;
  sampleRate: number | null;
  fileSize: number | null;
  rotationDegrees: number | null;
  exists: boolean;
  persistedReadPermission: boolean;
};

export type ThumbnailResult = {
  uri: string;
  thumbnailPath: string;
  cached: boolean;
  width: number;
  height: number;
};

export type SafCreateResult = {
  cancelled: boolean;
  uri: string | null;
};

export type PlaybackStatusEvent = {
  positionUs: number;
  durationUs: number;
  isPlaying: boolean;
  didJustFinish: boolean;
  error: string;
};

export type WaveformResult = {
  uri: string;
  cachePath: string;
  peakCount: number;
  peaks: number[];
  sampleCount: number;
  cached: boolean;
};

export type VoiceOverResult = {
  recording: boolean;
  outputPath: string | null;
  durationHintMs: number;
};

export type FrameExtractResult = {
  uri: string;
  outputPath: string;
  timeUs: number;
  width: number;
  height: number;
  format: string;
};

export type ProxyResult = {
  uri: string;
  proxyPath: string;
  height: number;
  completed: boolean;
};

export type ReverseHookResult = {
  uri: string;
  manifestPath: string;
  frameCount: number;
  pipeline: string;
};

export type AudioProcessorInfo = {
  processors: string[];
  sonicLinked: boolean;
};

export type FrameScopeResult = {
  uri: string;
  timeUs: number;
  width: number;
  height: number;
  pixels: number[];
};

export type CubeLutParseResult = {
  title: string;
  size: number;
  sampleCount: number;
  valid: boolean;
};

export type ColorMetadata = {
  sourceProfile: string;
  workingSpace: string;
  outputProfile: string;
  gamma: number;
  colorRange: string;
  hdrEnabled: boolean;
  hdrValidated: boolean;
};

export type ExportCapabilities = {
  h264: boolean;
  h265: boolean;
  aac: boolean;
  mov: boolean;
  movReason: string;
  maxWidth: number;
  maxHeight: number;
  frameRates: number[];
  resolutions: string[];
  hardwareEncode: boolean;
  cpuFallback: boolean;
  hdr10Hevc: boolean;
  hdr10Hardware: boolean;
};

export type StorageSnapshot = {
  path: string;
  availableBytes: number;
  totalBytes: number;
};

export type ExportProgress = {
  status: string;
  progress: number;
  outputPath: string | null;
  error: string | null;
  restartPolicy: string;
};

export type DcpzPackResult = {
  path: string;
  fileCount: number;
  bytes: number;
};

export type DcpzUnpackResult = {
  outputDir: string;
  fileCount: number;
  projectPath: string;
  projectJson: string;
  valid: boolean;
};

export type PerformanceReport = {
  previewHeight: number;
  lowMemory: boolean;
  thermalStatus: number | null;
  thermalStatusLabel: string | null;
  hardwareCodecs: number;
  softwareCodecs: number;
  cpuFallback: boolean;
};

export type DevicePerformanceProfile = {
  maxDecoderInstances: number;
  maxConcurrentVideoLayers: number;
  maxWidth: number;
  maxHeight: number;
  memoryClassMb: number;
  glesVersion: number;
};

export type EncoderSupport = {
  mime: string;
  width: number;
  height: number;
  fps: number;
  supported: boolean;
};

export type CacheStats = {
  fileCount: number;
  totalBytes: number;
  evictedFiles: number;
  evictedBytes: number;
  maxBytes: number;
};
