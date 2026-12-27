export function highPassSample(sample: number, previousInput: number, previousOutput: number, cutoff = 0.08): number {
  return cutoff * (previousOutput + sample - previousInput);
}

export function noiseGateGain(rms: number, threshold: number, amount: number): number {
  const strength = Math.max(0, Math.min(1, amount));
  if (strength <= 0) return 1;
  if (rms >= threshold) return 1;
  const floor = 1 - strength * 0.92;
  const ratio = threshold <= 0 ? 0 : rms / threshold;
  return floor + (1 - floor) * Math.max(0, Math.min(1, ratio));
}

export function applyNoiseReduction(samples: Float32Array, amount: number, sampleRate = 48_000): Float32Array {
  const strength = Math.max(0, Math.min(1, amount));
  const output = new Float32Array(samples.length);
  if (strength <= 0) {
    output.set(samples);
    return output;
  }
  const cutoff = Math.min(0.35, 80 / Math.max(8_000, sampleRate) + strength * 0.12);
  let previousInput = 0;
  let previousOutput = 0;
  let envelope = 0;
  const threshold = 0.02 + (1 - strength) * 0.04;
  for (let index = 0; index < samples.length; index += 1) {
    const filtered = highPassSample(samples[index], previousInput, previousOutput, 1 - cutoff);
    previousInput = samples[index];
    previousOutput = filtered;
    envelope = envelope * 0.95 + Math.abs(filtered) * 0.05;
    const gated = filtered * noiseGateGain(envelope, threshold, strength);
    output[index] = gated * (1 - strength * 0.15) + filtered * (strength * 0.15);
  }
  return output;
}

export function noiseReductionFromJson(raw: string | null | undefined): number {
  try {
    const parsed = JSON.parse(raw || '{}') as { reduction?: number; amount?: number };
    const value = parsed.reduction ?? parsed.amount ?? 0;
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  } catch {
    return 0;
  }
}
