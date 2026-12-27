export const HDR_TONE_MAP_MEDIACODEC = 'HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_MEDIACODEC';
export const HDR_TONE_MAP_OPENGL = 'HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL';

export type HdrToneMapConfig = {
  preferred: typeof HDR_TONE_MAP_MEDIACODEC;
  fallback: typeof HDR_TONE_MAP_OPENGL;
  output: 'sdr-bt709';
};

export function hdrToSdrConfig(): HdrToneMapConfig {
  return {
    preferred: HDR_TONE_MAP_MEDIACODEC,
    fallback: HDR_TONE_MAP_OPENGL,
    output: 'sdr-bt709',
  };
}

export function nextHdrMode(failedMode: string): string {
  return failedMode === HDR_TONE_MAP_MEDIACODEC ? HDR_TONE_MAP_OPENGL : HDR_TONE_MAP_MEDIACODEC;
}
