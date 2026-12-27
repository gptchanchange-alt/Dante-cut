export type VoiceFxId = 'pitch' | 'echo' | 'radio' | 'robot' | 'deep' | 'clarity' | 'vocal';

export type VoiceFxSettings = {
  pitch: number;
  echo: number;
  bass: number;
  mid: number;
  treble: number;
  compression: number;
  noiseReduction: number;
};

export const VOICE_FX: Record<VoiceFxId, { label: string; settings: VoiceFxSettings }> = {
  pitch: { label: 'Nada', settings: { pitch: 3, echo: 0, bass: 0, mid: 0, treble: 0.1, compression: 0.1, noiseReduction: 0 } },
  echo: { label: 'Gema', settings: { pitch: 0, echo: 0.45, bass: 0, mid: 0, treble: 0, compression: 0, noiseReduction: 0 } },
  radio: { label: 'Radio', settings: { pitch: 0, echo: 0.05, bass: -0.4, mid: 0.35, treble: -0.2, compression: 0.3, noiseReduction: 0.2 } },
  robot: { label: 'Robot', settings: { pitch: -2, echo: 0.15, bass: 0.1, mid: 0.2, treble: 0.25, compression: 0.4, noiseReduction: 0 } },
  deep: { label: 'Berat', settings: { pitch: -5, echo: 0, bass: 0.4, mid: -0.1, treble: -0.2, compression: 0.2, noiseReduction: 0 } },
  clarity: { label: 'Sempurnakan suara', settings: { pitch: 0, echo: 0, bass: -0.1, mid: 0.25, treble: 0.2, compression: 0.45, noiseReduction: 0.25 } },
  vocal: { label: 'Pisah suara', settings: { pitch: 0, echo: 0, bass: -0.35, mid: 0.4, treble: 0.05, compression: 0.2, noiseReduction: 0.15 } },
};
