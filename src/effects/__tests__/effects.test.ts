/**
 * @jest-environment node
 */

import { migrateDatabase } from '../../db/migrate';
import { NodeSqlClient } from '../../db/nodeClient';
import { ProjectService } from '../../projects/projectService';
import { NodeFileStore } from '../../storage/nodeFileStore';
import { StudioService } from '../../studio/studioService';
import { addClip } from '../../timeline/engine';
import {
  EFFECT_PRESETS,
  buildEffectShaderProgram,
  clampIntensity,
  mapEffectToShaderUniforms,
  validateEffectParams,
} from '../catalog';
import { copyEffectStack, createStackedEffect, pasteEffectStack, recordsToStack, reorderStack } from '../stack';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

describe('Effects stacking, presets, copy/paste, and shader uniform mapping', () => {
  it('validates parameters, clamps intensity, and maps GLSL uniforms', () => {
    expect(clampIntensity(75)).toBeCloseTo(0.75);
    expect(validateEffectParams('pixelate', { size: 0 }).size).toBe(1);
    expect(() => validateEffectParams('distort', { mode: 'twist' })).toThrow(/barrel or wave/);
    const mapped = mapEffectToShaderUniforms(
      { id: 'fx1', kind: 'blur', enabled: true, intensity: 0.5, params: { radius: 6 }, sortIndex: 0 },
      500_000
    );
    expect(mapped.shader).toBe('dante_blur');
    expect(mapped.uniforms.uIntensity).toBe(0.5);
    expect(mapped.uniforms.u_radius).toBe(6);
    const program = buildEffectShaderProgram(
      [
        { id: 'b', kind: 'vignette', enabled: true, intensity: 1, params: { radius: 0.7, softness: 0.3 }, sortIndex: 1 },
        { id: 'a', kind: 'blur', enabled: true, intensity: 0.8, params: { radius: 4 }, sortIndex: 0 },
        { id: 'c', kind: 'glow', enabled: false, intensity: 1, params: { threshold: 0.7, radius: 6 }, sortIndex: 2 },
      ],
      0
    );
    expect(program.map((item) => item.kind)).toEqual(['blur', 'vignette']);
  });

  it('stacks, reorders, copies, pastes, and applies presets', () => {
    const first = { id: '1', ...createStackedEffect('blur', 0) };
    const second = { id: '2', ...createStackedEffect('grain', 1, 0.4) };
    const reordered = reorderStack([first, second], 0, 1);
    expect(reordered.map((item) => item.kind)).toEqual(['grain', 'blur']);
    const copied = copyEffectStack(reordered);
    const pasted = pasteEffectStack(copied, 2);
    expect(pasted[0].id).not.toBe(copied[0].id);
    expect(pasted[0].sortIndex).toBe(2);
    expect(EFFECT_PRESETS.some((preset) => preset.id === 'film')).toBe(true);
  });

  it('persists an ordered effect stack and copies it between clips', async () => {
    const db = new NodeSqlClient();
    await migrateDatabase(db);
    const files = new NodeFileStore();
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dante-fx-'));
    const projects = new ProjectService(db, files, root);
    const studio = new StudioService(db);
    const project = await projects.createProject({ name: 'FX' });
    let timeline = await projects.loadTimeline(project.id);
    const track = timeline.tracks.find((item) => item.kind === 'video')!;
    timeline = addClip(timeline, { trackId: track.id, name: 'A', startUs: 0, durationUs: 2_000_000 });
    timeline = addClip(timeline, { trackId: track.id, name: 'B', startUs: 2_000_000, durationUs: 2_000_000 });
    await projects.saveTimeline(timeline);
    const [clipA, clipB] = (await projects.loadTimeline(project.id)).clips;
    await studio.addEffect(project.id, clipA.id, 'blur', { radius: 5 }, 0.7);
    await studio.addEffect(project.id, clipA.id, 'sharpen', { amount: 0.4 }, 1);
    const stack = recordsToStack(await studio.listEffects(project.id, clipA.id));
    expect(stack.map((item) => item.kind)).toEqual(['blur', 'sharpen']);
    const copied = await studio.copyEffects(project.id, clipA.id);
    await studio.pasteEffects(project.id, clipB.id, copied);
    expect((await studio.listEffects(project.id, clipB.id)).map((item) => item.kind)).toEqual(['blur', 'sharpen']);
    await db.close();
    await fs.rm(root, { recursive: true, force: true });
  });
});
