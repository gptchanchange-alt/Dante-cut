import { cacheSize, CacheEntry, lruEvict } from './engine';
import { PROXY_CACHE_DIRS } from './proxy';

export function cacheKey(parts: Array<string | number | null | undefined>): string {
  return parts.map((part) => String(part ?? '')).join('|');
}

export function thumbnailCacheName(uri: string, timeUs: number): string {
  return `${hashKey(cacheKey([uri, timeUs, 'thumb']))}.jpg`;
}

export function waveformCacheName(uri: string, buckets: number): string {
  return `${hashKey(cacheKey([uri, buckets, 'wave']))}.json`;
}

export function cacheDirectories(root: string): string[] {
  const base = root.replace(/\/$/, '');
  return [
    `${base}/${PROXY_CACHE_DIRS.thumbnails}`,
    `${base}/${PROXY_CACHE_DIRS.waveforms}`,
    `${base}/${PROXY_CACHE_DIRS.proxies}`,
  ];
}

export function evictCache(entries: CacheEntry[], maxBytes: number): { kept: CacheEntry[]; evicted: CacheEntry[]; bytes: number } {
  const result = lruEvict(entries, maxBytes);
  return { ...result, bytes: cacheSize(result.kept) };
}

function hashKey(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
