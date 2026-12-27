export type WebExportClip = {
  id: string;
  uri: string;
  kind: string;
  timelineStartUs: number;
  durationUs: number;
  inUs: number;
  outUs: number;
  speed: number;
  volume: number;
  effectsJson: string;
  audioJson: string;
  removeAudio: boolean;
};

export type WebExportRequest = {
  outputPath: string;
  width: number;
  height: number;
  fps: number;
  videoClips: WebExportClip[];
  audioClips: WebExportClip[];
  videoTracks?: Array<{ clips: WebExportClip[] }>;
  audioTracks?: Array<{ clips: WebExportClip[] }>;
  overlays?: Array<{
    text: string;
    startUs: number;
    endUs: number;
    x: number;
    y: number;
    color: string;
    fontSize: number;
    scale?: number;
  }>;
  drawingJson?: string;
  transitions?: Array<{
    fromClipId: string;
    toClipId: string;
    kind: string;
    durationUs: number;
    cutUs: number;
  }>;
};

export function activeExportTransition(
  transitions: WebExportRequest['transitions'],
  timeUs: number
): NonNullable<WebExportRequest['transitions']>[number] | null {
  return (
    (transitions ?? []).find((transition) => {
      const half = transition.durationUs / 2;
      return timeUs >= transition.cutUs - half && timeUs <= transition.cutUs + half;
    }) ?? null
  );
}

export function webExportDurationUs(request: WebExportRequest): number {
  const clips = [
    ...request.videoClips,
    ...request.audioClips,
    ...(request.videoTracks ?? []).flatMap((track) => track.clips),
    ...(request.audioTracks ?? []).flatMap((track) => track.clips),
  ];
  return clips.reduce((max, clip) => Math.max(max, clip.timelineStartUs + clip.durationUs), 0);
}

export function pickRecorderMime(isTypeSupported: (mime: string) => boolean): string {
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return candidates.find((mime) => isTypeSupported(mime)) ?? 'video/webm';
}

export function clipAtTime(clips: WebExportClip[], timeUs: number): WebExportClip | null {
  return (
    clips.find((clip) => timeUs >= clip.timelineStartUs && timeUs < clip.timelineStartUs + clip.durationUs) ??
    clips.find((clip) => timeUs === clip.timelineStartUs + clip.durationUs) ??
    null
  );
}

export function sourceTimeForClip(clip: WebExportClip, timeUs: number): number {
  const local = Math.max(0, timeUs - clip.timelineStartUs);
  let reverse = false;
  try {
    reverse = Boolean((JSON.parse(clip.effectsJson || '{}') as { reverse?: boolean }).reverse);
  } catch {
    reverse = false;
  }
  const offset = local * (clip.speed || 1);
  if (reverse) {
    return Math.max(clip.inUs, clip.outUs - offset);
  }
  return clip.inUs + offset;
}

export function isPlayableExport(bytes: number, header: Uint8Array): boolean {
  if (bytes <= 0 || header.length < 4) return false;
  const webm = header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3;
  const mp4 = header.length >= 8 && header[4] === 0x66 && header[5] === 0x74 && header[6] === 0x79 && header[7] === 0x70;
  return webm || mp4;
}
