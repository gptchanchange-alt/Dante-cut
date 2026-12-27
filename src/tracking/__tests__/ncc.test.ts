/**
 * @jest-environment node
 */

import { nccScore, searchPatch, trackingKeyframesFromPath } from '../ncc';

describe('offline motion tracking', () => {
  it('finds a shifted patch with NCC and writes position keyframes above the confidence threshold', () => {
    const frameWidth = 12;
    const frameHeight = 8;
    const frame = Array.from({ length: frameWidth * frameHeight }, () => 0.1);
    for (let y = 3; y < 6; y += 1) {
      for (let x = 5; x < 8; x += 1) {
        frame[y * frameWidth + x] = 0.9;
      }
    }
    const template: number[] = [];
    for (let y = 3; y < 6; y += 1) {
      for (let x = 5; x < 8; x += 1) {
        template.push(((x + y) % 2 === 0 ? 0.95 : 0.55));
        frame[y * frameWidth + x] = template[template.length - 1];
      }
    }
    expect(nccScore(template, template)).toBeGreaterThan(0.99);
    const found = searchPatch({
      frame,
      frameWidth,
      frameHeight,
      template,
      templateWidth: 3,
      templateHeight: 3,
      originX: 4,
      originY: 2,
      window: 3,
    });
    expect(found.x).toBe(5);
    expect(found.y).toBe(3);
    expect(found.confidence).toBeGreaterThan(0.9);
    const keys = trackingKeyframesFromPath(
      [
        { timeUs: 1_000_000, x: 0.4, y: 0.5, confidence: 0.8 },
        { timeUs: 1_200_000, x: 0.42, y: 0.51, confidence: 0.2 },
      ],
      1_000_000,
      0.45
    );
    expect(keys).toEqual([
      { property: 'posX', timeUs: 0, value: 0.4 },
      { property: 'posY', timeUs: 0, value: 0.5 },
    ]);
  });
});
