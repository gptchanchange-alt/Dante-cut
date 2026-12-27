export type SfxId = 'whoosh' | 'pop' | 'click' | 'riser' | 'boom' | 'ding';

export const SFX_LIBRARY: Array<{ id: SfxId; label: string }> = [
  { id: 'whoosh', label: 'Whoosh' },
  { id: 'pop', label: 'Pop' },
  { id: 'click', label: 'Klik' },
  { id: 'riser', label: 'Riser' },
  { id: 'boom', label: 'Boom' },
  { id: 'ding', label: 'Ding' },
];

export function synthesizeSfx(id: SfxId, sampleRate = 22050): Float32Array {
  const duration =
    id === 'click' ? 0.06 : id === 'pop' ? 0.12 : id === 'ding' ? 0.45 : id === 'boom' ? 0.55 : id === 'whoosh' ? 0.4 : 0.8;
  const count = Math.max(1, Math.round(duration * sampleRate));
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    const env = Math.exp(-t * (id === 'ding' ? 6 : id === 'click' ? 40 : 8));
    let sample = 0;
    if (id === 'whoosh') sample = (Math.random() * 2 - 1) * env * (0.3 + t);
    else if (id === 'pop') sample = Math.sin(2 * Math.PI * 180 * t) * env;
    else if (id === 'click') sample = (i < 8 ? 1 : -0.4) * env;
    else if (id === 'riser') sample = Math.sin(2 * Math.PI * (180 + t * 900) * t) * Math.min(1, t * 2);
    else if (id === 'boom') sample = Math.sin(2 * Math.PI * 55 * t) * env;
    else sample = Math.sin(2 * Math.PI * 880 * t) * env;
    samples[i] = Math.max(-1, Math.min(1, sample * 0.7));
  }
  return samples;
}

export function encodeWavPcm16(samples: Float32Array, sampleRate = 22050): Uint8Array {
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < samples.length; i += 1) {
    const clipped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clipped * 32767), true);
  }
  return new Uint8Array(buffer);
}

function writeString(view: DataView, offset: number, value: string) {
  for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
}
