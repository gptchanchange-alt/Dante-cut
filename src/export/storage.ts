export type StorageSnapshot = {
  availableBytes: number;
  requiredBytes: number;
};

export function estimateExportBytes(durationUs: number, videoBitrate: number, audioBitrate: number): number {
  const seconds = Math.max(1, durationUs / 1_000_000);
  return Math.ceil(((videoBitrate + audioBitrate) / 8) * seconds * 1.15);
}

export function assertEnoughStorage(snapshot: StorageSnapshot): void {
  if (snapshot.availableBytes < snapshot.requiredBytes) {
    const error = new Error(
      `Not enough storage: need ${snapshot.requiredBytes} bytes, available ${snapshot.availableBytes} bytes`
    );
    (error as Error & { code: string }).code = 'STORAGE_FULL';
    throw error;
  }
}

export function isStorageFullError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: string }).code) : '';
  const message = error instanceof Error ? error.message : String(error);
  return code === 'STORAGE_FULL' || /ENOSPC|No space|Not enough storage|storage full/i.test(message);
}
