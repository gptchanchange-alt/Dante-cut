export type ProxyDecisionInput = {
  width?: number | null;
  height?: number | null;
  frameRate?: number | null;
  autoProxy: boolean;
};

export function shouldAutoProxy(input: ProxyDecisionInput): boolean {
  if (!input.autoProxy) return false;
  const width = input.width ?? 0;
  const height = input.height ?? 0;
  const frameRate = input.frameRate ?? 0;
  return Math.max(width, height) > 1920 || height > 1080 || frameRate >= 59;
}

export function proxyHeightForSetting(value: string | number | null | undefined): 540 | 720 {
  const numeric = typeof value === 'number' ? value : Number(value);
  return numeric >= 720 ? 720 : 540;
}

export function previewUriForAsset(asset: { uri: string; proxy_uri: string | null; use_proxy: number } | null | undefined): string | null {
  if (!asset) return null;
  return asset.use_proxy === 1 && asset.proxy_uri ? asset.proxy_uri : asset.uri;
}

export function exportUriForAsset(asset: { uri: string } | null | undefined): string {
  return asset?.uri ?? '';
}

export const PROXY_CACHE_DIRS = {
  root: 'dante_cache',
  thumbnails: 'dante_cache/thumbnails',
  waveforms: 'dante_cache/waveforms',
  proxies: 'dante_cache/proxies',
} as const;
