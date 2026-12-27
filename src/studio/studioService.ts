import { SqlClient } from '../db/sqlClient';
import { createId, nowIso } from '../domain/ids';
import {
  ClipStudioState,
  parseStudioJson,
  serializeStudio,
} from '../domain/studio';
import { ClipRecord } from '../domain/types';

export type EffectRecord = {
  id: string;
  project_id: string;
  clip_id: string | null;
  kind: string;
  enabled: number;
  intensity: number;
  params_json: string;
  sort_index: number;
};

export type KeyframeRecord = {
  id: string;
  project_id: string;
  clip_id: string | null;
  effect_id: string | null;
  property: string;
  time_us: number;
  value_json: string;
  interpolation: string;
  curve_json?: string;
};

export type TransitionRecord = {
  id: string;
  project_id: string;
  sequence_id: string;
  from_clip_id: string | null;
  to_clip_id: string | null;
  kind: string;
  duration_us: number;
  params_json: string;
};

export type TextLayerRecord = {
  id: string;
  project_id: string;
  clip_id: string | null;
  content: string;
  font_family: string | null;
  font_uri: string | null;
  font_size: number;
  font_weight: string;
  color: string;
  stroke_color: string | null;
  stroke_width: number;
  shadow_json: string | null;
  background_json: string | null;
  alignment: string;
  letter_spacing: number;
  line_spacing: number;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  animation_in: string;
  animation_out: string;
  template_id: string | null;
};

export type SubtitleRecord = {
  id: string;
  project_id: string;
  sequence_id: string;
  start_us: number;
  end_us: number;
  content: string;
  style_json: string;
  karaoke_json: string;
};

export type AudioSettingsRecord = {
  id: string;
  project_id: string;
  clip_id: string | null;
  track_id: string | null;
  gain_db: number;
  pan: number;
  fade_in_us: number;
  fade_out_us: number;
  muted: number;
  solo: number;
  eq_json: string | null;
  compressor_json: string | null;
  pitch: number;
  speed: number;
  mono: number;
  limiter_json: string | null;
  noise_json: string | null;
  duck_json: string | null;
  sync_offset_us: number;
  normalize: number;
  crossfade_us: number;
};

export class StudioService {
  constructor(private readonly db: SqlClient) {}

  clipStudio(clip: ClipRecord): ClipStudioState {
    return parseStudioJson(clip.studio_json);
  }

  patchClipStudio(clip: ClipRecord, patch: Partial<ClipStudioState>): ClipRecord {
    const next = { ...this.clipStudio(clip), ...patch };
    if (patch.crop) next.crop = { ...this.clipStudio(clip).crop, ...patch.crop };
    if (patch.mask) next.mask = { ...this.clipStudio(clip).mask, ...patch.mask };
    if (patch.chroma) next.chroma = { ...this.clipStudio(clip).chroma, ...patch.chroma };
    if (patch.border) next.border = { ...this.clipStudio(clip).border, ...patch.border };
    if (patch.shadow) next.shadow = { ...this.clipStudio(clip).shadow, ...patch.shadow };
    if (patch.colorGrade) next.colorGrade = { ...this.clipStudio(clip).colorGrade, ...patch.colorGrade };
    if (patch.hsl) next.hsl = { ...this.clipStudio(clip).hsl, ...patch.hsl };
    if (patch.wheels) {
      const current = this.clipStudio(clip).wheels;
      next.wheels = {
        lift: { ...current.lift, ...(patch.wheels.lift ?? {}) },
        gamma: { ...current.gamma, ...(patch.wheels.gamma ?? {}) },
        gain: { ...current.gain, ...(patch.wheels.gain ?? {}) },
      };
    }
    if (patch.curves) next.curves = { ...this.clipStudio(clip).curves, ...patch.curves };
    if (patch.sticker === null) next.sticker = null;
    else if (patch.sticker) next.sticker = { ...(this.clipStudio(clip).sticker ?? patch.sticker), ...patch.sticker };
    if (patch.backgroundRemoval) {
      next.backgroundRemoval = { ...this.clipStudio(clip).backgroundRemoval, ...patch.backgroundRemoval };
    }
    if (patch.speedCurve === null) next.speedCurve = null;
    else if (patch.speedCurve) next.speedCurve = patch.speedCurve.map((point) => ({ ...point }));
    return { ...clip, studio_json: serializeStudio(next), updated_at: nowIso() };
  }

