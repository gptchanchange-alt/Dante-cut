export const BEAT_MARKER_LABEL = 'Ketukan';

export function isBeatMarker(label: string): boolean {
  return label === BEAT_MARKER_LABEL || label.toLowerCase() === 'beat' || label.toLowerCase() === 'ketukan';
}
