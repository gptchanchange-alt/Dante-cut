export type SubtitleCue = {
  startUs: number;
  endUs: number;
  content: string;
  karaoke: Array<{ text: string; startUs: number; endUs: number }>;
};

export function parseSrt(raw: string): SubtitleCue[] {
  const blocks = raw.replace(/\r/g, '').trim().split(/\n\s*\n/);
  const cues: SubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter(Boolean);
    const timing = lines.find((line) => line.includes('-->'));
    if (!timing) continue;
    const [start, end] = timing.split('-->').map((part) => parseTimestamp(part.trim().replace(',', '.')));
    const content = lines.slice(lines.indexOf(timing) + 1).join('\n');
    cues.push({ startUs: start, endUs: end, content, karaoke: wordsFromCue(content, start, end) });
  }
  return cues;
}

export function serializeSrt(cues: SubtitleCue[]): string {
  return cues
    .map((cue, index) => `${index + 1}\n${formatSrtTime(cue.startUs)} --> ${formatSrtTime(cue.endUs)}\n${cue.content}\n`)
    .join('\n');
}

export function parseVtt(raw: string): SubtitleCue[] {
  const body = raw.replace(/\r/g, '').replace(/^WEBVTT[^\n]*\n/, '');
  const converted = body.replace(
    /(\d{1,2}:)?\d{2}:\d{2}\.\d{1,3}/g,
    (stamp) => stamp.replace('.', ',')
  );
  return parseSrt(converted);
}

export function serializeVtt(cues: SubtitleCue[]): string {
  const body = cues
    .map((cue) => `${formatVttTime(cue.startUs)} --> ${formatVttTime(cue.endUs)}\n${cue.content}\n`)
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

export function activeKaraokeIndex(cue: SubtitleCue, playheadUs: number): number {
  return cue.karaoke.findIndex((word) => playheadUs >= word.startUs && playheadUs < word.endUs);
}

function wordsFromCue(content: string, startUs: number, endUs: number) {
  const words = content.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const slice = (endUs - startUs) / words.length;
  return words.map((text, index) => ({
    text,
    startUs: Math.round(startUs + slice * index),
    endUs: Math.round(startUs + slice * (index + 1)),
  }));
}

function parseTimestamp(value: string): number {
  const match = value.match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)/);
  if (!match) {
    throw new Error(`Invalid subtitle timestamp: ${value}`);
  }
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millis = Number(match[4].padEnd(3, '0').slice(0, 3));
  return (((hours * 60 + minutes) * 60 + seconds) * 1000 + millis) * 1000;
}

function formatSrtTime(timeUs: number): string {
  return formatTimestamp(timeUs, ',');
}

function formatVttTime(timeUs: number): string {
  return formatTimestamp(timeUs, '.');
}

function formatTimestamp(timeUs: number, separator: string): string {
  const totalMs = Math.max(0, Math.round(timeUs / 1000));
  const millis = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}${separator}${pad(millis, 3)}`;
}
