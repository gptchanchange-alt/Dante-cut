import { ClipRecord, TrackKind } from '../domain/types';

export type EditorToolId =
  | 'edit'
  | 'audio'
  | 'text'
  | 'effects'
  | 'color'
  | 'overlay'
  | 'ratio'
  | 'split'
  | 'speed'
  | 'animation'
  | 'transition'
  | 'trim'
  | 'opacity'
  | 'volume'
  | 'duplicate'
  | 'delete'
  | 'fade'
  | 'sound'
  | 'editText'
  | 'style'
  | 'subtitle'
  | 'cutout'
  | 'proxy'
  | 'track';

export type EditorTool = {
  id: EditorToolId;
  label: string;
  shortLabel?: string;
  icon: string;
};

export type ClipSelectionKind = 'none' | 'video' | 'audio' | 'text';

const DEFAULT_TOOLS: EditorTool[] = [
  { id: 'edit', label: 'Edit', icon: 'cut' },
  { id: 'audio', label: 'Audio', icon: 'musical-notes' },
  { id: 'text', label: 'Teks', icon: 'text' },
  { id: 'effects', label: 'Efek', icon: 'sparkles' },
  { id: 'color', label: 'Filter & Warna', shortLabel: 'Warna', icon: 'color-palette' },
  { id: 'overlay', label: 'Overlay / Stiker', shortLabel: 'Stiker', icon: 'layers' },
  { id: 'ratio', label: 'Rasio', icon: 'phone-portrait' },
];

const VIDEO_TOOLS: EditorTool[] = [
  { id: 'split', label: 'Bagi', icon: 'cut' },
  { id: 'speed', label: 'Kecepatan', icon: 'speedometer' },
  { id: 'animation', label: 'Animasi', icon: 'move' },
  { id: 'color', label: 'Filter & Warna', shortLabel: 'Warna', icon: 'color-palette' },
  { id: 'effects', label: 'Efek', icon: 'sparkles' },
  { id: 'transition', label: 'Transisi', icon: 'swap-horizontal' },
  { id: 'trim', label: 'Pangkas', icon: 'crop' },
  { id: 'opacity', label: 'Opasitas', icon: 'contrast' },
  { id: 'volume', label: 'Volume', icon: 'volume-high' },
  { id: 'text', label: 'Teks', icon: 'text' },
  { id: 'overlay', label: 'Stiker', icon: 'layers' },
  { id: 'ratio', label: 'Rasio', icon: 'phone-portrait' },
  { id: 'cutout', label: 'Hapus Latar', shortLabel: 'Latar', icon: 'cut' },
  { id: 'track', label: 'Pelacakan Objek', shortLabel: 'Lacak', icon: 'move' },
  { id: 'proxy', label: 'Buat Proxy', shortLabel: 'Proxy', icon: 'flash' },
  { id: 'duplicate', label: 'Duplikat', icon: 'duplicate' },
  { id: 'delete', label: 'Hapus', icon: 'trash' },
];

const AUDIO_TOOLS: EditorTool[] = [
  { id: 'split', label: 'Bagi', icon: 'cut' },
  { id: 'volume', label: 'Volume', icon: 'volume-high' },
  { id: 'fade', label: 'Fade', icon: 'contrast' },
  { id: 'sound', label: 'Efek Suara', shortLabel: 'Suara', icon: 'options' },
  { id: 'speed', label: 'Kecepatan', icon: 'speedometer' },
  { id: 'duplicate', label: 'Duplikat', icon: 'duplicate' },
  { id: 'delete', label: 'Hapus', icon: 'trash' },
];

const TEXT_TOOLS: EditorTool[] = [
  { id: 'editText', label: 'Edit Teks', shortLabel: 'Teks', icon: 'create' },
  { id: 'style', label: 'Gaya & Font', shortLabel: 'Gaya', icon: 'text' },
  { id: 'animation', label: 'Animasi', icon: 'sparkles' },
  { id: 'subtitle', label: 'Subtitle', icon: 'chatbox' },
  { id: 'duplicate', label: 'Duplikat', icon: 'duplicate' },
  { id: 'delete', label: 'Hapus', icon: 'trash' },
];

export function selectionKind(clip: ClipRecord | null, trackKind?: TrackKind | null): ClipSelectionKind {
  if (!clip) return 'none';
  const kind = trackKind ?? null;
  if (kind === 'audio') return 'audio';
  if (kind === 'text') return 'text';
  return 'video';
}

export function toolsForSelection(kind: ClipSelectionKind): EditorTool[] {
  if (kind === 'video') return VIDEO_TOOLS;
  if (kind === 'audio') return AUDIO_TOOLS;
  if (kind === 'text') return TEXT_TOOLS;
  return DEFAULT_TOOLS;
}

export function immediateTools(): EditorToolId[] {
  return ['split', 'duplicate', 'delete'];
}
