export type SpeechSegment = {
  startUs: number;
  endUs: number;
  energy?: number;
  content?: string;
};

export function detectSpeechFromPeaks(
  peaks: number[],
  durationUs: number,
  threshold = 0.18,
  minSpeechUs = 280_000
): SpeechSegment[] {
  if (peaks.length === 0 || durationUs <= 0) return [];
  const bucketUs = durationUs / peaks.length;
  const segments: SpeechSegment[] = [];
  let start = -1;
  peaks.forEach((peak, index) => {
    const voiced = peak >= threshold;
    if (voiced && start < 0) start = index;
    if ((!voiced || index === peaks.length - 1) && start >= 0) {
      const endIndex = voiced && index === peaks.length - 1 ? index + 1 : index;
      const startUs = Math.round(start * bucketUs);
      const endUs = Math.round(endIndex * bucketUs);
      if (endUs - startUs >= minSpeechUs) {
        segments.push({ startUs, endUs, energy: peak, content: '' });
      }
      start = -1;
    }
  });
  return segments;
}

export function vadCuesFromNative(raw: string): SpeechSegment[] {
  const parsed = JSON.parse(raw) as { segments?: SpeechSegment[]; cues?: SpeechSegment[] };
  return parsed.segments ?? parsed.cues ?? [];
}

export const ASR_HONESTY = {
  engine: 'vosk+whisper',
  bundledIndonesianModel: false,
  bundledWhisperWeights: false,
  vadAvailable: true,
  importModel: true,
  recommendedEnglishZip: 'vosk-model-small-en-us-0.15.zip',
  recommendedEnglishSize: '39 MB',
  recommendedWhisper: 'whisper-tiny-id / ggml .bin atau sherpa-onnx .onnx',
  officialModelList: 'alphacephei.com/vosk/models',
  message:
    'Mesin subtitle offline lokal terpasang (Vosk + impor Whisper/sherpa-onnx). Bobot bahasa Indonesia tidak dibundel di APK agar ukuran tetap di bawah ~120 MB. Impor model lokal sekali, lalu transkripsi berjalan di perangkat. Potong hening memakai VAD 16 kHz tanpa unduhan.',
  guide: [
    'Bobot Whisper bahasa Indonesia tidak dibundel. Impor berkas ggml .bin, ONNX sherpa-onnx, atau zip Vosk dari penyimpanan perangkat.',
    'Untuk uji transkripsi bahasa Inggris, impor vosk-model-small-en-us-0.15.zip (~39 MB) yang sudah ada di perangkat.',
    'Model Whisper/sherpa-onnx yang diimpor disimpan di folder aplikasi dan dipakai ulang tanpa jaringan.',
    'Tanpa model, Subtitle Otomatis hanya membuat blok VAD berwaktu. Teks tidak dikarang.',
  ],
} as const;
