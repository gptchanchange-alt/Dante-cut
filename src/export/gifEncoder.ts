/** In-app GIF89a encoder: median-cut palette, optional Floyd–Steinberg, LZW, Netscape loop. */

export type GifEncodeOptions = {
  width: number;
  height: number;
  fps: number;
  colors: 128 | 256;
  dither: boolean;
  loop?: boolean;
};

export function encodeGif(frames: Uint8Array[], options: GifEncodeOptions): Uint8Array {
  if (frames.length === 0) {
    throw new Error('GIF needs at least one frame');
  }
  const { width, height, colors } = options;
  const expected = width * height * 4;
  for (const frame of frames) {
    if (frame.length < expected) {
      throw new Error('GIF frame is smaller than width×height×4');
    }
  }
  const palette = medianCutPalette(frames, width, height, colors);
  const indexed = frames.map((frame) => quantizeFrame(frame, width, height, palette, options.dither));
  const bytes: number[] = [];
  writeAscii(bytes, 'GIF89a');
  writeShort(bytes, width);
  writeShort(bytes, height);
  const paletteBits = Math.max(1, Math.ceil(Math.log2(palette.length)));
  const tableSize = 1 << paletteBits;
  bytes.push(0x80 | ((paletteBits - 1) & 7), 0, 0);
  for (let i = 0; i < tableSize; i += 1) {
    const color = palette[i] ?? [0, 0, 0];
    bytes.push(color[0], color[1], color[2]);
  }
  if (options.loop !== false) {
    bytes.push(0x21, 0xff, 0x0b);
    writeAscii(bytes, 'NETSCAPE2.0');
    bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);
  }
  const delays = gifDelays(frames.length, options.fps);
  indexed.forEach((pixels, index) => {
    bytes.push(0x21, 0xf9, 0x04, 0x00);
    writeShort(bytes, delays[index]);
    bytes.push(0x00, 0x00);
    bytes.push(0x2c);
    writeShort(bytes, 0);
    writeShort(bytes, 0);
    writeShort(bytes, width);
    writeShort(bytes, height);
    bytes.push(0x00);
    const minCodeSize = Math.max(2, paletteBits);
    bytes.push(minCodeSize);
    const compressed = lzwEncode(pixels, minCodeSize);
    for (let offset = 0; offset < compressed.length; ) {
      const size = Math.min(255, compressed.length - offset);
      bytes.push(size);
      for (let i = 0; i < size; i += 1) bytes.push(compressed[offset + i]);
      offset += size;
    }
    bytes.push(0x00);
  });
  bytes.push(0x3b);
  return Uint8Array.from(bytes);
}

export function gifStartsWithHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 6 && String.fromCharCode(...bytes.slice(0, 6)) === 'GIF89a';
}

export function gifDelays(frameCount: number, fps: number): number[] {
  const target = 100 / Math.max(1, fps);
  const delays: number[] = [];
  let emitted = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const ideal = Math.round((i + 1) * target);
    const delay = Math.max(2, ideal - emitted);
    delays.push(delay);
    emitted += delay;
  }
  return delays;
}

function medianCutPalette(frames: Uint8Array[], width: number, height: number, maxColors: number): Array<[number, number, number]> {
  const samples: Array<[number, number, number]> = [];
  const step = Math.max(1, Math.floor((width * height) / 2048));
  for (const frame of frames) {
    for (let i = 0; i < width * height; i += step) {
      const o = i * 4;
      samples.push([frame[o], frame[o + 1], frame[o + 2]]);
    }
  }
  let boxes: Array<Array<[number, number, number]>> = [samples];
  while (boxes.length < maxColors) {
    boxes.sort((a, b) => channelRange(b) - channelRange(a));
    const box = boxes.shift();
    if (!box || box.length < 2) {
      if (box) boxes.push(box);
      break;
    }
    const channel = widestChannel(box);
    box.sort((a, b) => a[channel] - b[channel]);
    const mid = Math.floor(box.length / 2);
    boxes.push(box.slice(0, mid), box.slice(mid));
  }
  return boxes.map((box) => averageColor(box));
}

