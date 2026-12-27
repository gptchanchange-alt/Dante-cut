/**
 * @jest-environment node
 */

import { consumerExportError, formatDate, formatDateTime, formatDuration, formatFileSize, formatResolutionBadge } from '../format';

describe('Indonesian consumer formatters', () => {
  it('formats durations as MM:SS or HH:MM:SS without microseconds', () => {
    expect(formatDuration(63_000_000)).toBe('01:03');
    expect(formatDuration(4_000_000)).toBe('00:04');
    expect(formatDuration(3_661_000_000)).toBe('01:01:01');
    expect(formatDuration(636_666_666)).toBe('10:37');
    expect(formatDuration(63_000_000)).not.toMatch(/μs|ms/);
    expect(formatDuration(Number.NaN)).toBe('00:00');
  });

  it('formats file sizes with KB, MB, and GB', () => {
    expect(formatFileSize(12_122_107)).toBe('12,1 MB');
    expect(formatFileSize(256_000_000)).toBe('256 MB');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(12_122_107)).not.toMatch(/bytes/);
  });

  it('formats dates in Indonesian without ISO strings', () => {
    const iso = '2026-12-26T15:03:05.048Z';
    const date = formatDate(iso);
    const stamp = formatDateTime(iso);
    expect(date).toMatch(/26 Des 2026|27 Des 2026/);
    expect(stamp).not.toContain('T');
    expect(stamp).not.toContain('Z');
    expect(formatResolutionBadge(1920, 1080, 30)).toBe('1080p • 30fps');
  });

  it('turns export failures into Indonesian recovery copy', () => {
    expect(consumerExportError('Not enough storage: need 10 bytes')).toMatch(/Penyimpanan/);
    expect(consumerExportError('Export cancelled')).toMatch(/dibatalkan/);
    expect(consumerExportError('encoder failed')).toMatch(/encode/);
  });
});
