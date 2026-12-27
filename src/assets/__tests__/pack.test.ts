/**
 * @jest-environment node
 */

import fs from 'node:fs';
import path from 'node:path';

import { BUNDLED_LUTS } from '../../color/luts';
import { BUNDLED_FONTS } from '../../fonts/catalog';
import { STICKERS } from '../../stickers/catalog';
import { OFFLINE_TEMPLATES, TEMPLATE_CATEGORIES } from '../../templates/catalog';
import { TRANSITION_KINDS } from '../../transitions/engine';

const ROOT = path.join(__dirname, '../../..');

describe('commercial offline asset pack', () => {
  it('ships 24 templates, 10 OFL fonts, 16+ transitions, 12 LUTs, and 24 stickers', () => {
    expect(OFFLINE_TEMPLATES).toHaveLength(24);
    expect(TEMPLATE_CATEGORIES).toHaveLength(8);
    expect(BUNDLED_FONTS.length).toBeGreaterThanOrEqual(10);
    expect(TRANSITION_KINDS.length).toBeGreaterThanOrEqual(16);
    expect(BUNDLED_LUTS).toHaveLength(12);
    expect(STICKERS.length).toBeGreaterThanOrEqual(24);
    for (const font of BUNDLED_FONTS) {
      expect(fs.existsSync(path.join(ROOT, 'assets/fonts', font.file))).toBe(true);
      expect(font.license).toBe('OFL-1.1');
    }
    for (const lut of BUNDLED_LUTS) {
      const cube = fs.readFileSync(path.join(ROOT, 'assets/luts', lut.file), 'utf8');
      expect(cube).toContain('LUT_3D_SIZE 17');
      expect(cube).toContain(lut.name);
    }
  });
});
