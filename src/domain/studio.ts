import { DEFAULT_COLOR_GRADE, ColorGrade, clampGrade } from '../color/grade';
import { DEFAULT_CURVES, RgbCurves } from '../color/curves';
import { DEFAULT_HSL, HslGrade } from '../color/hsl';
import { ColorManagementState, DEFAULT_COLOR_MANAGEMENT } from '../color/management';
import { DEFAULT_WHEELS, ColorWheels } from '../color/wheels';
import { ShaderUniformMap } from '../effects/catalog';
import { SpeedCurvePoint, normalizeSpeedCurve } from '../speed/curve';
import { BackgroundRemovalState, DEFAULT_BACKGROUND_REMOVAL, backgroundRemovalPayload } from '../background/cutout';
import { clipNeedsSlowMotion, frameBlendAmount } from '../speed/frameBlend';
import { StickerState } from '../stickers/catalog';
import { TransitionEvaluation } from '../transitions/engine';

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'soft-light'
  | 'hard-light'
  | 'color-dodge'
  | 'color-burn'
  | 'add'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'luminosity';
export type MaskKind = 'none' | 'rectangle' | 'circle' | 'linear' | 'mirror';
export type StabilizeStrength = 'off' | 'standar' | 'maksimal';
export type TextAnimation =
  | 'none'
  | 'fade'
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'pop'
  | 'typewriter'
  | 'ketik'
  | 'pantul'
  | 'geser-naik'
  | 'zoom-masuk'
  | 'pudar-halus'
  | 'kilau'
  | 'gelombang';

export const TEXT_ANIMATION_PRESETS: Array<{ id: TextAnimation; name: string }> = [
  { id: 'ketik', name: 'Ketik' },
  { id: 'pantul', name: 'Pantul' },
  { id: 'geser-naik', name: 'Geser Naik' },
  { id: 'zoom-masuk', name: 'Zoom Masuk' },
  { id: 'pudar-halus', name: 'Pudar Halus' },
  { id: 'kilau', name: 'Kilau' },
  { id: 'gelombang', name: 'Gelombang' },
];

export type CropRect = { x: number; y: number; w: number; h: number };

export type MaskState = {
  kind: MaskKind;
  x: number;
  y: number;
  w: number;
  h: number;
  feather: number;
  invert: boolean;
  rotation: number;
};

export type ChromaState = {
  enabled: boolean;
  color: string;
  similarity: number;
  smoothness: number;
  spill: number;
  feather?: number;
  choke?: number;
  showMatte?: boolean;
};

export type BorderState = {
  width: number;
  color: string;
  radius: number;
};

export type ShadowState = {
  offsetX: number;
  offsetY: number;
  blur: number;
  color: string;
  opacity: number;
};

export type ClipStudioState = {
  crop: CropRect;
  rotation: number;
  fineAngle: number;
  flipH: boolean;
  flipV: boolean;
  posX: number;
  posY: number;
  scaleX: number;
  scaleY: number;
  reverse: boolean;
  freeze: boolean;
  freezeFramePath: string | null;
  blendMode: BlendMode;
  stabilize: StabilizeStrength;
  audioDetached: boolean;
  pip: boolean;
  adjustmentLayer: boolean;
  mask: MaskState;
  chroma: ChromaState;
  border: BorderState;
  shadow: ShadowState;
  colorGrade: ColorGrade;
  hsl: HslGrade;
  wheels: ColorWheels;
  curves: RgbCurves;
  lutPath: string | null;
  lutIntensity: number;
  beforeAfter: boolean;
  beforeAfterSplit: number;
  speedCurve: SpeedCurvePoint[] | null;
  sticker: StickerState | null;
  backgroundRemoval: BackgroundRemovalState;
  frameBlend: boolean;
  retouch: number;
  motionBlur: number;
  relight: number;
  qualityEnhance: number;
  qualityDenoise: number;
  qualityDeflicker: number;
  qualitySuperRes: boolean;
  opticalFlow: boolean;
};

