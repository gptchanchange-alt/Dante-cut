export type BundledLut = {
  id: string;
  name: string;
  file: string;
};

export const BUNDLED_LUTS: BundledLut[] = [
  { id: 'teal-orange', name: 'Teal & Orange', file: 'teal-orange.cube' },
  { id: 'kodak-hangat', name: 'Kodak Hangat', file: 'kodak-hangat.cube' },
  { id: 'fuji-cerah', name: 'Fuji Cerah', file: 'fuji-cerah.cube' },
  { id: 'noir-kontras', name: 'Noir Kontras', file: 'noir-kontras.cube' },
  { id: 'moody-gelap', name: 'Moody Gelap', file: 'moody-gelap.cube' },
  { id: 'golden-hour', name: 'Golden Hour', file: 'golden-hour.cube' },
  { id: 'pastel-vlog', name: 'Pastel Vlog', file: 'pastel-vlog.cube' },
  { id: 'cyber-neon', name: 'Cyber Neon', file: 'cyber-neon.cube' },
  { id: 'dokumenter-natural', name: 'Dokumenter Natural', file: 'dokumenter-natural.cube' },
  { id: 'vintage-90an', name: 'Vintage 90an', file: 'vintage-90an.cube' },
  { id: 'komersial-bersih', name: 'Komersial Bersih', file: 'komersial-bersih.cube' },
  { id: 'bleach-bypass', name: 'Bleach Bypass', file: 'bleach-bypass.cube' },
];

export function lutAssetPath(file: string): string {
  return `assets/luts/${file}`;
}
