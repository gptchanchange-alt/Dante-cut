export type AspectRatioId = '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | 'custom';

export type SocialPreset = {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  audioBitrate: number;
  aspect: AspectRatioId;
  container: 'mp4';
};

export const SOCIAL_PRESETS: SocialPreset[] = [
  { id: 'youtube', name: 'YouTube', width: 1920, height: 1080, fps: 30, videoBitrate: 12_000_000, audioBitrate: 192_000, aspect: '16:9', container: 'mp4' },
  { id: 'youtube-shorts', name: 'YouTube Shorts', width: 1080, height: 1920, fps: 30, videoBitrate: 10_000_000, audioBitrate: 192_000, aspect: '9:16', container: 'mp4' },
  { id: 'tiktok', name: 'TikTok', width: 1080, height: 1920, fps: 30, videoBitrate: 8_000_000, audioBitrate: 128_000, aspect: '9:16', container: 'mp4' },
  { id: 'instagram-reels', name: 'Instagram Reels', width: 1080, height: 1920, fps: 30, videoBitrate: 8_000_000, audioBitrate: 128_000, aspect: '9:16', container: 'mp4' },
  { id: 'instagram-feed', name: 'Instagram Feed', width: 1080, height: 1350, fps: 30, videoBitrate: 8_000_000, audioBitrate: 128_000, aspect: '4:5', container: 'mp4' },
];

export function dimensionsForAspect(aspect: AspectRatioId, longSide: number, custom?: { width: number; height: number }): { width: number; height: number } {
  if (aspect === 'custom' && custom) {
    return custom;
  }
  if (aspect === '9:16') return { width: Math.round((longSide * 9) / 16), height: longSide };
  if (aspect === '1:1') return { width: longSide, height: longSide };
  if (aspect === '4:5') return { width: Math.round((longSide * 4) / 5), height: longSide };
  if (aspect === '21:9') return { width: longSide, height: Math.round((longSide * 9) / 21) };
  return { width: longSide, height: Math.round((longSide * 9) / 16) };
}
