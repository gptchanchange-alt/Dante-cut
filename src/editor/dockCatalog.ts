export type DockCategoryId =
  | 'edit'
  | 'audio'
  | 'text'
  | 'effects'
  | 'overlay'
  | 'captions'
  | 'filter'
  | 'adjust'
  | 'sticker'
  | 'ratio';

export type DockActionId = string;

export type DockCategory = {
  id: DockCategoryId;
  label: string;
  icon: string;
};

export type DockAction = {
  id: DockActionId;
  label: string;
  icon: string;
};

export const MAIN_DOCK: DockCategory[] = [
  { id: 'edit', label: 'Edit', icon: 'cut' },
  { id: 'audio', label: 'Audio', icon: 'musical-notes' },
  { id: 'text', label: 'Teks', icon: 'text' },
  { id: 'effects', label: 'Efek', icon: 'color-wand' },
  { id: 'overlay', label: 'Overlay', icon: 'layers' },
  { id: 'captions', label: 'Keterangan', icon: 'chatbox' },
  { id: 'filter', label: 'Filter', icon: 'color-filter' },
  { id: 'adjust', label: 'Sesuaikan', icon: 'options' },
  { id: 'sticker', label: 'Stiker', icon: 'star' },
  { id: 'ratio', label: 'Rasio aspek', icon: 'phone-portrait' },
];

export const DOCK_ACTIONS: Record<DockCategoryId, DockAction[]> = {
  edit: [
    { id: 'split', label: 'Bagi', icon: 'cut' },
    { id: 'volume', label: 'Volume', icon: 'volume-high' },
    { id: 'animation', label: 'Animasi', icon: 'move' },
    { id: 'effects', label: 'Efek', icon: 'color-wand' },
    { id: 'delete', label: 'Hapus', icon: 'trash' },
    { id: 'speed', label: 'Kecepatan', icon: 'speedometer' },
    { id: 'beats', label: 'Irama', icon: 'pulse' },
    { id: 'trim', label: 'Pangkas', icon: 'crop' },
    { id: 'duplicate', label: 'Duplikat', icon: 'duplicate' },
    { id: 'replace', label: 'Ganti', icon: 'swap-horizontal' },
    { id: 'overlayMove', label: 'Overlay', icon: 'layers' },
    { id: 'adjust', label: 'Sesuaikan', icon: 'options' },
    { id: 'filter', label: 'Filter', icon: 'color-filter' },
    { id: 'retouch', label: 'Retouch', icon: 'sunny' },
    { id: 'quality', label: 'Kualitas video', icon: 'sparkles' },
    { id: 'cutout', label: 'Hapus Latar Belakang', icon: 'cut' },
    { id: 'chroma', label: 'Chroma Key', icon: 'color-filter' },
    { id: 'opticalFlow', label: 'Aliran optik', icon: 'aperture' },
    { id: 'opacity', label: 'Opacity', icon: 'contrast' },
    { id: 'motionBlur', label: 'Gerakan samar', icon: 'aperture' },
    { id: 'relight', label: 'Tambah cahaya', icon: 'flash' },
    { id: 'transform', label: 'Transformasi', icon: 'resize' },
    { id: 'reframe', label: 'Ubah bingkai otomatis', icon: 'scan' },
    { id: 'stabilize', label: 'Stabilkan', icon: 'locate' },
    { id: 'track', label: 'Pelacakan kamera', icon: 'navigate' },
    { id: 'extract', label: 'Ekstrak audio', icon: 'musical-note' },
    { id: 'vocal', label: 'Pisah suara', icon: 'mic' },
    { id: 'denoiseAudio', label: 'Kurangi kebisingan', icon: 'volume-mute' },
    { id: 'voiceFx', label: 'Efek audio', icon: 'options' },
    { id: 'clarity', label: 'Sempurnakan suara', icon: 'headset' },
    { id: 'freeze', label: 'Bekukan', icon: 'snow' },
    { id: 'reverse', label: 'Putar mundur', icon: 'play-back' },
    { id: 'mask', label: 'Tutupi', icon: 'square' },
    { id: 'unlink', label: 'Putuskan tautan', icon: 'link' },
  ],
  audio: [
    { id: 'extract', label: 'Ekstrak', icon: 'musical-note' },
    { id: 'importAudio', label: 'Suara', icon: 'musical-notes' },
    { id: 'sfx', label: 'Efek suara', icon: 'pulse' },
    { id: 'record', label: 'Rekam', icon: 'mic' },
    { id: 'tts', label: 'Teks ke audio', icon: 'text' },
  ],
  text: [
    { id: 'addText', label: 'Tambahkan teks', icon: 'text' },
    { id: 'textTemplate', label: 'Template teks', icon: 'albums' },
    { id: 'textFx', label: 'Efek teks', icon: 'color-wand' },
    { id: 'sticker', label: 'Stiker', icon: 'star' },
    { id: 'draw', label: 'Menggambar', icon: 'brush' },
    { id: 'tts', label: 'Teks ke audio', icon: 'mic' },
    { id: 'autoCaption', label: 'Keterangan otomatis', icon: 'chatbox' },
  ],
  effects: [
    { id: 'effects', label: 'Efek', icon: 'color-wand' },
    { id: 'animation', label: 'Animasi', icon: 'move' },
    { id: 'transition', label: 'Transisi', icon: 'swap-horizontal' },
  ],
  overlay: [
    { id: 'addOverlay', label: 'Tambahkan overlay', icon: 'add' },
    { id: 'split', label: 'Bagi', icon: 'cut' },
    { id: 'volume', label: 'Volume', icon: 'volume-high' },
    { id: 'blend', label: 'Mode Campuran', icon: 'contrast' },
    { id: 'delete', label: 'Hapus', icon: 'trash' },
    { id: 'opacity', label: 'Opacity', icon: 'contrast' },
    { id: 'animation', label: 'Animasi', icon: 'move' },
    { id: 'mask', label: 'Tutupi', icon: 'square' },
  ],
  captions: [
    { id: 'addCaption', label: 'Masukkan keterangan', icon: 'create' },
    { id: 'autoCaption', label: 'Keterangan otomatis', icon: 'chatbox' },
    { id: 'captionTemplate', label: 'Template keterangan', icon: 'albums' },
    { id: 'lyrics', label: 'Lirik otomatis', icon: 'musical-notes' },
    { id: 'importCaption', label: 'Impor keterangan', icon: 'document-text' },
  ],
  filter: [
    { id: 'filter', label: 'Filter', icon: 'color-filter' },
    { id: 'lut', label: 'LUT', icon: 'color-palette' },
  ],
  adjust: [
    { id: 'adjust', label: 'Sesuaikan', icon: 'options' },
    { id: 'quality', label: 'Kualitas video', icon: 'sparkles' },
  ],
  sticker: [
    { id: 'sticker', label: 'Stiker', icon: 'star' },
    { id: 'draw', label: 'Menggambar', icon: 'brush' },
  ],
  ratio: [
    { id: 'ratio', label: 'Rasio aspek', icon: 'phone-portrait' },
  ],
};

