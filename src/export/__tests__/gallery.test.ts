/**
 * @jest-environment node
 */

import { GALLERY_MIME_TYPE, GALLERY_RELATIVE_PATH, galleryDisplayName, galleryRelativePath, QUALITY_BITRATES } from '../gallery';

describe('MediaStore gallery export path', () => {
  it('targets Movies/DanteCut MP4 files', () => {
    expect(GALLERY_RELATIVE_PATH).toBe('Movies/DanteCut');
    expect(galleryRelativePath()).toBe('Movies/DanteCut/');
    expect(GALLERY_MIME_TYPE).toBe('video/mp4');
    expect(galleryDisplayName('Liburan Bali', 1700000000000)).toBe('Liburan Bali-1700000000000.mp4');
    expect(galleryDisplayName('VID:/bad*name', 1)).toBe('VIDbadname-1.mp4');
  });

  it('maps consumer quality pills to bitrates', () => {
    expect(QUALITY_BITRATES.rendah).toBeLessThan(QUALITY_BITRATES.sedang);
    expect(QUALITY_BITRATES.sedang).toBeLessThan(QUALITY_BITRATES.tinggi);
  });
});
