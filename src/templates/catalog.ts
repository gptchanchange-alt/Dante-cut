import { ColorGrade, clampGrade, DEFAULT_COLOR_GRADE } from '../color/grade';
import { SpeedCurvePoint, presetById, SpeedCurvePresetId } from '../speed/curve';

export type TemplateCategory =
  | 'Reels / TikTok'
  | 'Vlog'
  | 'Sinematik'
  | 'Intro / Outro'
  | 'Slide Foto'
  | 'Promosi'
  | 'Beat-Sync Musik'
  | 'Edukasi / Tutorial';

export type TemplateSlot = {
  durationUs: number;
  speedCurve?: SpeedCurvePresetId;
};

export type TemplateText = {
  content: string;
  startUs: number;
  durationUs: number;
  animationIn: string;
  y: number;
};

export type OfflineTemplate = {
  id: string;
  name: string;
  category: TemplateCategory;
  aspect: '9:16' | '16:9' | '1:1';
  width: number;
  height: number;
  slots: TemplateSlot[];
  transition: 'fade' | 'dissolve' | 'wipe' | 'slide' | 'zoom' | 'push';
  transitionUs: number;
  grade: ColorGrade;
  texts: TemplateText[];
  accent: string;
};

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  'Reels / TikTok',
  'Vlog',
  'Sinematik',
  'Intro / Outro',
  'Slide Foto',
  'Promosi',
  'Beat-Sync Musik',
  'Edukasi / Tutorial',
];