export const DEFAULT_CLIP_STUDIO: ClipStudioState = {
  crop: { x: 0, y: 0, w: 1, h: 1 },
  rotation: 0,
  fineAngle: 0,
  flipH: false,
  flipV: false,
  posX: 0.5,
  posY: 0.5,
  scaleX: 1,
  scaleY: 1,
  reverse: false,
  freeze: false,
  freezeFramePath: null,
  blendMode: 'normal',
  stabilize: 'off',
  audioDetached: false,
  pip: false,
  adjustmentLayer: false,
  mask: { kind: 'none', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0, invert: false, rotation: 0 },
  chroma: { enabled: false, color: '#00FF00', similarity: 0.4, smoothness: 0.1, spill: 0.1, feather: 0, choke: 0, showMatte: false },
  border: { width: 0, color: '#FFFFFF', radius: 0 },
  shadow: { offsetX: 0, offsetY: 0, blur: 0, color: '#000000', opacity: 0 },
  colorGrade: { ...DEFAULT_COLOR_GRADE },
  hsl: { ...DEFAULT_HSL },
  wheels: {
    lift: { ...DEFAULT_WHEELS.lift },
    gamma: { ...DEFAULT_WHEELS.gamma },
    gain: { ...DEFAULT_WHEELS.gain },
  },
  curves: {
    r: [...DEFAULT_CURVES.r],
    g: [...DEFAULT_CURVES.g],
    b: [...DEFAULT_CURVES.b],
    master: [...DEFAULT_CURVES.master],
  },
  lutPath: null,
  lutIntensity: 1,
  beforeAfter: false,
  beforeAfterSplit: 0.5,
  speedCurve: null,
  sticker: null,
  backgroundRemoval: { ...DEFAULT_BACKGROUND_REMOVAL },
  frameBlend: true,
  retouch: 0,
  motionBlur: 0,
  relight: 0,
  qualityEnhance: 0,
  qualityDenoise: 0,
  qualityDeflicker: 0,
  qualitySuperRes: false,
  opticalFlow: false,
};

export function parseStudioJson(raw: string | null | undefined): ClipStudioState {
  if (!raw) {
    return cloneStudio(DEFAULT_CLIP_STUDIO);
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ClipStudioState>;
    return {
      ...cloneStudio(DEFAULT_CLIP_STUDIO),
      ...parsed,
      crop: { ...DEFAULT_CLIP_STUDIO.crop, ...(parsed.crop ?? {}) },
      mask: { ...DEFAULT_CLIP_STUDIO.mask, ...(parsed.mask ?? {}), rotation: parsed.mask?.rotation ?? 0 },
      stabilize: parsed.stabilize === 'standar' || parsed.stabilize === 'maksimal' ? parsed.stabilize : 'off',
      audioDetached: Boolean(parsed.audioDetached),
      chroma: {
        ...DEFAULT_CLIP_STUDIO.chroma,
        ...(parsed.chroma ?? {}),
        feather: parsed.chroma?.feather ?? 0,
        choke: parsed.chroma?.choke ?? 0,
        showMatte: Boolean(parsed.chroma?.showMatte),
      },
      border: { ...DEFAULT_CLIP_STUDIO.border, ...(parsed.border ?? {}) },
      shadow: { ...DEFAULT_CLIP_STUDIO.shadow, ...(parsed.shadow ?? {}) },
      colorGrade: clampGrade({ ...DEFAULT_COLOR_GRADE, ...(parsed.colorGrade ?? {}) }),
      hsl: mergeHsl(parsed.hsl),
      wheels: {
        lift: { ...DEFAULT_WHEELS.lift, ...(parsed.wheels?.lift ?? {}) },
        gamma: { ...DEFAULT_WHEELS.gamma, ...(parsed.wheels?.gamma ?? {}) },
        gain: { ...DEFAULT_WHEELS.gain, ...(parsed.wheels?.gain ?? {}) },
      },
      curves: {
        r: parsed.curves?.r ?? [...DEFAULT_CURVES.r],
        g: parsed.curves?.g ?? [...DEFAULT_CURVES.g],
        b: parsed.curves?.b ?? [...DEFAULT_CURVES.b],
        master: parsed.curves?.master ?? [...DEFAULT_CURVES.master],
      },
      speedCurve: parsed.speedCurve ? normalizeSpeedCurve(parsed.speedCurve) : null,
      sticker: parsed.sticker
        ? {
            id: parsed.sticker.id as StickerState['id'],
            x: parsed.sticker.x ?? 0.5,
            y: parsed.sticker.y ?? 0.5,
            scale: parsed.sticker.scale ?? 1,
            rotation: parsed.sticker.rotation ?? 0,
          }
        : null,
      backgroundRemoval: { ...DEFAULT_BACKGROUND_REMOVAL, ...(parsed.backgroundRemoval ?? {}) },
      frameBlend: parsed.frameBlend !== false,
      retouch: clampUnit(parsed.retouch),
      motionBlur: clampUnit(parsed.motionBlur),
      relight: clampUnit(parsed.relight),
      qualityEnhance: clampUnit(parsed.qualityEnhance),
      qualityDenoise: clampUnit(parsed.qualityDenoise),
      qualityDeflicker: clampUnit(parsed.qualityDeflicker),
      qualitySuperRes: Boolean(parsed.qualitySuperRes),
      opticalFlow: Boolean(parsed.opticalFlow),
    };
  } catch {
    return parseStudioJson(null);
  }
}

export function serializeStudio(state: ClipStudioState): string {
  return JSON.stringify(state);
}

export function clampSpeed(speed: number): number {
  return Math.min(8, Math.max(0.25, speed));
}

