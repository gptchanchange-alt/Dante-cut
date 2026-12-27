export type DeviceExportCapabilities = {
  h264: boolean;
  h265: boolean;
  aac: boolean;
  mov: boolean;
  maxWidth: number;
  maxHeight: number;
  frameRates: number[];
  hardwareEncode: boolean;
  cpuFallback: boolean;
  hdr10Hevc?: boolean;
  hdr10Hardware?: boolean;
};

export type ExportSelection = {
  width: number;
  height: number;
  fps: number;
  videoCodec: 'video/avc' | 'video/hevc';
  container: 'mp4' | 'mov';
  colorProfile?: 'sdr' | 'hdr10';
};

export const RESOLUTION_PRESETS = [
  { id: '480p', width: 854, height: 480 },
  { id: '720p', width: 1280, height: 720 },
  { id: '1080p', width: 1920, height: 1080 },
  { id: '1440p', width: 2560, height: 1440 },
  { id: '2K', width: 2560, height: 1440 },
  { id: '4k', width: 3840, height: 2160 },
  { id: '4K', width: 3840, height: 2160 },
] as const;

export const FRAME_RATE_CANDIDATES = [24, 25, 30, 50, 60];

export function allowedResolutions(capabilities: DeviceExportCapabilities) {
  return RESOLUTION_PRESETS.filter(
    (preset) => preset.width <= capabilities.maxWidth && preset.height <= capabilities.maxHeight
  );
}

export function allowedCodecs(capabilities: DeviceExportCapabilities): Array<'video/avc' | 'video/hevc'> {
  const codecs: Array<'video/avc' | 'video/hevc'> = [];
  if (capabilities.h264) codecs.push('video/avc');
  if (capabilities.h265) codecs.push('video/hevc');
  return codecs;
}

export function allowedFrameRates(capabilities: DeviceExportCapabilities): number[] {
  return FRAME_RATE_CANDIDATES.filter((fps) => capabilities.frameRates.includes(fps));
}

export function allowedContainers(capabilities: DeviceExportCapabilities): Array<'mp4' | 'mov'> {
  return capabilities.mov ? ['mp4', 'mov'] : ['mp4'];
}

export function gateExportSelection(selection: ExportSelection, capabilities: DeviceExportCapabilities): ExportSelection {
  if (!allowedCodecs(capabilities).includes(selection.videoCodec)) {
    throw new Error(`Device does not support ${selection.videoCodec}`);
  }
  if (!allowedContainers(capabilities).includes(selection.container)) {
    throw new Error(`Device does not support ${selection.container} output`);
  }
  const selectionLong = Math.max(selection.width, selection.height);
  const selectionShort = Math.min(selection.width, selection.height);
  const deviceLong = Math.max(capabilities.maxWidth, capabilities.maxHeight);
  const deviceShort = Math.min(capabilities.maxWidth, capabilities.maxHeight);
  if (selectionLong > deviceLong || selectionShort > deviceShort) {
    throw new Error(`Device cannot encode ${selection.width}×${selection.height}`);
  }
  if (!allowedFrameRates(capabilities).includes(selection.fps) && capabilities.frameRates.length > 0) {
    throw new Error(`Device does not support ${selection.fps} fps`);
  }
  if (selection.colorProfile === 'hdr10' && !(capabilities.hdr10Hevc && capabilities.hdr10Hardware && capabilities.h265)) {
    throw new Error('Device does not support HDR 10-bit HEVC export');
  }
  return selection;
}

export function capabilitiesFromCodecCatalog(catalog: {
  videoEncoderMimes: string[];
  audioEncoderMimes: string[];
  codecs?: Array<{ isEncoder: boolean; supportedTypes: string[]; isHardwareAccelerated?: boolean | null }>;
}): DeviceExportCapabilities {
  const h264 = catalog.videoEncoderMimes.includes('video/avc');
  const h265 = catalog.videoEncoderMimes.includes('video/hevc');
  const hardwareEncode = Boolean(catalog.codecs?.some((codec) => codec.isEncoder && codec.isHardwareAccelerated));
  return {
    h264,
    h265,
    aac: catalog.audioEncoderMimes.includes('audio/mp4a-latm'),
    mov: false,
    maxWidth: h265 ? 3840 : 1920,
    maxHeight: h265 ? 2160 : 1080,
    frameRates: [24, 25, 30, 50, 60],
    hardwareEncode,
    cpuFallback: true,
    hdr10Hevc: false,
    hdr10Hardware: false,
  };
}