export const OFFLINE_TEMPLATES: OfflineTemplate[] = [
  template('reels-cepat', 'Reels Cepat', 'Reels / TikTok', '9:16', [2_000_000, 2_000_000, 2_000_000, 2_000_000], 'wipe', 'Film Hangat', '#F4C27A', [
    text('Hari ini', 0, 2_000_000, 'zoom-masuk', 0.18),
    text('Ikuti ceritanya', 6_000_000, 2_000_000, 'geser-naik', 0.78),
  ], 'montase'),
  template('tiktok-beat', 'Ketukan Vertikal', 'Reels / TikTok', '9:16', [1_500_000, 1_500_000, 1_500_000, 1_500_000, 1_500_000], 'slide', 'Neon Malam', '#7CDBD5', [
    text('GAS', 0, 1_500_000, 'pantul', 0.42),
  ], 'jump-cut'),
  template('reels-cerita', 'Cerita 15 Detik', 'Reels / TikTok', '9:16', [3_000_000, 3_000_000, 3_000_000, 3_000_000, 3_000_000], 'wipe', 'Pastel Lembut', '#F7D6C4', [
    text('Cerita singkat', 0, 2_400_000, 'ketik', 0.16),
    text('Tonton sampai habis', 12_000_000, 2_400_000, 'pudar-halus', 0.8),
  ]),
  template('vlog-pagi', 'Vlog Pagi', 'Vlog', '16:9', [4_000_000, 4_000_000, 4_000_000], 'dissolve', 'Pastel Lembut', '#F7D6C4', [
    text('Catatan pagi', 400_000, 3_000_000, 'pudar-halus', 0.16),
    text('Pelan saja', 8_000_000, 3_000_000, 'ketik', 0.8),
  ]),
  template('vlog-jalan', 'Jalan Santai', 'Vlog', '16:9', [3_500_000, 3_500_000, 3_500_000, 3_500_000], 'fade', 'Film Hangat', '#E8B86D', [
    text('Di perjalanan', 0, 3_000_000, 'geser-naik', 0.2),
  ]),
  template('vlog-harian', 'Sehari Penuh', 'Vlog', '16:9', [3_000_000, 3_000_000, 3_000_000, 3_000_000, 3_000_000], 'dissolve', 'Film Hangat', '#E8B86D', [
    text('Satu hari', 200_000, 2_600_000, 'pudar-halus', 0.18),
  ]),
  template('sine-malam', 'Malam Sinematik', 'Sinematik', '16:9', [5_000_000, 5_000_000, 5_000_000], 'fade', 'Sinematik Teal-Orange', '#3E7C78', [
    text('Sebuah malam', 800_000, 3_500_000, 'pudar-halus', 0.72),
  ], 'hero'),
  template('sine-lebar', 'Bingkai Lebar', 'Sinematik', '16:9', [6_000_000, 6_000_000], 'dissolve', 'Hitam Putih Kontras', '#D9D9D9', [
    text('Diam sejenak', 1_000_000, 4_000_000, 'kilau', 0.5),
  ]),
  template('sine-hujan', 'Hujan Kota', 'Sinematik', '16:9', [4_500_000, 4_500_000, 4_500_000], 'fade', 'Sinematik Teal-Orange', '#3E7C78', [
    text('Setelah hujan', 600_000, 3_200_000, 'gelombang', 0.7),
  ], 'hero'),
  template('intro-logo', 'Intro Singkat', 'Intro / Outro', '16:9', [2_500_000, 2_500_000], 'zoom', 'Neon Malam', '#7CDBD5', [
    text('DANTE CUT', 0, 2_200_000, 'zoom-masuk', 0.42),
  ], 'flash-in'),
  template('outro-terima', 'Outro Terima Kasih', 'Intro / Outro', '1:1', [3_000_000, 3_000_000], 'fade', 'Pastel Lembut', '#F3C6D3', [
    text('Terima kasih', 400_000, 2_400_000, 'gelombang', 0.46),
    text('Sampai jumpa', 3_200_000, 2_400_000, 'pudar-halus', 0.62),
  ], 'flash-out'),
  template('intro-channel', 'Pembuka Kanal', 'Intro / Outro', '16:9', [2_000_000, 2_000_000, 2_000_000], 'zoom', 'Neon Malam', '#7CDBD5', [
    text('Selamat datang', 0, 1_800_000, 'zoom-masuk', 0.4),
  ], 'flash-in'),
  template('slide-kenangan', 'Slide Kenangan', 'Slide Foto', '1:1', [2_500_000, 2_500_000, 2_500_000, 2_500_000], 'dissolve', 'Film Hangat', '#E7C59A', [
    text('Kenangan kita', 0, 2_200_000, 'pudar-halus', 0.82),
  ]),
  template('slide-produk', 'Slide Produk', 'Slide Foto', '9:16', [2_000_000, 2_000_000, 2_000_000], 'push', 'Pastel Lembut', '#C9E4DE', [
    text('Lihat detailnya', 200_000, 1_800_000, 'geser-naik', 0.14),
  ]),
  template('slide-acara', 'Slide Acara', 'Slide Foto', '16:9', [2_200_000, 2_200_000, 2_200_000, 2_200_000], 'dissolve', 'Pastel Lembut', '#F3C6D3', [
    text('Momen acara', 0, 2_000_000, 'pudar-halus', 0.8),
  ]),
  template('promo-kilat', 'Promo Kilat', 'Promosi', '9:16', [1_800_000, 1_800_000, 1_800_000, 1_800_000], 'wipe', 'Retro VHS', '#F0A36B', [
    text('PROMO HARI INI', 0, 1_600_000, 'pantul', 0.2),
    text('Pesan sekarang', 5_400_000, 1_600_000, 'zoom-masuk', 0.76),
  ], 'bullet'),
  template('promo-toko', 'Promo Toko', 'Promosi', '16:9', [3_000_000, 3_000_000, 3_000_000], 'slide', 'Sinematik Teal-Orange', '#D9844A', [
    text('Baru datang', 300_000, 2_400_000, 'ketik', 0.18),
  ]),
  template('promo-menu', 'Menu Spesial', 'Promosi', '1:1', [2_400_000, 2_400_000, 2_400_000], 'wipe', 'Film Hangat', '#F0A36B', [
    text('Coba hari ini', 200_000, 2_000_000, 'pantul', 0.22),
  ]),
  template('beat-drop', 'Drop Ketukan', 'Beat-Sync Musik', '9:16', [1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000], 'wipe', 'Neon Malam', '#7CDBD5', [
    text('DROP', 2_000_000, 1_000_000, 'pantul', 0.42),
  ], 'jump-cut'),
  template('beat-jalan', 'Langkah Musik', 'Beat-Sync Musik', '16:9', [1_250_000, 1_250_000, 1_250_000, 1_250_000, 1_250_000, 1_250_000], 'slide', 'Retro VHS', '#F0A36B', [
    text('Ikuti irama', 0, 1_200_000, 'zoom-masuk', 0.2),
  ], 'montase'),
  template('beat-malam', 'Malam Berirama', 'Beat-Sync Musik', '9:16', [1_500_000, 1_500_000, 1_500_000, 1_500_000], 'push', 'Neon Malam', '#7CDBD5', [
    text('Malam ini', 0, 1_400_000, 'kilau', 0.18),
  ], 'bullet'),
  template('edu-langkah', 'Langkah Tutorial', 'Edukasi / Tutorial', '16:9', [4_000_000, 4_000_000, 4_000_000], 'dissolve', 'Pastel Lembut', '#C9E4DE', [
    text('Langkah 1', 0, 3_600_000, 'ketik', 0.16),
    text('Langkah 2', 4_000_000, 3_600_000, 'ketik', 0.16),
    text('Langkah 3', 8_000_000, 3_600_000, 'ketik', 0.16),
  ]),
  template('edu-tips', 'Tips Cepat', 'Edukasi / Tutorial', '9:16', [2_500_000, 2_500_000, 2_500_000, 2_500_000], 'wipe', 'Film Hangat', '#E8B86D', [
    text('Tips hari ini', 0, 2_200_000, 'geser-naik', 0.14),
  ]),
  template('edu-kelas', 'Kelas Singkat', 'Edukasi / Tutorial', '16:9', [5_000_000, 5_000_000], 'fade', 'Hitam Putih Kontras', '#D9D9D9', [
    text('Mari belajar', 400_000, 4_000_000, 'pudar-halus', 0.78),
  ]),
];