export const RATIO_PRESETS: Array<{ id: string; label: string; width: number; height: number }> = [
  { id: 'source', label: 'Asli', width: 0, height: 0 },
  { id: '9:16', label: '9:16', width: 1080, height: 1920 },
  { id: '16:9', label: '16:9', width: 1920, height: 1080 },
  { id: '1:1', label: '1:1', width: 1080, height: 1080 },
  { id: '4:3', label: '4:3', width: 1440, height: 1080 },
  { id: '3:4', label: '3:4', width: 1080, height: 1440 },
  { id: '4:5', label: '4:5', width: 1080, height: 1350 },
  { id: '21:9', label: '21:9', width: 1920, height: 823 },
];

export const BANNED_UI_LABELS = [
  'Lab AI',
  'Pembuat AI',
  'Efek teks AI',
  'UHD AI',
  'Video AI',
  'Avatar AI',
  'Hasilkan media AI',
  'Lipsync',
  'Kontak mata',
  'Perluas AI',
  'Penghapusan AI',
  'Penerjemah video',
  'Generator audio AI',
  'Musik merek',
  'Hak cipta',
  'Ultra HD AI',
];

export function dockLabels(): string[] {
  return [
    ...MAIN_DOCK.map((item) => item.label),
    ...Object.values(DOCK_ACTIONS).flatMap((actions) => actions.map((action) => action.label)),
  ];
}
