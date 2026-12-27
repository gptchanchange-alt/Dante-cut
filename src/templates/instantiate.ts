import { parseStudioJson, serializeStudio } from '../domain/studio';
import { MediaAssetRecord, TimelineState } from '../domain/types';
import { addClip, updateClip } from '../timeline/engine';
import { meanCurveSpeed, speedCurveDurationUs } from '../speed/curve';
import { OfflineTemplate, templateSpeedPoints } from './catalog';

export type InstantiatedTemplate = {
  timeline: TimelineState;
  clipIds: string[];
  texts: OfflineTemplate['texts'];
  transitions: Array<{ fromClipId: string; toClipId: string; kind: string; durationUs: number }>;
};

export function instantiateTemplate(
  timeline: TimelineState,
  template: OfflineTemplate,
  assets: MediaAssetRecord[]
): InstantiatedTemplate {
  if (assets.length === 0) {
    throw new Error('Pilih minimal satu video atau foto untuk template ini');
  }
  const videoTrack = timeline.tracks.find((track) => track.kind === 'video') ?? timeline.tracks[0];
  let next = timeline;
  let cursor = 0;
  const clipIds: string[] = [];
  template.slots.forEach((slot, index) => {
    const asset = assets[index % assets.length];
    const curve = templateSpeedPoints(slot);
    const assetDuration = asset.kind === 'image' ? slot.durationUs : Math.max(1, asset.duration_us ?? slot.durationUs);
    const usedSource = Math.min(assetDuration, slot.durationUs);
    const durationUs = curve ? speedCurveDurationUs(usedSource, curve) : usedSource;
    next = addClip(next, {
      trackId: videoTrack.id,
      name: asset.display_name,
      mediaAssetId: asset.id,
      startUs: cursor,
      durationUs,
    });
    const clip = next.clips.find((item) => item.id === next.selectedClipIds[0]);
    if (clip) {
      const studio = parseStudioJson(clip.studio_json);
      studio.colorGrade = template.grade;
      if (curve) {
        studio.speedCurve = curve;
      }
      next = updateClip(next, clip.id, {
        studio_json: serializeStudio(studio),
        speed: curve ? meanCurveSpeed(curve) : 1,
        duration_us: durationUs,
        out_us: clip.in_us + usedSource,
      });
      clipIds.push(clip.id);
    }
    cursor += durationUs;
  });
  const transitions = clipIds.slice(0, -1).map((fromClipId, index) => ({
    fromClipId,
    toClipId: clipIds[index + 1],
    kind: template.transition,
    durationUs: template.transitionUs,
  }));
  return { timeline: next, clipIds, texts: template.texts, transitions };
}
