export const EFFECT_KINDS = [
  'blur',
  'sharpen',
  'glow',
  'vignette',
  'grain',
  'noise',
  'glitch',
  'chromatic',
  'pixelate',
  'distort',
  'lightLeak',
  'dropShadow',
  'color',
  'beauty',
  'motionBlur',
] as const;

export type EffectKind = (typeof EFFECT_KINDS)[number];

export type EffectParams = Record<string, number | string | boolean>;

export type StackedEffect = {
  id: string;
  kind: EffectKind;
  enabled: boolean;
  intensity: number;
  params: EffectParams;
  sortIndex: number;
};

export const EFFECT_DEFAULTS: Record<EffectKind, EffectParams> = {
  blur: { radius: 4 },
  sharpen: { amount: 0.6 },
  glow: { threshold: 0.7, radius: 6 },
  vignette: { radius: 0.75, softness: 0.35 },
  grain: { amount: 0.18, size: 1.4 },
  noise: { amount: 0.12 },
  glitch: { amount: 0.35, slice: 0.08 },
  chromatic: { amount: 0.012 },
  pixelate: { size: 12 },
  distort: { mode: 'barrel', amount: 0.25 },
  lightLeak: { amount: 0.4, hue: 0.08 },
  dropShadow: { offsetX: 0.02, offsetY: 0.03, blur: 0.04, opacity: 0.55 },
  color: { brightness: 0, contrast: 0.1, saturation: 0.15 },
  beauty: { amount: 0.35 },
  motionBlur: { angle: 0, samples: 8, distance: 0.02 },
};

export const EFFECT_PRESETS: Array<{ id: string; name: string; effects: Array<{ kind: EffectKind; intensity: number; params: EffectParams }> }> = [
  { id: 'clean-sharpen', name: 'Clean sharpen', effects: [{ kind: 'sharpen', intensity: 0.55, params: { amount: 0.5 } }] },
  { id: 'film', name: 'Film grain + vignette', effects: [
    { kind: 'grain', intensity: 0.4, params: { amount: 0.16, size: 1.2 } },
    { kind: 'vignette', intensity: 0.45, params: { radius: 0.72, softness: 0.4 } },
  ] },
  { id: 'dream-glow', name: 'Dream glow', effects: [{ kind: 'glow', intensity: 0.6, params: { threshold: 0.62, radius: 8 } }] },
];

export function isEffectKind(value: string): value is EffectKind {
  return (EFFECT_KINDS as readonly string[]).includes(value);
}

export function clampIntensity(value: number): number {
  return Math.min(1, Math.max(0, value > 1 ? value / 100 : value));
}

export function validateEffectParams(kind: EffectKind, params: EffectParams): EffectParams {
  const defaults = EFFECT_DEFAULTS[kind];
  const next: EffectParams = { ...defaults, ...params };
  for (const [key, value] of Object.entries(next)) {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error(`Effect ${kind} parameter ${key} must be a finite number`);
    }
  }
  if (kind === 'pixelate') {
    next.size = Math.max(1, Number(next.size));
  }
  if (kind === 'motionBlur') {
    next.samples = Math.min(16, Math.max(2, Math.round(Number(next.samples))));
  }
  if (kind === 'distort' && next.mode !== 'barrel' && next.mode !== 'wave') {
    throw new Error('Distortion mode must be barrel or wave');
  }
  return next;
}

export type ShaderUniformMap = {
  kind: EffectKind;
  shader: string;
  uniforms: Record<string, number | string>;
};

export function mapEffectToShaderUniforms(effect: StackedEffect, timeUs: number): ShaderUniformMap {
  const params = validateEffectParams(effect.kind, effect.params);
  const intensity = clampIntensity(effect.intensity);
  const uniforms: Record<string, number | string> = { uIntensity: intensity, uTime: timeUs / 1_000_000 };
  for (const [key, value] of Object.entries(params)) {
    uniforms[`u_${key}`] = typeof value === 'boolean' ? (value ? 1 : 0) : value;
  }
  return { kind: effect.kind, shader: `dante_${effect.kind}`, uniforms };
}

export function buildEffectShaderProgram(effects: StackedEffect[], timeUs: number): ShaderUniformMap[] {
  return effects
    .filter((effect) => effect.enabled && clampIntensity(effect.intensity) > 0)
    .sort((a, b) => a.sortIndex - b.sortIndex)
    .map((effect) => mapEffectToShaderUniforms(effect, timeUs));
}
