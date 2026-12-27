import { KeyframeRecord, StudioService } from '../studio/studioService';
import { TrackSample, trackingKeyframesFromPath } from './ncc';

export async function writeTrackingKeyframes(input: {
  studio: StudioService;
  projectId: string;
  clipId: string;
  samples: TrackSample[];
  clipStartUs: number;
  confidenceThreshold?: number;
}): Promise<KeyframeRecord[]> {
  const keys = trackingKeyframesFromPath(input.samples, input.clipStartUs, input.confidenceThreshold ?? 0.45);
  const written: KeyframeRecord[] = [];
  for (const key of keys) {
    written.push(
      await input.studio.addKeyframe({
        project_id: input.projectId,
        clip_id: input.clipId,
        effect_id: null,
        property: key.property,
        time_us: key.timeUs,
        value_json: JSON.stringify({ value: key.value }),
        interpolation: 'linear',
        curve_json: '{}',
      })
    );
  }
  return written;
}

export function parseTrackingSamples(raw: string): TrackSample[] {
  const parsed = JSON.parse(raw) as { samples?: TrackSample[] };
  return parsed.samples ?? [];
}
