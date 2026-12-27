export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  return 20 * Math.log10(Math.max(gain, 1e-9));
}

export function applyGain(sample: number, gainDb: number, volume: number): number {
  return sample * dbToGain(gainDb) * volume;
}

export function panGains(pan: number): { left: number; right: number } {
  const clamped = Math.min(1, Math.max(-1, pan));
  const angle = ((clamped + 1) * Math.PI) / 4;
  return { left: Math.cos(angle), right: Math.sin(angle) };
}

export function stereoToMono(left: number, right: number): number {
  return (left + right) * 0.5;
}

export function fadeEnvelope(timeUs: number, durationUs: number, fadeInUs: number, fadeOutUs: number): number {
  let gain = 1;
  if (fadeInUs > 0 && timeUs < fadeInUs) {
    gain *= timeUs / fadeInUs;
  }
  const remaining = durationUs - timeUs;
  if (fadeOutUs > 0 && remaining < fadeOutUs) {
    gain *= Math.max(0, remaining / fadeOutUs);
  }
  return Math.min(1, Math.max(0, gain));
}

export function crossfadeGains(overlapUs: number, crossfadeUs: number): { outgoing: number; incoming: number } {
  if (crossfadeUs <= 0) {
    return { outgoing: 1, incoming: 1 };
  }
  const t = Math.min(1, Math.max(0, overlapUs / crossfadeUs));
  return { outgoing: Math.cos((t * Math.PI) / 2), incoming: Math.sin((t * Math.PI) / 2) };
}

export function peakAndRms(samples: number[]): { peak: number; rms: number } {
  if (samples.length === 0) {
    return { peak: 0, rms: 0 };
  }
  let peak = 0;
  let sum = 0;
  for (const sample of samples) {
    const abs = Math.abs(sample);
    peak = Math.max(peak, abs);
    sum += sample * sample;
  }
  return { peak, rms: Math.sqrt(sum / samples.length) };
}

export function normalizationGain(samples: number[], targetPeak = 0.89): number {
  const { peak } = peakAndRms(samples);
  if (peak <= 0) {
    return 1;
  }
  return targetPeak / peak;
}

export function compressSample(sample: number, thresholdDb: number, ratio: number): number {
  const abs = Math.abs(sample);
  const db = gainToDb(abs);
  if (db <= thresholdDb) {
    return sample;
  }
  const compressedDb = thresholdDb + (db - thresholdDb) / Math.max(1, ratio);
  const gain = dbToGain(compressedDb - db);
  return sample * gain;
}

export function limitSample(sample: number, ceilingDb: number): number {
  const ceiling = dbToGain(ceilingDb);
  return Math.min(ceiling, Math.max(-ceiling, sample));
}

export function noiseGate(sample: number, gateDb: number): number {
  return gainToDb(Math.abs(sample)) < gateDb ? 0 : sample;
}

export function eqBandGain(sample: number, bandDb: number): number {
  return sample * dbToGain(bandDb);
}

export function duckGain(params: {
  enabled: boolean;
  triggerActive: boolean;
  targetDb: number;
  elapsedUs: number;
  attackMs: number;
  releaseMs: number;
  releasing: boolean;
}): number {
  if (!params.enabled) {
    return 1;
  }
  const target = dbToGain(params.targetDb);
  if (params.triggerActive) {
    const attackUs = Math.max(1, params.attackMs * 1000);
    const t = Math.min(1, params.elapsedUs / attackUs);
    return 1 + (target - 1) * t;
  }
  if (params.releasing) {
    const releaseUs = Math.max(1, params.releaseMs * 1000);
    const t = Math.min(1, params.elapsedUs / releaseUs);
    return target + (1 - target) * t;
  }
  return 1;
}

export function mixTracks(
  tracks: Array<{ samples: number[]; gainDb: number; muted: boolean; solo: boolean }>
): number[] {
  const anySolo = tracks.some((track) => track.solo);
  const length = tracks.reduce((max, track) => Math.max(max, track.samples.length), 0);
  const mixed = new Array<number>(length).fill(0);
  for (const track of tracks) {
    if (track.muted || (anySolo && !track.solo)) {
      continue;
    }
    const gain = dbToGain(track.gainDb);
    for (let i = 0; i < track.samples.length; i += 1) {
      mixed[i] += track.samples[i] * gain;
    }
  }
  return mixed.map((sample) => Math.min(1, Math.max(-1, sample)));
}

export function waveformPeaks(samples: number[], buckets: number): number[] {
  if (buckets <= 0) {
    return [];
  }
  const peaks = new Array<number>(buckets).fill(0);
  if (samples.length === 0) {
    return peaks;
  }
  const size = samples.length / buckets;
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const start = Math.floor(bucket * size);
    const end = Math.min(samples.length, Math.floor((bucket + 1) * size));
    let peak = 0;
    for (let i = start; i < end; i += 1) {
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    peaks[bucket] = peak;
  }
  return peaks;
}
