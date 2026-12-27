export const GALLERY_RELATIVE_PATH = 'Movies/DanteCut';
export const GALLERY_MIME_TYPE = 'video/mp4';

export function sanitizeGalleryName(name: string): string {
  const cleaned = name.replace(/[^\w\u00C0-\u024F -]+/g, '').trim() || 'DanteCut';
  return cleaned.slice(0, 48);
}

export function galleryDisplayName(projectName: string, stamp = Date.now()): string {
  return `${sanitizeGalleryName(projectName)}-${stamp}.mp4`;
}

export function galleryRelativePath(): string {
  return `${GALLERY_RELATIVE_PATH}/`;
}

export const QUALITY_BITRATES = {
  rendah: 4_000_000,
  sedang: 8_000_000,
  tinggi: 12_000_000,
} as const;

export type ExportQuality = keyof typeof QUALITY_BITRATES;
