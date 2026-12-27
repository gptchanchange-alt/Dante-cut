/** W3C Compositing and Blending Level 1 formulas. Reference: jamieowen/glsl-blend (MIT). */

export const BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'soft-light',
  'hard-light',
  'color-dodge',
  'color-burn',
  'add',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'luminosity',
] as const;

export type BlendModeId = (typeof BLEND_MODES)[number];

export const BLEND_MODE_LABELS: Record<BlendModeId, string> = {
  normal: 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  darken: 'Darken',
  lighten: 'Lighten',
  'soft-light': 'Soft Light',
  'hard-light': 'Hard Light',
  'color-dodge': 'Color Dodge',
  'color-burn': 'Color Burn',
  add: 'Linear Dodge (Add)',
  difference: 'Difference',
  exclusion: 'Exclusion',
  hue: 'Hue',
  saturation: 'Saturation',
  luminosity: 'Luminosity',
};

export function isBlendMode(value: string): value is BlendModeId {
  return (BLEND_MODES as readonly string[]).includes(value);
}

export function blendModeCode(mode: string): number {
  const index = BLEND_MODES.indexOf(mode as BlendModeId);
  return index < 0 ? 0 : index;
}

export function cssMixBlendMode(mode: string): string {
  if (mode === 'add') return 'plus-lighter';
  if (isBlendMode(mode)) return mode;
  return 'normal';
}

type Rgb = { r: number; g: number; b: number };

export function blendRgb(backdrop: Rgb, source: Rgb, mode: string): Rgb {
  const b = backdrop;
  const s = source;
  switch (mode) {
    case 'multiply':
      return { r: b.r * s.r, g: b.g * s.g, b: b.b * s.b };
    case 'screen':
      return { r: b.r + s.r - b.r * s.r, g: b.g + s.g - b.g * s.g, b: b.b + s.b - b.b * s.b };
    case 'overlay':
      return { r: overlay(b.r, s.r), g: overlay(b.g, s.g), b: overlay(b.b, s.b) };
    case 'darken':
      return { r: Math.min(b.r, s.r), g: Math.min(b.g, s.g), b: Math.min(b.b, s.b) };
    case 'lighten':
      return { r: Math.max(b.r, s.r), g: Math.max(b.g, s.g), b: Math.max(b.b, s.b) };
    case 'color-dodge':
      return { r: dodge(b.r, s.r), g: dodge(b.g, s.g), b: dodge(b.b, s.b) };
    case 'color-burn':
      return { r: burn(b.r, s.r), g: burn(b.g, s.g), b: burn(b.b, s.b) };
    case 'hard-light':
      return { r: overlay(s.r, b.r), g: overlay(s.g, b.g), b: overlay(s.b, b.b) };
    case 'soft-light':
      return { r: softLight(b.r, s.r), g: softLight(b.g, s.g), b: softLight(b.b, s.b) };
    case 'difference':
      return { r: Math.abs(b.r - s.r), g: Math.abs(b.g - s.g), b: Math.abs(b.b - s.b) };
    case 'exclusion':
      return { r: b.r + s.r - 2 * b.r * s.r, g: b.g + s.g - 2 * b.g * s.g, b: b.b + s.b - 2 * b.b * s.b };
    case 'add':
      return { r: Math.min(1, b.r + s.r), g: Math.min(1, b.g + s.g), b: Math.min(1, b.b + s.b) };
    case 'hue':
      return setLum(setSat(s, sat(b)), lum(b));
    case 'saturation':
      return setLum(setSat(b, sat(s)), lum(b));
    case 'luminosity':
      return setLum(b, lum(s));
    default:
      return { ...s };
  }
}

export function compositeBlend(
  backdrop: Rgb & { a: number },
  source: Rgb & { a: number },
  mode: string,
  opacity = 1
): Rgb & { a: number } {
  const as = Math.min(1, Math.max(0, source.a * opacity));
  const ab = Math.min(1, Math.max(0, backdrop.a));
  const blended = blendRgb(backdrop, source, mode);
  const mixed = {
    r: source.r + (blended.r - source.r) * ab,
    g: source.g + (blended.g - source.g) * ab,
    b: source.b + (blended.b - source.b) * ab,
  };
  const outA = as + ab * (1 - as);
  if (outA <= 1e-6) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  return {
    r: (mixed.r * as + backdrop.r * ab * (1 - as)) / outA,
    g: (mixed.g * as + backdrop.g * ab * (1 - as)) / outA,
    b: (mixed.b * as + backdrop.b * ab * (1 - as)) / outA,
    a: outA,
  };
}

function overlay(b: number, s: number): number {
  return b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
}

function dodge(b: number, s: number): number {
  if (b <= 0) return 0;
  if (s >= 1) return 1;
  return Math.min(1, b / Math.max(1e-5, 1 - s));
}

function burn(b: number, s: number): number {
  if (b >= 1) return 1;
  if (s <= 0) return 0;
  return 1 - Math.min(1, (1 - b) / Math.max(1e-5, s));
}

function softLight(b: number, s: number): number {
  if (s <= 0.5) {
    return b - (1 - 2 * s) * b * (1 - b);
  }
  const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
  return b + (2 * s - 1) * (d - b);
}

function lum(c: Rgb): number {
  return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
}

function sat(c: Rgb): number {
  return Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
}

function clipColor(c: Rgb): Rgb {
  const l = lum(c);
  const n = Math.min(c.r, c.g, c.b);
  const x = Math.max(c.r, c.g, c.b);
  let out = { ...c };
  if (n < 0) {
    out = {
      r: l + ((out.r - l) * l) / Math.max(1e-6, l - n),
      g: l + ((out.g - l) * l) / Math.max(1e-6, l - n),
      b: l + ((out.b - l) * l) / Math.max(1e-6, l - n),
    };
  }
  if (x > 1) {
    out = {
      r: l + ((out.r - l) * (1 - l)) / Math.max(1e-6, x - l),
      g: l + ((out.g - l) * (1 - l)) / Math.max(1e-6, x - l),
      b: l + ((out.b - l) * (1 - l)) / Math.max(1e-6, x - l),
    };
  }
  return out;
}

function setLum(c: Rgb, l: number): Rgb {
  const d = l - lum(c);
  return clipColor({ r: c.r + d, g: c.g + d, b: c.b + d });
}

function setSat(c: Rgb, s: number): Rgb {
  const entries: Array<['r' | 'g' | 'b', number]> = [
    ['r', c.r],
    ['g', c.g],
    ['b', c.b],
  ];
  entries.sort((a, b) => a[1] - b[1]);
  const out: Rgb = { r: 0, g: 0, b: 0 };
  const min = entries[0];
  const mid = entries[1];
  const max = entries[2];
  if (max[1] > min[1]) {
    out[mid[0]] = ((mid[1] - min[1]) * s) / (max[1] - min[1]);
    out[max[0]] = s;
  } else {
    out[mid[0]] = 0;
    out[max[0]] = 0;
  }
  out[min[0]] = 0;
  return out;
}
