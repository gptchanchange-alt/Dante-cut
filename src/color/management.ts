export type SourceColorProfile = 'bt709' | 'bt601' | 'srgb';
export type WorkingColorSpace = 'bt709';
export type OutputColorConfig = {
  profile: SourceColorProfile;
  gamma: number;
  hdr: false;
};

export type ColorManagementState = {
  source: SourceColorProfile;
  working: WorkingColorSpace;
  output: OutputColorConfig;
  hdrEnabled: false;
};

export const DEFAULT_COLOR_MANAGEMENT: ColorManagementState = {
  source: 'bt709',
  working: 'bt709',
  output: { profile: 'bt709', gamma: 2.4, hdr: false },
  hdrEnabled: false,
};

export function gammaForProfile(profile: SourceColorProfile): number {
  if (profile === 'srgb') return 2.2;
  if (profile === 'bt601') return 2.2;
  return 2.4;
}

export function interpretSourceToWorking(rgb: [number, number, number], source: SourceColorProfile): [number, number, number] {
  if (source === 'srgb') {
    return rgb.map(srgbToLinear) as [number, number, number];
  }
  const gamma = gammaForProfile(source);
  return rgb.map((channel) => channel ** gamma) as [number, number, number];
}

export function encodeWorkingToOutput(rgb: [number, number, number], output: OutputColorConfig): [number, number, number] {
  if (output.profile === 'srgb') {
    return rgb.map(linearToSrgb) as [number, number, number];
  }
  const inv = 1 / output.gamma;
  return rgb.map((channel) => Math.min(1, Math.max(0, channel)) ** inv) as [number, number, number];
}

export function media3ColorMetadata(state: ColorManagementState): {
  colorSpace: string;
  colorTransfer: string;
  colorRange: string;
  hdr: false;
} {
  return {
    colorSpace: state.working === 'bt709' ? 'BT709' : 'BT709',
    colorTransfer: state.output.profile === 'srgb' ? 'SRGB' : 'BT709',
    colorRange: 'LIMITED',
    hdr: false,
  };
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(channel: number): number {
  const value = Math.min(1, Math.max(0, channel));
  return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}
