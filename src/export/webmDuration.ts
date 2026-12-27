function vintLength(first: number): number {
  for (let length = 1; length <= 8; length += 1) {
    if (first & (0x80 >> (length - 1))) return length;
  }
  return 0;
}

function readId(bytes: Uint8Array, offset: number): { id: number; length: number } | null {
  if (offset >= bytes.length) return null;
  const length = vintLength(bytes[offset]);
  if (!length || offset + length > bytes.length) return null;
  let id = 0;
  for (let index = 0; index < length; index += 1) id = (id << 8) | bytes[offset + index];
  return { id, length };
}

function readSize(bytes: Uint8Array, offset: number): { size: number; length: number; unknown: boolean } | null {
  if (offset >= bytes.length) return null;
  const length = vintLength(bytes[offset]);
  if (!length || offset + length > bytes.length) return null;
  let size = bytes[offset] & (0xff >> length);
  let unknown = size === 0xff >> length;
  for (let index = 1; index < length; index += 1) {
    size = size * 256 + bytes[offset + index];
    if (bytes[offset + index] !== 0xff) unknown = false;
  }
  return { size, length, unknown };
}

function encodeSize(size: number, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let value = size;
  for (let index = length - 1; index >= 0; index -= 1) {
    out[index] = value & 0xff;
    value = Math.floor(value / 256);
  }
  out[0] |= 0x80 >> (length - 1);
  return out;
}

function sizeLengthFor(size: number, minimum: number): number {
  for (let length = Math.max(1, minimum); length <= 8; length += 1) {
    const max = 2 ** (7 * length) - 2;
    if (size <= max) return length;
  }
  return 8;
}

type Element = {
  id: number;
  start: number;
  header: number;
  size: number;
  unknown: boolean;
  dataStart: number;
  dataEnd: number;
};

function readElement(bytes: Uint8Array, offset: number, limit: number): Element | null {
  const id = readId(bytes, offset);
  if (!id) return null;
  const size = readSize(bytes, offset + id.length);
  if (!size) return null;
  const dataStart = offset + id.length + size.length;
  const dataEnd = size.unknown ? limit : Math.min(limit, dataStart + size.size);
  if (dataEnd < dataStart) return null;
  return {
    id: id.id,
    start: offset,
    header: id.length + size.length,
    size: size.size,
    unknown: size.unknown,
    dataStart,
    dataEnd,
  };
}

function children(bytes: Uint8Array, parent: Element): Element[] {
  const items: Element[] = [];
  let offset = parent.dataStart;
  while (offset < parent.dataEnd) {
    const child = readElement(bytes, offset, parent.dataEnd);
    if (!child || child.dataEnd <= offset) break;
    items.push(child);
    offset = child.unknown ? parent.dataEnd : child.dataEnd;
  }
  return items;
}

function findTopLevel(bytes: Uint8Array, id: number): Element | null {
  let offset = 0;
  while (offset < bytes.length) {
    const element = readElement(bytes, offset, bytes.length);
    if (!element) return null;
    if (element.id === id) return element;
    offset = element.unknown ? bytes.length : element.dataEnd;
  }
  return null;
}

const SEGMENT_ID = 0x18538067;
const INFO_ID = 0x1549a966;
const TIMECODE_SCALE_ID = 0x2ad7b1;
const DURATION_ID = 0x4489;

function readUnsigned(bytes: Uint8Array, element: Element): number {
  let value = 0;
  for (let offset = element.dataStart; offset < element.dataEnd; offset += 1) {
    value = value * 256 + bytes[offset];
  }
  return value;
}

function writeFloat64(value: number): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, value, false);
  return out;
}

function durationElement(durationUnits: number): Uint8Array {
  const payload = writeFloat64(durationUnits);
  return Uint8Array.from([0x44, 0x89, 0x88, ...payload]);
}

export function patchWebmDuration(bytes: Uint8Array, durationMs: number): Uint8Array {
  if (bytes.length < 16 || !(durationMs > 0)) return bytes;
  const segment = findTopLevel(bytes, SEGMENT_ID);
  if (!segment) return bytes;
  const info = children(bytes, segment).find((item) => item.id === INFO_ID);
  if (!info) return bytes;
  const infoChildren = children(bytes, info);
  const scaleElement = infoChildren.find((item) => item.id === TIMECODE_SCALE_ID);
  const timecodeScale = scaleElement ? readUnsigned(bytes, scaleElement) || 1_000_000 : 1_000_000;
  const durationUnits = (durationMs * 1_000_000) / timecodeScale;
  const existing = infoChildren.find((item) => item.id === DURATION_ID);
  if (existing && existing.dataEnd - existing.dataStart === 8) {
    const next = bytes.slice();
    next.set(writeFloat64(durationUnits), existing.dataStart);
    return next;
  }
  if (existing && existing.dataEnd - existing.dataStart === 4) {
    const next = bytes.slice();
    new DataView(next.buffer, next.byteOffset, next.byteLength).setFloat32(existing.dataStart, durationUnits, false);
    return next;
  }

  const inserted = durationElement(durationUnits);
  const infoPayload = bytes.slice(info.dataStart, info.dataEnd);
  const nextInfoPayload = new Uint8Array(infoPayload.length + inserted.length);
  nextInfoPayload.set(infoPayload, 0);
  nextInfoPayload.set(inserted, infoPayload.length);
  const idInfo = readId(bytes, info.start)!;
  const sizeLength = sizeLengthFor(nextInfoPayload.length, readSize(bytes, info.start + idInfo.length)!.length);
  const infoHeader = new Uint8Array(idInfo.length + sizeLength);
  infoHeader.set(bytes.slice(info.start, info.start + idInfo.length), 0);
  infoHeader.set(encodeSize(nextInfoPayload.length, sizeLength), idInfo.length);

  const before = bytes.slice(0, info.start);
  const after = bytes.slice(info.dataEnd);
  const rebuilt = new Uint8Array(before.length + infoHeader.length + nextInfoPayload.length + after.length);
  rebuilt.set(before, 0);
  rebuilt.set(infoHeader, before.length);
  rebuilt.set(nextInfoPayload, before.length + infoHeader.length);
  rebuilt.set(after, before.length + infoHeader.length + nextInfoPayload.length);

  if (!segment.unknown) {
    const segmentId = readId(rebuilt, segment.start);
    const segmentSize = segmentId ? readSize(rebuilt, segment.start + segmentId.length) : null;
    if (segmentId && segmentSize && !segmentSize.unknown) {
      const delta = rebuilt.length - bytes.length;
      const nextSize = segmentSize.size + delta;
      const nextLength = sizeLengthFor(nextSize, segmentSize.length);
      if (nextLength === segmentSize.length) {
        rebuilt.set(encodeSize(nextSize, nextLength), segment.start + segmentId.length);
      }
    }
  }
  return rebuilt;
}

export async function blobWithWebmDuration(blob: Blob, durationMs: number): Promise<Blob> {
  if (!blob.type.includes('webm') && blob.type !== '') return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!(bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)) return blob;
  const patched = patchWebmDuration(bytes, durationMs);
  const copy = new Uint8Array(patched.byteLength);
  copy.set(patched);
  return new Blob([copy], { type: blob.type || 'video/webm' });
}
