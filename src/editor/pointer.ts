export type PointerLikeEvent = {
  nativeEvent?: {
    locationX?: number;
    offsetX?: number;
    clientX?: number;
    pageX?: number;
    changedTouches?: ReadonlyArray<{ clientX?: number; pageX?: number }>;
    touches?: ReadonlyArray<{ clientX?: number; pageX?: number }>;
  };
  currentTarget?: unknown;
  target?: unknown;
};

function asPointerEvent(event: unknown): PointerLikeEvent | null {
  if (!event || typeof event !== 'object') return null;
  return event as PointerLikeEvent;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function rectLeft(target: unknown): number | null {
  if (!target || typeof target !== 'object') return null;
  const node = target as { getBoundingClientRect?: () => { left: number } };
  if (typeof node.getBoundingClientRect !== 'function') return null;
  const rect = node.getBoundingClientRect();
  return finiteNumber(rect?.left);
}

export function pointerOffsetX(event: unknown): number | null {
  const pointer = asPointerEvent(event);
  const native = pointer?.nativeEvent;
  if (!native) return null;
  const local = finiteNumber(native.locationX) ?? finiteNumber(native.offsetX);
  if (local != null) return local;

  const touch = native.changedTouches?.[0] ?? native.touches?.[0];
  const pageX = finiteNumber(native.pageX) ?? finiteNumber(touch?.pageX);
  const scrollX = typeof window !== 'undefined' && Number.isFinite(window.scrollX) ? window.scrollX : 0;
  const clientX =
    finiteNumber(native.clientX) ??
    finiteNumber(touch?.clientX) ??
    (pageX != null ? pageX - scrollX : null);
  const left = rectLeft(pointer?.currentTarget) ?? rectLeft(pointer?.target);
  if (clientX != null && left != null) {
    return clientX - left;
  }
  return null;
}

export function timeUsFromPointer(event: unknown, pxPerUs: number): number | null {
  if (!Number.isFinite(pxPerUs) || pxPerUs <= 0) return null;
  const offsetX = pointerOffsetX(event);
  if (offsetX == null) return null;
  const timeUs = Math.round(offsetX / pxPerUs);
  return Number.isFinite(timeUs) ? Math.max(0, timeUs) : null;
}