  async upsertEffect(projectId: string, clipId: string, kind: string, params: Record<string, unknown>, enabled = true): Promise<EffectRecord> {
    const existing = await this.db.get<EffectRecord>(
      'SELECT * FROM effects WHERE project_id = ? AND clip_id = ? AND kind = ?',
      [projectId, clipId, kind]
    );
    if (existing) {
      await this.db.run(
        'UPDATE effects SET enabled = ?, params_json = ?, intensity = ? WHERE id = ?',
        [enabled ? 1 : 0, JSON.stringify(params), existing.intensity, existing.id]
      );
      return { ...existing, enabled: enabled ? 1 : 0, params_json: JSON.stringify(params) };
    }
    const stack = await this.listEffects(projectId, clipId);
    const row: EffectRecord = {
      id: createId('fx'),
      project_id: projectId,
      clip_id: clipId,
      kind,
      enabled: enabled ? 1 : 0,
      intensity: 1,
      params_json: JSON.stringify(params),
      sort_index: stack.length,
    };
    await this.db.run(
      `INSERT INTO effects (id, project_id, clip_id, kind, enabled, intensity, params_json, sort_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.project_id, row.clip_id, row.kind, row.enabled, row.intensity, row.params_json, row.sort_index]
    );
    return row;
  }

  async listEffects(projectId: string, clipId?: string): Promise<EffectRecord[]> {
    if (clipId) {
      return this.db.all<EffectRecord>('SELECT * FROM effects WHERE project_id = ? AND clip_id = ? ORDER BY sort_index', [
        projectId,
        clipId,
      ]);
    }
    return this.db.all<EffectRecord>('SELECT * FROM effects WHERE project_id = ? ORDER BY sort_index', [projectId]);
  }

  async addEffect(
    projectId: string,
    clipId: string,
    kind: string,
    params: Record<string, unknown>,
    intensity = 1
  ): Promise<EffectRecord> {
    const stack = await this.listEffects(projectId, clipId);
    const row: EffectRecord = {
      id: createId('fx'),
      project_id: projectId,
      clip_id: clipId,
      kind,
      enabled: 1,
      intensity,
      params_json: JSON.stringify(params),
      sort_index: stack.length,
    };
    await this.db.run(
      `INSERT INTO effects (id, project_id, clip_id, kind, enabled, intensity, params_json, sort_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.project_id, row.clip_id, row.kind, row.enabled, row.intensity, row.params_json, row.sort_index]
    );
    return row;
  }

  async updateEffect(id: string, patch: Partial<Pick<EffectRecord, 'enabled' | 'intensity' | 'params_json' | 'sort_index'>>): Promise<void> {
    const existing = await this.db.get<EffectRecord>('SELECT * FROM effects WHERE id = ?', [id]);
    if (!existing) {
      throw new Error(`Effect ${id} was not found`);
    }
    await this.db.run(
      'UPDATE effects SET enabled = ?, intensity = ?, params_json = ?, sort_index = ? WHERE id = ?',
      [
        patch.enabled ?? existing.enabled,
        patch.intensity ?? existing.intensity,
        patch.params_json ?? existing.params_json,
        patch.sort_index ?? existing.sort_index,
        id,
      ]
    );
  }

  async deleteEffect(id: string): Promise<void> {
    await this.db.run('DELETE FROM effects WHERE id = ?', [id]);
  }

  async reorderEffects(projectId: string, clipId: string, orderedIds: string[]): Promise<void> {
    for (let index = 0; index < orderedIds.length; index += 1) {
      await this.db.run('UPDATE effects SET sort_index = ? WHERE id = ? AND project_id = ? AND clip_id = ?', [
        index,
        orderedIds[index],
        projectId,
        clipId,
      ]);
    }
  }

  async copyEffects(projectId: string, clipId: string): Promise<EffectRecord[]> {
    return this.listEffects(projectId, clipId);
  }

