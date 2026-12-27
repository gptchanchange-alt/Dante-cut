export type ColorWheel = { r: number; g: number; b: number };
export type ColorWheels = { lift: ColorWheel; gamma: ColorWheel; gain: ColorWheel };

export const DEFAULT_WHEELS: ColorWheels = {
  lift: { r: 0, g: 0, b: 0 },
  gamma: { r: 1, g: 1, b: 1 },
  gain: { r: 1, g: 1, b: 1 },
};

export function applyColorWheels(r: number, g: number, b: number, wheels: ColorWheels): [number, number, number] {
  const apply = (channel: number, lift: number, gamma: number, gain: number) => {
    const lifted = channel + lift * (1 - channel);
    const gained = lifted * gain;
    const safeGamma = Math.max(0.01, gamma);
    return Math.min(1, Math.max(0, gained ** (1 / safeGamma)));
  };
  return [
    apply(r, wheels.lift.r, wheels.gamma.r, wheels.gain.r),
    apply(g, wheels.lift.g, wheels.gamma.g, wheels.gain.g),
    apply(b, wheels.lift.b, wheels.gamma.b, wheels.gain.b),
  ];
}
