/**
 * @jest-environment node
 */

import { selectionKind, toolsForSelection } from '../toolbar';

describe('contextual editor toolbar', () => {
  it('shows the default consumer tools when nothing is selected', () => {
    expect(toolsForSelection('none').map((tool) => tool.label)).toEqual([
      'Edit',
      'Audio',
      'Teks',
      'Efek',
      'Filter & Warna',
      'Overlay / Stiker',
      'Rasio',
    ]);
  });

  it('switches tools for video, audio, and text clips', () => {
    expect(selectionKind({ id: 'c1' } as never, 'video')).toBe('video');
    expect(selectionKind({ id: 'c1' } as never, 'image')).toBe('video');
    expect(selectionKind({ id: 'c1' } as never, 'audio')).toBe('audio');
    expect(selectionKind({ id: 'c1' } as never, 'text')).toBe('text');
    expect(toolsForSelection('video').map((tool) => tool.label)).toContain('Bagi');
    expect(toolsForSelection('video').map((tool) => tool.label)).toContain('Pangkas');
    expect(toolsForSelection('video').map((tool) => tool.label)).toContain('Hapus Latar');
    expect(toolsForSelection('video').map((tool) => tool.label)).toContain('Buat Proxy');
    expect(toolsForSelection('video').map((tool) => tool.label)).toContain('Pelacakan Objek');
    expect(toolsForSelection('audio').map((tool) => tool.label)).toEqual([
      'Bagi',
      'Volume',
      'Fade',
      'Efek Suara',
      'Kecepatan',
      'Duplikat',
      'Hapus',
    ]);
    expect(toolsForSelection('text').map((tool) => tool.label)).toContain('Edit Teks');
  });
});
