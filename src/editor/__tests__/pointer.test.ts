/**
 * @jest-environment node
 */

import { pointerOffsetX, timeUsFromPointer } from '../pointer';

describe('timeline pointer coordinates', () => {
  it('reads locationX when the event provides it', () => {
    expect(pointerOffsetX({ nativeEvent: { locationX: 40 } })).toBe(40);
    expect(timeUsFromPointer({ nativeEvent: { locationX: 80 } }, 80 / 1_000_000)).toBe(1_000_000);
  });

  it('falls back when locationX is undefined', () => {
    expect(pointerOffsetX({ nativeEvent: { offsetX: 24 } })).toBe(24);
    expect(
      pointerOffsetX({
        nativeEvent: { clientX: 140 },
        currentTarget: { getBoundingClientRect: () => ({ left: 100 }) },
      })
    ).toBe(40);
    expect(
      pointerOffsetX({
        nativeEvent: { pageX: 140 },
        currentTarget: { getBoundingClientRect: () => ({ left: 100 }) },
      })
    ).toBe(40);
    expect(timeUsFromPointer({ nativeEvent: {} }, 0.00008)).toBeNull();
  });

  it('rejects a non-positive pixels-per-microsecond scale', () => {
    expect(timeUsFromPointer({ nativeEvent: { locationX: 10 } }, 0)).toBeNull();
    expect(timeUsFromPointer({ nativeEvent: { locationX: 10 } }, Number.NaN)).toBeNull();
  });
});
