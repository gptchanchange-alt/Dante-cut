/**
 * @jest-environment node
 */

import { applyGradeToRgb, clampGrade, DEFAULT_COLOR_GRADE } from '../grade';
import { applyHslGrade, DEFAULT_HSL, rgbToHsl } from '../hsl';
import { applyColorWheels, DEFAULT_WHEELS } from '../wheels';
import { buildCurveLut, evaluateCurve, sampleCurveLut } from '../curves';
import { applyLutIntensity, parseCubeLut, sampleCubeLut, validateCubeLut } from '../cubeLut';
import { computeHistogram, computeRgbParade, computeVectorscope, computeWaveform } from '../scopes';
import {
  DEFAULT_COLOR_MANAGEMENT,
  encodeWorkingToOutput,
  interpretSourceToWorking,
  media3ColorMetadata,
} from '../management';

function identityCube(size = 2): string {
  const lines = ['TITLE "Identity"', `LUT_3D_SIZE ${size}`];
  for (let b = 0; b < size; b += 1) {
    for (let g = 0; g < size; g += 1) {
      for (let r = 0; r < size; r += 1) {
        lines.push(`${r / (size - 1)} ${g / (size - 1)} ${b / (size - 1)}`);
      }
    }
  }
  return lines.join('\n');
}

describe('Color studio math, LUT parser, scopes, and SDR management', () => {
  it('parses a valid .cube LUT, rejects incomplete lattices, and interpolates', () => {
    const lut = parseCubeLut(identityCube(2));
    validateCubeLut(lut);
    expect(lut.size).toBe(2);
    expect(lut.data).toHaveLength(24);
    const sampled = sampleCubeLut(lut, 0.25, 0.5, 0.75);
    expect(sampled[0]).toBeCloseTo(0.25);
    expect(sampled[1]).toBeCloseTo(0.5);
    expect(sampled[2]).toBeCloseTo(0.75);
    expect(applyLutIntensity([0, 0, 0], [1, 1, 1], 50)[0]).toBeCloseTo(0.5);
    expect(() => parseCubeLut('LUT_3D_SIZE 2\n0 0 0\n')).toThrow(/incomplete/);
    expect(() => parseCubeLut('TITLE "bad"\n1 0 0\n')).toThrow(/LUT_3D_SIZE/);
  });

  it('evaluates RGB curves into a 1D LUT and applies grade, HSL, and wheels', () => {
    expect(evaluateCurve([{ x: 0, y: 0 }, { x: 1, y: 1 }], 0.25)).toBeCloseTo(0.25);
    const lut = buildCurveLut({
      master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      r: [{ x: 0, y: 0 }, { x: 1, y: 0.5 }],
      g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      b: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    });
    expect(sampleCurveLut(lut, 0, 1)).toBeCloseTo(0.5);
    const graded = applyGradeToRgb(0.5, 0.5, 0.5, clampGrade({ ...DEFAULT_COLOR_GRADE, exposure: 0.2, saturation: 0.1 }));
    expect(graded[0]).toBeGreaterThan(0.5);
    const hsl = applyHslGrade(0.8, 0.1, 0.1, { ...DEFAULT_HSL, red: { hue: 10, saturation: 0.1, luminance: 0 } });
    expect(rgbToHsl(...hsl)[0]).not.toBeCloseTo(rgbToHsl(0.8, 0.1, 0.1)[0]);
    const wheeled = applyColorWheels(0.2, 0.2, 0.2, {
      ...DEFAULT_WHEELS,
      lift: { r: 0.1, g: 0, b: 0 },
      gain: { r: 1.2, g: 1, b: 1 },
    });
    expect(wheeled[0]).toBeGreaterThan(wheeled[1]);
  });

  it('computes histogram, waveform, parade, and vectorscope from pixel buffers', () => {
    const pixels = new Uint8Array([
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 255, 255,
      255, 255, 255, 255,
    ]);
    const histogram = computeHistogram(pixels);
    expect(histogram.r[255]).toBe(2);
    expect(histogram.g[255]).toBe(2);
    expect(histogram.luma[255]).toBeGreaterThan(0);
    const waveform = computeWaveform(pixels, 2, 2, 2, 4);
    expect(waveform.luma.reduce((sum, value) => sum + value, 0)).toBe(4);
    const parade = computeRgbParade(pixels, 2, 2, 2, 4);
    expect(parade.r.reduce((sum, value) => sum + value, 0)).toBe(4);
    const vector = computeVectorscope(pixels, 16);
    expect(vector.bins.reduce((sum, value) => sum + value, 0)).toBe(4);
    expect(() => computeHistogram(new Uint8Array([1, 2, 3]))).toThrow(/RGBA/);
  });

  it('interprets SDR source profiles and keeps HDR disabled', () => {
    const linear = interpretSourceToWorking([0.5, 0.5, 0.5], 'srgb');
    expect(linear[0]).toBeLessThan(0.5);
    const encoded = encodeWorkingToOutput(linear, { profile: 'srgb', gamma: 2.2, hdr: false });
    expect(encoded[0]).toBeCloseTo(0.5, 2);
    const metadata = media3ColorMetadata(DEFAULT_COLOR_MANAGEMENT);
    expect(metadata.colorSpace).toBe('BT709');
    expect(metadata.hdr).toBe(false);
    expect(DEFAULT_COLOR_MANAGEMENT.hdrEnabled).toBe(false);
  });
});
