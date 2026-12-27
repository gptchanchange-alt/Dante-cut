export type RuntimeSnapshot = {
  availMemBytes: number;
  totalMemBytes: number;
  lowMemory: boolean;
  thermalStatus: number | null;
};

export type CacheEntry = {
  key: string;
  bytes: number;
  lastUsed: number;
};

export function selectPreviewHeight(snapshot: RuntimeSnapshot): number {
  if (snapshot.lowMemory || snapshot.availMemBytes < 400_000_000) return 360;
  if ((snapshot.thermalStatus ?? 0) >= 3) return 480;
  if (snapshot.availMemBytes < 900_000_000) return 540;
  return 720;
}

export function lruEvict(entries: CacheEntry[], maxBytes: number): { kept: CacheEntry[]; evicted: CacheEntry[] } {
  const sorted = [...entries].sort((a, b) => a.lastUsed - b.lastUsed);
  const kept = [...sorted];
  const evicted: CacheEntry[] = [];
  let total = kept.reduce((sum, entry) => sum + entry.bytes, 0);
  while (total > maxBytes && kept.length > 0) {
    const next = kept.shift()!;
    evicted.push(next);
    total -= next.bytes;
  }
  return { kept: kept.sort((a, b) => b.lastUsed - a.lastUsed), evicted };
}

export function cacheSize(entries: CacheEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.bytes, 0);
}

export function persistCrashState(state: { projectId: string | null; playheadUs: number; dirty: boolean }): string {
  return JSON.stringify({ ...state, savedAt: new Date().toISOString() });
}

export function readCrashState(raw: string | null): { projectId: string | null; playheadUs: number; dirty: boolean } | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { projectId: string | null; playheadUs: number; dirty: boolean };
  } catch {
    return null;
  }
}
