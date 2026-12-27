/**
 * @jest-environment node
 */

import { bottomSafePadding, topSafePadding } from '../safeArea';

describe('safe area padding', () => {
  it('keeps Android headers below the status bar even when insets are missing', () => {
    expect(topSafePadding(0, 'android', undefined)).toBe(28);
    expect(topSafePadding(0, 'android', 24)).toBe(24);
    expect(topSafePadding(36, 'android', 24)).toBe(36);
  });

  it('keeps Android toolbars above the 3-button navigation bar', () => {
    expect(bottomSafePadding(0, 'android')).toBe(16);
    expect(bottomSafePadding(48, 'android')).toBe(48);
  });
});
