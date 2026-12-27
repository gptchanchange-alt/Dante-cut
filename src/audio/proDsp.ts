import { dbToGain, gainToDb } from './dsp';

export type EqBandType = 'lowcut' | 'lowshelf' | 'bell' | 'highshelf' | 'highcut';

export type EqBand = {
  type: EqBandType;
  freq: number;
  gainDb: number;
  q: number;
};

export type CompressorState = {
  envelope: number;
};

export function envelopeCoeff(timeSec: number, sampleRate: number): number {
  return Math.exp(-1 / Math.max(1e-6, timeSec * sampleRate));
}

export function compressEnvelope(
  sample: number,
  state: CompressorState,
  params: { thresholdDb: number; ratio: number; attackSec: number; releaseSec: number; kneeDb: number; makeupDb: number; sampleRate: number }
): number {
  const detector = Math.abs(sample);
  const attack = envelopeCoeff(params.attackSec, params.sampleRate);
  const release = envelopeCoeff(params.releaseSec, params.sampleRate);
  if (detector > state.envelope) {
    state.envelope = attack * state.envelope + (1 - attack) * detector;
  } else {
    state.envelope = release * state.envelope + (1 - release) * detector;
  }
  const envDb = gainToDb(state.envelope);
  const halfKnee = params.kneeDb / 2;
  let gainDb = 0;
  if (envDb > params.thresholdDb + halfKnee) {
    gainDb = params.thresholdDb + (envDb - params.thresholdDb) / Math.max(1, params.ratio) - envDb;
  } else if (envDb > params.thresholdDb - halfKnee && params.kneeDb > 0) {
    const x = envDb - params.thresholdDb + halfKnee;
    gainDb = ((1 / Math.max(1, params.ratio) - 1) * x * x) / (2 * params.kneeDb);
  }
  return sample * dbToGain(gainDb + params.makeupDb);
}

export function limitLookahead(samples: number[], ceilingDb: number, lookahead: number, releaseSec: number, sampleRate: number): number[] {
  const ceiling = dbToGain(ceilingDb);
  const delay = Math.max(1, lookahead);
  const release = envelopeCoeff(releaseSec, sampleRate);
  const out = new Array<number>(samples.length).fill(0);
  let gain = 1;
  for (let i = 0; i < samples.length; i += 1) {
    let peak = 0;
    for (let j = 0; j < delay && i + j < samples.length; j += 1) {
      peak = Math.max(peak, Math.abs(samples[i + j]));
    }
    const needed = peak > ceiling ? ceiling / peak : 1;
    if (needed < gain) gain = needed;
    else gain = release * gain + (1 - release) * needed;
    const delayed = i >= delay ? samples[i - delay] : 0;
    out[i] = Math.max(-ceiling, Math.min(ceiling, delayed * gain));
  }
  return out;
}

export function gateSample(
  sample: number,
  state: { gain: number; hold: number },
  params: { thresholdDb: number; hysteresisDb: number; attackSec: number; holdSec: number; releaseSec: number; sampleRate: number }
): number {
  const db = gainToDb(Math.abs(sample));
  const open = state.gain > 0.5;
  const threshold = open ? params.thresholdDb - params.hysteresisDb : params.thresholdDb;
  if (db >= threshold) {
    state.hold = params.holdSec;
    const attack = envelopeCoeff(params.attackSec, params.sampleRate);
    state.gain = attack * state.gain + (1 - attack) * 1;
  } else if (state.hold > 0) {
    state.hold -= 1 / params.sampleRate;
  } else {
    const release = envelopeCoeff(params.releaseSec, params.sampleRate);
    state.gain = release * state.gain;
  }
  return sample * state.gain;
}

export function duckingCurve(voiceEnvelope: number[], params: { threshold: number; targetDb: number; attackMs: number; releaseMs: number; stepMs: number }): number[] {
  const target = dbToGain(params.targetDb);
  const attackSteps = Math.max(1, params.attackMs / params.stepMs);
  const releaseSteps = Math.max(1, params.releaseMs / params.stepMs);
  const curve: number[] = [];
  let gain = 1;
  let active = false;
  let elapsed = 0;
  for (const value of voiceEnvelope) {
    const nextActive = value >= params.threshold;
    if (nextActive !== active) {
      active = nextActive;
      elapsed = 0;
    }
    elapsed += 1;
    if (active) {
      const t = Math.min(1, elapsed / attackSteps);
      gain = 1 + (target - 1) * t;
    } else {
      const t = Math.min(1, elapsed / releaseSteps);
      gain = target + (1 - target) * t;
    }
    curve.push(gain);
  }
  return curve;
}

export function loudnessNormalizeGain(samples: number[], targetRms = 0.1): number {
  if (samples.length === 0) return 1;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  const rms = Math.sqrt(sum / samples.length);
  if (rms <= 1e-9) return 1;
  return targetRms / rms;
}

export function defaultParametricBands(legacyEq: number[]): EqBand[] {
  const centers = [80, 250, 1000, 4000, 12000];
  return [
    { type: 'lowcut', freq: 40, gainDb: 0, q: 0.7 },
    ...centers.map((freq, index) => ({ type: 'bell' as const, freq, gainDb: legacyEq[index] ?? 0, q: 1 })),
    { type: 'highshelf', freq: 10000, gainDb: 0, q: 0.7 },
  ];
}
