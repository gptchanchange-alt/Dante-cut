import { MediaAssetRecord, TimelineState } from '../domain/types';
import { ProjectService } from '../projects/projectService';
import { StudioService } from '../studio/studioService';
import { addClip } from '../timeline/engine';
import { OfflineTemplate } from './catalog';
import { instantiateTemplate } from './instantiate';
import { parseStudioJson } from '../domain/studio';

export async function persistTemplateProject(input: {
  projects: ProjectService;
  studio: StudioService;
  projectId: string;
  template: OfflineTemplate;
  assets: MediaAssetRecord[];
}): Promise<TimelineState> {
  let timeline = await input.projects.loadTimeline(input.projectId);
  const built = instantiateTemplate(timeline, input.template, input.assets);
  timeline = built.timeline;
  const textTrack = timeline.tracks.find((track) => track.kind === 'text') ?? timeline.tracks[0];
  for (const layer of built.texts) {
    timeline = addClip(timeline, {
      trackId: textTrack.id,
      name: layer.content,
      startUs: layer.startUs,
      durationUs: layer.durationUs,
    });
    const clip = timeline.clips.find((item) => item.id === timeline.selectedClipIds[0]);
    await input.projects.saveTimeline(timeline);
    await input.studio.upsertTextLayer({
      project_id: input.projectId,
      clip_id: clip?.id ?? null,
      content: layer.content,
      font_family: 'sans-serif',
      font_size: 42,
      font_weight: '800',
      color: '#FFFFFF',
      x: 0.5,
      y: layer.y,
      animation_in: layer.animationIn,
      animation_out: 'pudar-halus',
      alignment: 'center',
    });
  }
  await input.projects.saveTimeline(timeline);
  for (const transition of built.transitions) {
    await input.studio.addTransition({
      project_id: input.projectId,
      sequence_id: timeline.sequenceId,
      from_clip_id: transition.fromClipId,
      to_clip_id: transition.toClipId,
      kind: transition.kind,
      duration_us: transition.durationUs,
      params_json: JSON.stringify({ direction: 'left', softness: 0.08 }),
    });
  }
  for (const clipId of built.clipIds) {
    const clip = timeline.clips.find((item) => item.id === clipId);
    if (!clip) continue;
    const studio = parseStudioJson(clip.studio_json);
    await input.studio.upsertEffect(input.projectId, clip.id, 'studio', studio as unknown as Record<string, unknown>);
    if (studio.speedCurve) {
      for (const point of studio.speedCurve) {
        await input.studio.addKeyframe({
          project_id: input.projectId,
          clip_id: clip.id,
          effect_id: null,
          property: 'speed',
          time_us: Math.round(point.t * clip.duration_us),
          value_json: JSON.stringify({ value: point.speed }),
          interpolation: 'linear',
        });
      }
    }
  }
  await input.projects.saveTimeline(timeline);
  await input.projects.manualSave(input.projectId, 'Template');
  return timeline;
}

export async function persistClipSpeedCurve(input: {
  studio: StudioService;
  projectId: string;
  clipId: string;
  durationUs: number;
  points: Array<{ t: number; speed: number }>;
}): Promise<void> {
  const existing = await input.studio.listKeyframes(input.projectId, input.clipId);
  for (const keyframe of existing.filter((row) => row.property === 'speed')) {
    await input.studio.deleteKeyframe(keyframe.id);
  }
  for (const point of input.points) {
    await input.studio.addKeyframe({
      project_id: input.projectId,
      clip_id: input.clipId,
      effect_id: null,
      property: 'speed',
      time_us: Math.round(point.t * input.durationUs),
      value_json: JSON.stringify({ value: point.speed }),
      interpolation: 'linear',
    });
  }
}
