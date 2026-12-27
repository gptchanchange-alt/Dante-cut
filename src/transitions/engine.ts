export const TRANSITION_KINDS = [
  'fade',
  'dissolve',
  'cross-dissolve',
  'wipe',
  'slide',
  'slide-right',
  'slide-up',
  'slide-down',
  'zoom',
  'zoom-out',
  'blur',
  'spin',
  'flash',
  'blur-slide',
  'glitch',
  'push',
  'curtain',
  'circle',
  'diagonal',
  'film-burn',
  'fade-black',
  'gl-cube',
  'gl-doorway',
  'gl-crosswarp',
  'gl-ripple',
  'gl-swirl',
  'gl-bookflip',
  'gl-glitchmemories',
  'gl-pixelize',
  'gl-morph',
  'gl-wind',
  'gl-dreamyzoom',
  'gl-filmburn',
  'gl-crosszoom',
  'gl-polkadotscurtain',
  'gl-directionalwipe',
  'gl-windowslices',
  'gl-radialwipe',
  'gl-pinwheel',
  'gl-heartwipe',
  'gl-bowtie',
  'gl-gridflip',
  'gl-simplezoom',
  'gl-bounce',
  'gl-mosaic',
  'gl-kaleidoscope',
  'gl-swap',
  'gl-squeeze',
  'gl-fade',
  'gl-circleopen',
  'gl-clockwipe',
  'gl-waterdrop',
  'gl-defocusblur',
  'gl-directionalwarp',
  'gl-randomsquares',
  'gl-hexagonalize',
  'gl-windowblinds',
  'gl-rotatescalefade',
  'gl-colordistance',
  'gl-multiplyblend',
  'gl-doommelt',
  'gl-flyeye',
  'gl-colorphase',
  'gl-fadegrayscale',
  'gl-dreamy',
] as const;

export type TransitionKind = (typeof TRANSITION_KINDS)[number];

export type TransitionParams = {
  direction?: 'left' | 'right' | 'up' | 'down';
  softness?: number;
  intensity?: number;
};

export type TransitionSpec = {
  id: string;
  kind: TransitionKind;
  durationUs: number;
  fromClipId: string;
  toClipId: string;
  cutUs: number;
  params: TransitionParams;
};

export type TransitionEvaluation = {
  active: boolean;
  progress: number;
  outgoingOpacity: number;
  incomingOpacity: number;
  wipe: number;
  blur: number;
  zoom: number;
  spin: number;
  shader: string;
};

export const TRANSITION_PRESETS: Array<{ id: string; name: string; kind: TransitionKind; durationUs: number; params: TransitionParams }> = [
  { id: 'fade-fast', name: 'Fast fade', kind: 'fade', durationUs: 250_000, params: {} },
  { id: 'cross-1s', name: '1s cross dissolve', kind: 'cross-dissolve', durationUs: 1_000_000, params: {} },
  { id: 'wipe-left', name: 'Wipe left', kind: 'wipe', durationUs: 500_000, params: { direction: 'left', softness: 0.08 } },
];

export function isTransitionKind(value: string): value is TransitionKind {
  return (TRANSITION_KINDS as readonly string[]).includes(value);
}

export function validateTransition(spec: Pick<TransitionSpec, 'kind' | 'durationUs' | 'fromClipId' | 'toClipId'>): void {
  if (!isTransitionKind(spec.kind)) {
    throw new Error(`Unknown transition ${spec.kind}`);
  }
  if (spec.durationUs < 1) {
    throw new Error('Transition duration must be at least 1 microsecond');
  }
  if (!spec.fromClipId || !spec.toClipId || spec.fromClipId === spec.toClipId) {
    throw new Error('A transition needs two different clips');
  }
}

export function transitionWindow(spec: TransitionSpec): { startUs: number; endUs: number } {
  const half = spec.durationUs / 2;
  return { startUs: spec.cutUs - half, endUs: spec.cutUs + half };
}

export function validateTransitionOverlap(
  spec: TransitionSpec,
  fromClip: { start_us: number; duration_us: number },
  toClip: { start_us: number; duration_us: number }
): void {
  validateTransition(spec);
  const window = transitionWindow(spec);
  const fromEnd = fromClip.start_us + fromClip.duration_us;
  if (window.startUs < fromClip.start_us || spec.cutUs > fromEnd + 1) {
    throw new Error('Transition starts before the outgoing clip');
  }
  if (window.endUs > toClip.start_us + toClip.duration_us || spec.cutUs < toClip.start_us - 1) {
    throw new Error('Transition ends after the incoming clip');
  }
}

export function evaluateTransition(spec: TransitionSpec, playheadUs: number): TransitionEvaluation {
  const window = transitionWindow(spec);
  if (playheadUs < window.startUs || playheadUs > window.endUs) {
    return idleEvaluation(spec.kind);
  }
  const progress = Math.min(1, Math.max(0, (playheadUs - window.startUs) / Math.max(1, spec.durationUs)));
  const softness = spec.params.softness ?? 0.05;
  return {
    active: true,
    progress,
    outgoingOpacity: spec.kind === 'fade' ? 1 - progress : 1,
    incomingOpacity: spec.kind === 'fade' ? progress : progress,
    wipe: spec.kind === 'wipe' || spec.kind.startsWith('slide') || spec.kind === 'push' || spec.kind === 'curtain' || spec.kind === 'diagonal' ? progress : 0,
    blur: spec.kind === 'blur' || spec.kind === 'blur-slide' ? Math.sin(progress * Math.PI) * (spec.params.intensity ?? 1) : 0,
    zoom: spec.kind === 'zoom' ? 1 + progress * 0.35 : spec.kind === 'zoom-out' ? 1.35 - progress * 0.35 : 1,
    spin: spec.kind === 'spin' ? progress * 90 : 0,
    shader: `dante_transition_${spec.kind.replace('-', '_')}`,
    ...(softness ? {} : {}),
  };
}

export function interpolateTransitionParam(from: number, to: number, progress: number): number {
  return from + (to - from) * Math.min(1, Math.max(0, progress));
}

function idleEvaluation(kind: TransitionKind): TransitionEvaluation {
  return {
    active: false,
    progress: 0,
    outgoingOpacity: 1,
    incomingOpacity: 0,
    wipe: 0,
    blur: 0,
    zoom: 1,
    spin: 0,
    shader: `dante_transition_${kind.replace('-', '_')}`,
  };
}
