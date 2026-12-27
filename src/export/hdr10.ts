export type ColorProfileId = 'sdr' | 'hdr10';

export type Hdr10Capabilities = {
  h265: boolean;
  hdr10Hevc: boolean;
  hdr10Hardware: boolean;
};

export function canExportHdr10(capabilities: Hdr10Capabilities): boolean {
  return Boolean(capabilities.h265 && capabilities.hdr10Hevc && capabilities.hdr10Hardware);
}

export function resolveColorProfile(
  requested: ColorProfileId,
  capabilities: Hdr10Capabilities
): { profile: ColorProfileId; videoCodec: 'video/avc' | 'video/hevc'; hdrMode: 'keep-hdr' | 'tone-map-sdr'; reason: string } {
  if (requested === 'hdr10' && canExportHdr10(capabilities)) {
    return {
      profile: 'hdr10',
      videoCodec: 'video/hevc',
      hdrMode: 'keep-hdr',
      reason: 'Encoder HEVC Main10 perangkat tersedia.',
    };
  }
  return {
    profile: 'sdr',
    videoCodec: 'video/avc',
    hdrMode: 'tone-map-sdr',
    reason:
      requested === 'hdr10'
        ? 'HDR 10-bit tidak tersedia di perangkat ini. Ekspor memakai SDR dengan tone-mapping HDR ke SDR.'
        : 'Profil SDR kompatibel untuk semua HP. HDR sumber di-tone-map ke SDR.',
  };
}