  async pasteEffects(projectId: string, clipId: string, source: EffectRecord[]): Promise<EffectRecord[]> {
    const pasted: EffectRecord[] = [];
    const start = (await this.listEffects(projectId, clipId)).length;
    for (let index = 0; index < source.length; index += 1) {
      const item = source[index];
      pasted.push(
        await this.addEffect(projectId, clipId, item.kind, JSON.parse(item.params_json || '{}') as Record<string, unknown>, item.intensity)
      );
      await this.updateEffect(pasted[index].id, { enabled: item.enabled, sort_index: start + index });
    }
    return pasted;
  }

  async addKeyframe(input: Omit<KeyframeRecord, 'id'>): Promise<KeyframeRecord> {
    const row = { ...input, id: createId('kf'), curve_json: input.curve_json ?? '{}' };
    await this.db.run(
      `INSERT INTO keyframes (id, project_id, clip_id, effect_id, property, time_us, value_json, interpolation, curve_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.project_id, row.clip_id, row.effect_id, row.property, row.time_us, row.value_json, row.interpolation, row.curve_json]
    );
    return row;
  }

  async listProjectKeyframes(projectId: string): Promise<KeyframeRecord[]> {
    return this.db.all<KeyframeRecord>('SELECT * FROM keyframes WHERE project_id = ? ORDER BY time_us ASC', [projectId]);
  }

  async listKeyframes(projectId: string, clipId: string): Promise<KeyframeRecord[]> {
    return this.db.all<KeyframeRecord>(
      'SELECT * FROM keyframes WHERE project_id = ? AND clip_id = ? ORDER BY time_us ASC',
      [projectId, clipId]
    );
  }

  async updateKeyframe(id: string, patch: Partial<Pick<KeyframeRecord, 'time_us' | 'value_json' | 'interpolation' | 'curve_json'>>): Promise<void> {
    const existing = await this.db.get<KeyframeRecord>('SELECT * FROM keyframes WHERE id = ?', [id]);
    if (!existing) {
      throw new Error(`Keyframe ${id} was not found`);
    }
    await this.db.run(
      'UPDATE keyframes SET time_us = ?, value_json = ?, interpolation = ?, curve_json = ? WHERE id = ?',
      [
        patch.time_us ?? existing.time_us,
        patch.value_json ?? existing.value_json,
        patch.interpolation ?? existing.interpolation,
        patch.curve_json ?? existing.curve_json ?? '{}',
        id,
      ]
    );
  }

  async deleteKeyframe(id: string): Promise<void> {
    await this.db.run('DELETE FROM keyframes WHERE id = ?', [id]);
  }

  async copyKeyframesToClip(projectId: string, fromClipId: string, toClipId: string): Promise<KeyframeRecord[]> {
    const source = await this.listKeyframes(projectId, fromClipId);
    const copied: KeyframeRecord[] = [];
    for (const keyframe of source) {
      copied.push(
        await this.addKeyframe({
          project_id: projectId,
          clip_id: toClipId,
          effect_id: keyframe.effect_id,
          property: keyframe.property,
          time_us: keyframe.time_us,
          value_json: keyframe.value_json,
          interpolation: keyframe.interpolation,
          curve_json: keyframe.curve_json ?? '{}',
        })
      );
    }
    return copied;
  }

  async addTransition(input: Omit<TransitionRecord, 'id'>): Promise<TransitionRecord> {
    const row = { ...input, id: createId('trn') };
    await this.db.run(
      `INSERT INTO transitions (id, project_id, sequence_id, from_clip_id, to_clip_id, kind, duration_us, params_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.project_id, row.sequence_id, row.from_clip_id, row.to_clip_id, row.kind, row.duration_us, row.params_json]
    );
    return row;
  }

  async listTransitions(projectId: string, sequenceId?: string): Promise<TransitionRecord[]> {
    if (sequenceId) {
      return this.db.all<TransitionRecord>(
        'SELECT * FROM transitions WHERE project_id = ? AND sequence_id = ?',
        [projectId, sequenceId]
      );
    }
    return this.db.all<TransitionRecord>('SELECT * FROM transitions WHERE project_id = ?', [projectId]);
  }

  async updateTransition(id: string, patch: Partial<Pick<TransitionRecord, 'kind' | 'duration_us' | 'params_json'>>): Promise<void> {
    const existing = await this.db.get<TransitionRecord>('SELECT * FROM transitions WHERE id = ?', [id]);
    if (!existing) {
      throw new Error(`Transition ${id} was not found`);
    }
    await this.db.run('UPDATE transitions SET kind = ?, duration_us = ?, params_json = ? WHERE id = ?', [
      patch.kind ?? existing.kind,
      patch.duration_us ?? existing.duration_us,
      patch.params_json ?? existing.params_json,
      id,
    ]);
  }

