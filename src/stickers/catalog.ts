export type StickerId =
  | 'panah'
  | 'lencana'
  | 'lower-third'
  | 'bingkai-rec'
  | 'lingkaran'
  | 'kotak'
  | 'gelembung'
  | 'bintang'
  | 'kilau'
  | 'panah-kiri'
  | 'centang'
  | 'hati'
  | 'lokasi'
  | 'jam'
  | 'subscribe'
  | 'follow'
  | 'like'
  | 'share'
  | 'callout'
  | 'pita'
  | 'label-harga'
  | 'nomor'
  | 'garis-bawah'
  | 'watermark-off';

export type StickerDef = {
  id: StickerId;
  name: string;
  glyph: string;
};

export const STICKERS: StickerDef[] = [
  { id: 'panah', name: 'Panah', glyph: '➤' },
  { id: 'lencana', name: 'Lencana', glyph: '●' },
  { id: 'lower-third', name: 'Judul Bawah', glyph: '▬' },
  { id: 'bingkai-rec', name: 'Bingkai REC', glyph: '▣' },
  { id: 'lingkaran', name: 'Lingkaran', glyph: '○' },
  { id: 'kotak', name: 'Kotak', glyph: '□' },
  { id: 'gelembung', name: 'Gelembung', glyph: '◌' },
  { id: 'bintang', name: 'Bintang', glyph: '★' },
  { id: 'kilau', name: 'Kilau', glyph: '✦' },
  { id: 'panah-kiri', name: 'Panah Kiri', glyph: '⬅' },
  { id: 'centang', name: 'Centang', glyph: '✓' },
  { id: 'hati', name: 'Hati', glyph: '♥' },
  { id: 'lokasi', name: 'Lokasi', glyph: '⌖' },
  { id: 'jam', name: 'Jam', glyph: '◷' },
  { id: 'subscribe', name: 'Subscribe', glyph: '▶' },
  { id: 'follow', name: 'Follow', glyph: '+' },
  { id: 'like', name: 'Suka', glyph: '👍' },
  { id: 'share', name: 'Bagikan', glyph: '↗' },
  { id: 'callout', name: 'Kotak Info', glyph: '!' },
  { id: 'pita', name: 'Pita', glyph: '▬' },
  { id: 'label-harga', name: 'Label Harga', glyph: 'Rp' },
  { id: 'nomor', name: 'Nomor', glyph: '1' },
  { id: 'garis-bawah', name: 'Garis Bawah', glyph: '_' },
  { id: 'watermark-off', name: 'Tanpa Watermark', glyph: '○' },
];

export type StickerState = {
  id: StickerId;
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

export function stickerById(id: string): StickerDef {
  return STICKERS.find((item) => item.id === id) ?? STICKERS[0];
}

export function defaultSticker(id: StickerId): StickerState {
  return { id, x: 0.5, y: 0.5, scale: 1, rotation: 0 };
}
