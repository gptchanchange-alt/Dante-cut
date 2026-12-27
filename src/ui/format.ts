const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatDuration(timeUs: number): string {
  const safeTime = Number.isFinite(timeUs) ? timeUs : 0;
  const totalSeconds = Math.max(0, Math.round(safeTime / 1_000_000));
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const pad = (value: number) => String(value).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatClock(timeUs: number): string {
  return formatDuration(timeUs);
}

export function formatFileSize(bytes: number | null | undefined): string {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1000) {
    return `${Math.round(value)} B`;
  }
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1000;
  let unit = 0;
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000;
    unit += 1;
  }
  const rounded = Math.round(size * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
  return `${text} ${units[unit]}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Tanggal tidak tersedia';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Tanggal tidak tersedia';
  const day = date.getDate();
  const month = MONTHS_ID[date.getMonth()] ?? '';
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${minutes}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Tanggal tidak tersedia';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Tanggal tidak tersedia';
  return `${date.getDate()} ${MONTHS_ID[date.getMonth()] ?? ''} ${date.getFullYear()}`;
}

export function formatResolutionBadge(width: number, height: number, fpsNum: number, fpsDen = 1): string {
  const shortSide = Math.min(width, height);
  const label = shortSide >= 2160 ? '4K' : shortSide >= 1440 ? '1440p' : shortSide >= 1080 ? '1080p' : shortSide >= 720 ? '720p' : `${shortSide}p`;
  const fps = Math.max(1, Math.round(fpsNum / Math.max(1, fpsDen)));
  return `${label} • ${fps}fps`;
}

export function formatAspect(width: number, height: number): '9:16' | '16:9' | '1:1' | '4:5' | '21:9' | string {
  if (width === height) return '1:1';
  const ratio = width / Math.max(1, height);
  if (Math.abs(ratio - 16 / 9) < 0.08) return '16:9';
  if (Math.abs(ratio - 9 / 16) < 0.08) return '9:16';
  if (Math.abs(ratio - 4 / 5) < 0.08) return '4:5';
  if (Math.abs(ratio - 4 / 3) < 0.08) return '4:3';
  if (Math.abs(ratio - 3 / 4) < 0.08) return '3:4';
  if (Math.abs(ratio - 21 / 9) < 0.12) return '21:9';
  return `${width}:${height}`;
}

export function consumerExportError(message: string): string {
  if (/ENOSPC|No space|Not enough storage|STORAGE_FULL|penyimpanan/i.test(message)) {
    return 'Penyimpanan tidak cukup untuk mengekspor video ini. Kosongkan ruang, lalu coba lagi.';
  }
  if (/cancel/i.test(message)) {
    return 'Ekspor dibatalkan. File sementara sudah dibersihkan.';
  }
  if (/codec|encoder|MediaCodec/i.test(message)) {
    return 'Perangkat ini tidak bisa menyelesaikan encode video. Coba resolusi atau frame rate yang lebih rendah.';
  }
  if (/at least one clip|needs at least/i.test(message)) {
    return 'Tambahkan minimal satu klip sebelum mengekspor.';
  }
  return 'Ekspor gagal. Proyek tetap aman. Ketuk Coba Lagi untuk mengulang dari awal.';
}