export function snapRotation(degrees: number): number {
  const snapped = Math.round(degrees / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

export function totalRotation(state: ClipStudioState): number {
  return state.rotation + state.fineAngle;
}

export function clampOpacity(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function clampUnit(value: unknown): number {
  const numeric = typeof value === 'number' ? value : 0;
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(1, Math.max(0, numeric));
}

export function clampCrop(crop: CropRect): CropRect {
  const w = Math.min(1, Math.max(0.01, crop.w));
  const h = Math.min(1, Math.max(0.01, crop.h));
  return {
    x: Math.min(1 - w, Math.max(0, crop.x)),
    y: Math.min(1 - h, Math.max(0, crop.y)),
    w,
    h,
  };
}

export function videoEffectsPayload(
  state: ClipStudioState,
  opacity: number,
  extras?: {
    effects?: ShaderUniformMap[];
    transition?: (TransitionEvaluation & { kind?: string; params?: { direction?: string } }) | null;
    colorManagement?: ColorManagementState;
    curveLut?: number[];
    speed?: number;
    positionKeyframes?: Array<{ timeUs: number; x: number; y: number }>;
  }
): string {
  const skipGrade = state.beforeAfter;
  const speed = extras?.speed ?? 1;
  const blendEnabled = state.frameBlend && clipNeedsSlowMotion(speed, state.speedCurve);
  const minSpeed = Math.min(speed, ...(state.speedCurve?.map((point) => point.speed) ?? [speed]));
  return JSON.stringify({
    crop: clampCrop(state.crop),
    rotation: state.rotation,
    fineAngle: state.fineAngle,
    flipH: state.flipH,
    flipV: state.flipV,
    scaleX: state.scaleX,
    scaleY: state.scaleY,
    posX: state.posX,
    posY: state.posY,
    positionKeyframes: extras?.positionKeyframes ?? [],
    opacity: clampOpacity(opacity),
    chroma: state.chroma,
    backgroundRemoval: backgroundRemovalPayload(state.backgroundRemoval),
    frameBlendEnabled: blendEnabled,
    frameBlendAmount: frameBlendAmount(minSpeed, blendEnabled),
    mask: state.mask,
    reverse: state.reverse,
    blendMode: state.blendMode,
    stabilize: state.stabilize,
    effects: extras?.effects ?? [],
    colorGrade: skipGrade
      ? DEFAULT_COLOR_GRADE
      : {
          ...state.colorGrade,
          brightness: Math.min(1, state.colorGrade.brightness + state.relight * 0.18 + state.qualityEnhance * 0.08),
          contrast: Math.min(1, state.colorGrade.contrast + state.qualityEnhance * 0.1 + (state.qualitySuperRes ? 0.06 : 0)),
          saturation: Math.min(1, state.colorGrade.saturation + state.retouch * 0.08),
        },
    retouch: state.retouch,
    motionBlur: state.motionBlur,
    relight: state.relight,
    qualityEnhance: state.qualityEnhance,
    qualityDenoise: state.qualityDenoise,
    qualityDeflicker: state.qualityDeflicker,
    qualitySuperRes: state.qualitySuperRes,
    opticalFlow: state.opticalFlow,
    hsl: skipGrade ? DEFAULT_HSL : state.hsl,
    wheels: skipGrade ? DEFAULT_WHEELS : state.wheels,
    curveLut: skipGrade ? [] : extras?.curveLut ?? [],
    lutPath: skipGrade ? null : state.lutPath,
    lutIntensity: skipGrade ? 0 : state.lutIntensity,
    beforeAfterSplit: state.beforeAfter ? state.beforeAfterSplit : 0,
    transition: extras?.transition ?? null,
    colorManagement: extras?.colorManagement ?? DEFAULT_COLOR_MANAGEMENT,
    hdr: false,
  });
}

function cloneStudio(state: ClipStudioState): ClipStudioState {
  return {
    ...state,
    crop: { ...state.crop },
    mask: { ...state.mask },
    chroma: { ...state.chroma },
    border: { ...state.border },
    shadow: { ...state.shadow },
    colorGrade: { ...state.colorGrade },
    hsl: mergeHsl(state.hsl),
    wheels: {
      lift: { ...state.wheels.lift },
      gamma: { ...state.wheels.gamma },
      gain: { ...state.wheels.gain },
    },
    curves: {
      r: [...state.curves.r],
      g: [...state.curves.g],
      b: [...state.curves.b],
      master: [...state.curves.master],
    },
    speedCurve: state.speedCurve ? state.speedCurve.map((point) => ({ ...point })) : null,
    sticker: state.sticker ? { ...state.sticker } : null,
    backgroundRemoval: { ...DEFAULT_BACKGROUND_REMOVAL, ...(state.backgroundRemoval ?? {}) },
    frameBlend: state.frameBlend !== false,
  };
}

function mergeHsl(partial?: Partial<HslGrade> | HslGrade): HslGrade {
  const next = { ...DEFAULT_HSL };
  if (!partial) return next;
  for (const key of Object.keys(DEFAULT_HSL) as Array<keyof HslGrade>) {
    next[key] = { ...DEFAULT_HSL[key], ...(partial[key] ?? {}) };
  }
  return next;
}