function quantizeFrame(
  frame: Uint8Array,
  width: number,
  height: number,
  palette: Array<[number, number, number]>,
  dither: boolean
): Uint8Array {
  const out = new Uint8Array(width * height);
  const error = dither ? new Float32Array(width * height * 3) : null;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const o = i * 4;
      let r = frame[o];
      let g = frame[o + 1];
      let b = frame[o + 2];
      if (error) {
        r = clampByte(r + error[i * 3]);
        g = clampByte(g + error[i * 3 + 1]);
        b = clampByte(b + error[i * 3 + 2]);
      }
      const index = nearestColor(r, g, b, palette);
      out[i] = index;
      if (error) {
        const chosen = palette[index];
        const er = r - chosen[0];
        const eg = g - chosen[1];
        const eb = b - chosen[2];
        spread(error, width, height, x + 1, y, er, eg, eb, 7 / 16);
        spread(error, width, height, x - 1, y + 1, er, eg, eb, 3 / 16);
        spread(error, width, height, x, y + 1, er, eg, eb, 5 / 16);
        spread(error, width, height, x + 1, y + 1, er, eg, eb, 1 / 16);
      }
    }
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = end + 1;
  const dict = new Map<string, number>();
  const resetDict = () => {
    dict.clear();
    for (let i = 0; i < clear; i += 1) dict.set(String(i), i);
    codeSize = minCodeSize + 1;
    nextCode = end + 1;
  };
  resetDict();
  const bits: number[] = [];
  let acc = 0;
  let accBits = 0;
  const write = (code: number) => {
    acc |= code << accBits;
    accBits += codeSize;
    while (accBits >= 8) {
      bits.push(acc & 255);
      acc >>= 8;
      accBits -= 8;
    }
  };
  write(clear);
  let w = String(indices[0] ?? 0);
  for (let i = 1; i < indices.length; i += 1) {
    const k = String(indices[i]);
    const wk = `${w},${k}`;
    if (dict.has(wk)) {
      w = wk;
    } else {
      write(dict.get(w) ?? 0);
      if (nextCode < 4096) {
        dict.set(wk, nextCode);
        nextCode += 1;
        if (nextCode === 1 << codeSize && codeSize < 12) codeSize += 1;
      } else {
        write(clear);
        resetDict();
      }
      w = k;
    }
  }
  write(dict.get(w) ?? 0);
  write(end);
  if (accBits > 0) bits.push(acc & 255);
  return bits;
}

function nearestColor(r: number, g: number, b: number, palette: Array<[number, number, number]>): number {
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < palette.length; i += 1) {
    const c = palette[i];
    const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

function channelRange(box: Array<[number, number, number]>): number {
  return Math.max(rangeOf(box, 0), rangeOf(box, 1), rangeOf(box, 2));
}

function widestChannel(box: Array<[number, number, number]>): 0 | 1 | 2 {
  const ranges = [rangeOf(box, 0), rangeOf(box, 1), rangeOf(box, 2)];
  return (ranges[0] >= ranges[1] && ranges[0] >= ranges[2] ? 0 : ranges[1] >= ranges[2] ? 1 : 2) as 0 | 1 | 2;
}

function rangeOf(box: Array<[number, number, number]>, channel: 0 | 1 | 2): number {
  let min = 255;
  let max = 0;
  for (const color of box) {
    min = Math.min(min, color[channel]);
    max = Math.max(max, color[channel]);
  }
  return max - min;
}

function averageColor(box: Array<[number, number, number]>): [number, number, number] {
  if (box.length === 0) return [0, 0, 0];
  let r = 0;
  let g = 0;
  let b = 0;
  for (const color of box) {
    r += color[0];
    g += color[1];
    b += color[2];
  }
  return [Math.round(r / box.length), Math.round(g / box.length), Math.round(b / box.length)];
}

function spread(error: Float32Array, width: number, height: number, x: number, y: number, er: number, eg: number, eb: number, factor: number) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const i = (y * width + x) * 3;
  error[i] += er * factor;
  error[i + 1] += eg * factor;
  error[i + 2] += eb * factor;
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, value));
}

function writeAscii(bytes: number[], text: string) {
  for (let i = 0; i < text.length; i += 1) bytes.push(text.charCodeAt(i));
}

function writeShort(bytes: number[], value: number) {
  bytes.push(value & 255, (value >> 8) & 255);
}