  async deleteTransition(id: string): Promise<void> {
    await this.db.run('DELETE FROM transitions WHERE id = ?', [id]);
  }

  async upsertTextLayer(layer: Partial<TextLayerRecord> & { project_id: string; content: string }): Promise<TextLayerRecord> {
    const row: TextLayerRecord = {
      id: layer.id ?? createId('txt'),
      project_id: layer.project_id,
      clip_id: layer.clip_id ?? null,
      content: layer.content,
      font_family: layer.font_family ?? 'sans-serif',
      font_uri: layer.font_uri ?? null,
      font_size: layer.font_size ?? 48,
      font_weight: layer.font_weight ?? '600',
      color: layer.color ?? '#FFFFFF',
      stroke_color: layer.stroke_color ?? null,
      stroke_width: layer.stroke_width ?? 0,
      shadow_json: layer.shadow_json ?? null,
      background_json: layer.background_json ?? null,
      alignment: layer.alignment ?? 'center',
      letter_spacing: layer.letter_spacing ?? 0,
      line_spacing: layer.line_spacing ?? 1,
      x: layer.x ?? 0.5,
      y: layer.y ?? 0.5,
      rotation: layer.rotation ?? 0,
      scale: layer.scale ?? 1,
      animation_in: layer.animation_in ?? 'none',
      animation_out: layer.animation_out ?? 'none',
      template_id: layer.template_id ?? null,
    };
    await this.db.run(
      `INSERT INTO text_layers (
        id, project_id, clip_id, content, font_family, font_uri, font_size, font_weight, color,
        stroke_color, stroke_width, shadow_json, background_json, alignment, letter_spacing,
        line_spacing, x, y, rotation, scale, animation_in, animation_out, template_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        clip_id = excluded.clip_id, content = excluded.content, font_family = excluded.font_family,
        font_uri = excluded.font_uri, font_size = excluded.font_size, font_weight = excluded.font_weight,
        color = excluded.color, stroke_color = excluded.stroke_color, stroke_width = excluded.stroke_width,
        shadow_json = excluded.shadow_json, background_json = excluded.background_json, alignment = excluded.alignment,
        letter_spacing = excluded.letter_spacing, line_spacing = excluded.line_spacing, x = excluded.x, y = excluded.y,
        rotation = excluded.rotation, scale = excluded.scale, animation_in = excluded.animation_in,
        animation_out = excluded.animation_out, template_id = excluded.template_id`,
      [
        row.id, row.project_id, row.clip_id, row.content, row.font_family, row.font_uri, row.font_size, row.font_weight,
        row.color, row.stroke_color, row.stroke_width, row.shadow_json, row.background_json, row.alignment,
        row.letter_spacing, row.line_spacing, row.x, row.y, row.rotation, row.scale, row.animation_in, row.animation_out,
        row.template_id,
      ]
    );
    return row;
  }

  async listTextLayers(projectId: string): Promise<TextLayerRecord[]> {
    return this.db.all<TextLayerRecord>('SELECT * FROM text_layers WHERE project_id = ?', [projectId]);
  }

  async deleteTextLayer(id: string): Promise<void> {
    await this.db.run('DELETE FROM text_layers WHERE id = ?', [id]);
  }

  async upsertSubtitle(row: Partial<SubtitleRecord> & { project_id: string; sequence_id: string; content: string; start_us: number; end_us: number }): Promise<SubtitleRecord> {
    const subtitle: SubtitleRecord = {
      id: row.id ?? createId('sub'),
      project_id: row.project_id,
      sequence_id: row.sequence_id,
      start_us: row.start_us,
      end_us: row.end_us,
      content: row.content,
      style_json: row.style_json ?? '{}',
      karaoke_json: row.karaoke_json ?? '[]',
    };
    await this.db.run(
      `INSERT INTO subtitles (id, project_id, sequence_id, start_us, end_us, content, style_json, karaoke_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         start_us = excluded.start_us, end_us = excluded.end_us, content = excluded.content,
         style_json = excluded.style_json, karaoke_json = excluded.karaoke_json`,
      [
        subtitle.id, subtitle.project_id, subtitle.sequence_id, subtitle.start_us, subtitle.end_us,
        subtitle.content, subtitle.style_json, subtitle.karaoke_json,
      ]
    );
    return subtitle;
  }

