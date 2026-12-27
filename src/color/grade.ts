export type ColorGrade = {
  brightness: number;
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  whiteBalance: number;
};

export const DEFAULT_COLOR_GRADE: ColorGrade = {
  brightness: 0,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  whiteBalance: 6500,
};

export function clampGrade(grade: Partial<ColorGrade>): ColorGrade {
  const next = { ...DEFAULT_COLOR_GRADE, ...grade };
  const signed = ['brightness', 'exposure', 'contrast', 'saturation', 'temperature', 'tint', 'highlights', 'shadows', 'whites', 'blacks'] as const;
  for (const key of signed) {
    next[key] = Math.min(1, Math.max(-1, next[key]));
  }
  next.whiteBalance = Math.min(12000, Math.max(2000, next.whiteBalance));
  return next;
}

export function applyGradeToRgb(r: number, g: number, b: number, grade: ColorGrade): [number, number, number] {
  const g0 = clampGrade(grade);
  let rgb: [number, number, number] = [r, g, b];
  rgb = rgb.map((channel) => channel * 2 ** g0.exposure) as [number, number, number];
  rgb = rgb.map((channel) => channel + g0.brightness) as [number, number, number];
  const contrast = 1 + g0.contrast;
  rgb = rgb.map((channel) => (channel - 0.5) * contrast + 0.5) as [number, number, number];
  rgb[0] += g0.temperature * 0.15;
  rgb[2] -= g0.temperature * 0.15;
  rgb[1] += g0.tint * 0.12;
  const luma = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  rgb = rgb.map((channel) => luma + (channel - luma) * (1 + g0.saturation)) as [number, number, number];
  rgb = rgb.map((channel) => {
    const highlight = channel > 0.5 ? (channel - 0.5) * g0.highlights : 0;
    const shadow = channel < 0.5 ? (0.5 - channel) * g0.shadows : 0;
    return channel + highlight + shadow + (channel > 0.8 ? g0.whites * 0.2 : 0) + (channel < 0.2 ? g0.blacks * 0.2 : 0);
  }) as [number, number, number];
  const wb = (g0.whiteBalance - 6500) / 5500;
  rgb[0] += wb * 0.08;
  rgb[2] -= wb * 0.08;
  return rgb.map((channel) => Math.min(1, Math.max(0, channel))) as [number, number, number];
}

export const COLOR_PRESETS: Array<{ id: string; name: string; grade: ColorGrade }> = [
  { id: 'neutral', name: 'Netral', grade: DEFAULT_COLOR_GRADE },
  { id: 'film-hangat', name: 'Film Hangat', grade: clampGrade({ temperature: 0.28, saturation: 0.08, contrast: 0.06, highlights: -0.04 }) },
  { id: 'neon-malam', name: 'Neon Malam', grade: clampGrade({ temperature: -0.18, tint: 0.12, saturation: 0.22, contrast: 0.16 }) },
  { id: 'hitam-putih', name: 'Hitam Putih Kontras', grade: clampGrade({ saturation: -1, contrast: 0.28, blacks: -0.08, whites: 0.08 }) },
  { id: 'pastel', name: 'Pastel Lembut', grade: clampGrade({ saturation: -0.12, contrast: -0.08, brightness: 0.08, temperature: 0.06 }) },
  { id: 'retro-vhs', name: 'Retro VHS', grade: clampGrade({ saturation: 0.16, contrast: 0.1, temperature: 0.1, tint: -0.08, shadows: 0.06 }) },
  { id: 'teal-orange', name: 'Sinematik Teal-Orange', grade: clampGrade({ temperature: 0.12, tint: -0.1, contrast: 0.14, shadows: -0.06, highlights: 0.04 }) },
  { id: 'kodak-hangat', name: 'Kodak Hangat', grade: clampGrade({ temperature: 0.32, saturation: 0.1, contrast: 0.08 }) },
  { id: 'fuji-cerah', name: 'Fuji Cerah', grade: clampGrade({ saturation: 0.14, brightness: 0.06, contrast: 0.04 }) },
  { id: 'moody-gelap', name: 'Moody Gelap', grade: clampGrade({ brightness: -0.12, contrast: 0.18, saturation: -0.08 }) },
  { id: 'golden-hour', name: 'Golden Hour', grade: clampGrade({ temperature: 0.36, highlights: 0.08, saturation: 0.1 }) },
  { id: 'cyber-neon', name: 'Cyber Neon', grade: clampGrade({ temperature: -0.22, tint: 0.16, saturation: 0.28, contrast: 0.18 }) },
  { id: 'dokumenter', name: 'Dokumenter Natural', grade: clampGrade({ saturation: -0.04, contrast: 0.04 }) },
  { id: 'vintage-90', name: 'Vintage 90an', grade: clampGrade({ temperature: 0.18, saturation: 0.06, contrast: -0.04, shadows: 0.08 }) },
  { id: 'komersial', name: 'Komersial Bersih', grade: clampGrade({ contrast: 0.1, saturation: 0.04, brightness: 0.04 }) },
  { id: 'bleach', name: 'Bleach Bypass', grade: clampGrade({ saturation: -0.42, contrast: 0.26, highlights: 0.06 }) },
];
