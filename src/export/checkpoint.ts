export const SEGMENT_RESUME_POLICY = 'resume-completed-segments' as const;

export type ExportCheckpointState = {
  status: 'queued' | 'running' | 'segments-complete' | 'completed' | 'failed' | 'cancelled';
  outputPath: string;
  totalSegments: number;
  completedSegments: Array<{ index: number; path: string }>;
  message: string;
};

export function createCheckpoint(outputPath: string, totalSegments: number): ExportCheckpointState {
  return {
    status: 'queued',
    outputPath,
    totalSegments,
    completedSegments: [],
    message: 'Ekspor mengantri. Progres segmen akan disimpan di perangkat.',
  };
}

export function markSegmentComplete(state: ExportCheckpointState, index: number, path: string): ExportCheckpointState {
  const completed = state.completedSegments.some((item) => item.index === index)
    ? state.completedSegments
    : [...state.completedSegments, { index, path }];
  const done = completed.length >= state.totalSegments && state.totalSegments > 0;
  return {
    ...state,
    completedSegments: completed.sort((a, b) => a.index - b.index),
    status: done ? 'segments-complete' : 'running',
    message: done
      ? 'Semua segmen ekspor selesai. Menggabungkan hasil akhir.'
      : `Segmen ${completed.length} dari ${state.totalSegments} selesai. Ekspor dapat dilanjutkan jika terputus.`,
  };
}

export function remainingSegmentIndexes(state: ExportCheckpointState): number[] {
  const done = new Set(state.completedSegments.map((item) => item.index));
  return Array.from({ length: state.totalSegments }, (_, index) => index).filter((index) => !done.has(index));
}

export function recoveryStatusMessage(state: ExportCheckpointState | null): string {
  if (!state) return 'Tidak ada checkpoint ekspor. Ekspor akan dimulai dari awal.';
  if (state.status === 'completed') return 'Ekspor sebelumnya sudah selesai.';
  if (state.completedSegments.length > 0) {
    return `Ditemukan ${state.completedSegments.length} segmen selesai. Dante Cut dapat memulihkan ekspor tanpa mengulang bagian yang sudah jadi.`;
  }
  return state.message;
}