  async listSubtitles(projectId: string): Promise<SubtitleRecord[]> {
    return this.db.all<SubtitleRecord>('SELECT * FROM subtitles WHERE project_id = ? ORDER BY start_us ASC', [projectId]);
  }

  async replaceSubtitles(projectId: string, sequenceId: string, rows: Array<Omit<SubtitleRecord, 'id' | 'project_id' | 'sequence_id'>>): Promise<void> {
    await this.db.run('DELETE FROM subtitles WHERE project_id = ?', [projectId]);
    for (const row of rows) {
      await this.upsertSubtitle({ ...row, project_id: projectId, sequence_id: sequenceId });
    }
  }

  async deleteSubtitle(id: string): Promise<void> {
    await this.db.run('DELETE FROM subtitles WHERE id = ?', [id]);
  }

  async getAudioSettings(projectId: string, clipId: string): Promise<AudioSettingsRecord> {
    const existing = await this.db.get<AudioSettingsRecord>(
      'SELECT * FROM audio_settings WHERE project_id = ? AND clip_id = ?',
      [projectId, clipId]
    );
    if (existing) {
      return existing;
    }
    const clip = await this.db.get<{ id: string }>('SELECT id FROM clips WHERE id = ?', [clipId]);
    const row: AudioSettingsRecord = {
      id: createId('aud'),
      project_id: projectId,
      clip_id: clipId,
      track_id: null,
      gain_db: 0,
      pan: 0,
      fade_in_us: 0,
      fade_out_us: 0,
      muted: 0,
      solo: 0,
      eq_json: JSON.stringify([0, 0, 0, 0, 0]),
      compressor_json: JSON.stringify({ thresholdDb: -18, ratio: 3, attackMs: 10, releaseMs: 80 }),
      pitch: 0,
      speed: 1,
      mono: 0,
      limiter_json: JSON.stringify({ ceilingDb: -1 }),
      noise_json: JSON.stringify({ gateDb: -48 }),
      duck_json: JSON.stringify({ enabled: false, targetDb: -12, attackMs: 80, releaseMs: 240, triggerTrackId: null }),
      sync_offset_us: 0,
      normalize: 0,
      crossfade_us: 0,
    };
    if (clip) {
      await this.saveAudioSettings(row);
    }
    return row;
  }

  async saveAudioSettings(row: AudioSettingsRecord): Promise<void> {
    await this.db.run(
      `INSERT INTO audio_settings (
        id, project_id, clip_id, track_id, gain_db, pan, fade_in_us, fade_out_us, muted, solo, eq_json, compressor_json,
        pitch, speed, mono, limiter_json, noise_json, duck_json, sync_offset_us, normalize, crossfade_us
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        gain_db = excluded.gain_db, pan = excluded.pan, fade_in_us = excluded.fade_in_us, fade_out_us = excluded.fade_out_us,
        muted = excluded.muted, solo = excluded.solo, eq_json = excluded.eq_json, compressor_json = excluded.compressor_json,
        pitch = excluded.pitch, speed = excluded.speed, mono = excluded.mono, limiter_json = excluded.limiter_json,
        noise_json = excluded.noise_json, duck_json = excluded.duck_json, sync_offset_us = excluded.sync_offset_us,
        normalize = excluded.normalize, crossfade_us = excluded.crossfade_us, track_id = excluded.track_id`,
      [
        row.id, row.project_id, row.clip_id, row.track_id, row.gain_db, row.pan, row.fade_in_us, row.fade_out_us,
        row.muted, row.solo, row.eq_json, row.compressor_json, row.pitch, row.speed, row.mono, row.limiter_json,
        row.noise_json, row.duck_json, row.sync_offset_us, row.normalize, row.crossfade_us,
      ]
    );
  }

  async listAudioSettings(projectId: string): Promise<AudioSettingsRecord[]> {
    return this.db.all<AudioSettingsRecord>('SELECT * FROM audio_settings WHERE project_id = ?', [projectId]);
  }
}