export function templateDurationUs(template: OfflineTemplate): number {
  return template.slots.reduce((sum, slot) => sum + slot.durationUs, 0);
}

export function templatesForCategory(category: TemplateCategory | 'Semua'): OfflineTemplate[] {
  if (category === 'Semua') return OFFLINE_TEMPLATES;
  return OFFLINE_TEMPLATES.filter((item) => item.category === category);
}

function template(
  id: string,
  name: string,
  category: TemplateCategory,
  aspect: OfflineTemplate['aspect'],
  durations: number[],
  transition: OfflineTemplate['transition'],
  gradeName: string,
  accent: string,
  texts: TemplateText[],
  speed?: SpeedCurvePresetId
): OfflineTemplate {
  const size = aspect === '9:16' ? { width: 1080, height: 1920 } : aspect === '1:1' ? { width: 1080, height: 1080 } : { width: 1920, height: 1080 };
  return {
    id,
    name,
    category,
    aspect,
    width: size.width,
    height: size.height,
    slots: durations.map((durationUs) => ({ durationUs, speedCurve: speed })),
    transition,
    transitionUs: 400_000,
    grade: gradeByName(gradeName),
    texts,
    accent,
  };
}

function text(content: string, startUs: number, durationUs: number, animationIn: string, y: number): TemplateText {
  return { content, startUs, durationUs, animationIn, y };
}

function gradeByName(name: string): ColorGrade {
  switch (name) {
    case 'Film Hangat':
      return clampGrade({ temperature: 0.28, saturation: 0.08, contrast: 0.06, highlights: -0.04 });
    case 'Neon Malam':
      return clampGrade({ temperature: -0.18, tint: 0.12, saturation: 0.22, contrast: 0.16 });
    case 'Hitam Putih Kontras':
      return clampGrade({ saturation: -1, contrast: 0.28, blacks: -0.08, whites: 0.08 });
    case 'Pastel Lembut':
      return clampGrade({ saturation: -0.12, contrast: -0.08, brightness: 0.08, temperature: 0.06 });
    case 'Retro VHS':
      return clampGrade({ saturation: 0.16, contrast: 0.1, temperature: 0.1, tint: -0.08, shadows: 0.06 });
    case 'Sinematik Teal-Orange':
      return clampGrade({ temperature: 0.12, tint: -0.1, contrast: 0.14, shadows: -0.06, highlights: 0.04 });
    default:
      return DEFAULT_COLOR_GRADE;
  }
}

export function templateSpeedPoints(slot: TemplateSlot): SpeedCurvePoint[] | null {
  return slot.speedCurve ? presetById(slot.speedCurve) : null;
}
