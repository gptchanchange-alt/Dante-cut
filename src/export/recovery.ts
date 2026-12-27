export const RESTART_POLICY = 'restart-from-beginning' as const;
export const SEGMENT_RESUME_POLICY = 'resume-completed-segments' as const;

export type ExportFailure = {
  code: string;
  message: string;
  restartPolicy: typeof RESTART_POLICY;
  retryable: boolean;
};

export function classifyExportError(error: unknown): ExportFailure {
  const message = error instanceof Error ? error.message : String(error);
  if (/ENOSPC|No space|Not enough storage|STORAGE_FULL/i.test(message)) {
    return { code: 'STORAGE_FULL', message, restartPolicy: RESTART_POLICY, retryable: true };
  }
  if (/cancel/i.test(message)) {
    return { code: 'CANCELLED', message, restartPolicy: RESTART_POLICY, retryable: true };
  }
  if (/codec|encoder|MediaCodec/i.test(message)) {
    return { code: 'ENCODER', message, restartPolicy: RESTART_POLICY, retryable: true };
  }
  return { code: 'EXPORT_FAILED', message, restartPolicy: RESTART_POLICY, retryable: true };
}

export function recoveryMessage(failure: ExportFailure): string {
  return `${failure.message}. Jika segmen sudah tersimpan, Dante Cut memulihkan bagian yang selesai. Jika tidak, ekspor diulang dari awal. Data proyek tetap aman.`;
}
