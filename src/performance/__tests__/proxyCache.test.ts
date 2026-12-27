/**
 * @jest-environment node
 */

import { cacheDirectories, evictCache, thumbnailCacheName, waveformCacheName } from '../diskCache';
import { exportUriForAsset, previewUriForAsset, proxyHeightForSetting, shouldAutoProxy } from '../proxy';

describe('proxy and disk cache managers', () => {
  it('auto-enables proxies for >1080p or 60fps sources and keeps export on the original URI', () => {
    expect(shouldAutoProxy({ width: 3840, height: 2160, frameRate: 30, autoProxy: true })).toBe(true);
    expect(shouldAutoProxy({ width: 1920, height: 1080, frameRate: 60, autoProxy: true })).toBe(true);
    expect(shouldAutoProxy({ width: 1920, height: 1080, frameRate: 30, autoProxy: true })).toBe(false);
    expect(shouldAutoProxy({ width: 3840, height: 2160, frameRate: 30, autoProxy: false })).toBe(false);
    expect(proxyHeightForSetting('720')).toBe(720);
    expect(proxyHeightForSetting('540')).toBe(540);
    const asset = { uri: 'content://original', proxy_uri: 'file:///proxy.mp4', use_proxy: 1 };
    expect(previewUriForAsset(asset)).toBe('file:///proxy.mp4');
    expect(exportUriForAsset(asset)).toBe('content://original');
  });

  it('keys thumbnail and waveform caches and evicts least-recent entries', () => {
    expect(thumbnailCacheName('content://a', 0)).toHaveLength(12);
    expect(waveformCacheName('content://a', 240)).not.toBe(waveformCacheName('content://a', 120));
    expect(cacheDirectories('/cache')).toEqual([
      '/cache/dante_cache/thumbnails',
      '/cache/dante_cache/waveforms',
      '/cache/dante_cache/proxies',
    ]);
    const evicted = evictCache(
      [
        { key: 'old', bytes: 80, lastUsed: 1 },
        { key: 'new', bytes: 40, lastUsed: 9 },
      ],
      50
    );
    expect(evicted.evicted.map((item) => item.key)).toEqual(['old']);
    expect(evicted.bytes).toBe(40);
  });
});
