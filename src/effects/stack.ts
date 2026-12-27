import { EffectRecord } from '../studio/studioService';
import {
  EFFECT_DEFAULTS,
  EffectKind,
  EffectParams,
  StackedEffect,
  clampIntensity,
  isEffectKind,
  validateEffectParams,
} from './catalog';

export function recordsToStack(rows: EffectRecord[]): StackedEffect[] {
  return rows
    .filter((row) => isEffectKind(row.kind))
    .map((row) => ({
      id: row.id,
      kind: row.kind as EffectKind,
      enabled: row.enabled === 1,
      intensity: clampIntensity(row.intensity),
      params: validateEffectParams(row.kind as EffectKind, JSON.parse(row.params_json || '{}') as EffectParams),
      sortIndex: row.sort_index,
    }))
    .sort((a, b) => a.sortIndex - b.sortIndex);
}

export function reorderStack(stack: StackedEffect[], fromIndex: number, toIndex: number): StackedEffect[] {
  const next = [...stack].sort((a, b) => a.sortIndex - b.sortIndex);
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= next.length || toIndex >= next.length) {
    throw new Error('Effect reorder index is out of range');
  }
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((effect, index) => ({ ...effect, sortIndex: index }));
}

export function copyEffectStack(stack: StackedEffect[]): StackedEffect[] {
  return stack.map((effect) => ({ ...effect, params: { ...effect.params } }));
}

export function pasteEffectStack(stack: StackedEffect[], startIndex = 0): StackedEffect[] {
  return stack.map((effect, index) => ({
    ...effect,
    id: `${effect.id}_copy_${index}`,
    sortIndex: startIndex + index,
    params: { ...effect.params },
  }));
}

export function createStackedEffect(kind: EffectKind, sortIndex: number, intensity = 1): Omit<StackedEffect, 'id'> {
  return {
    kind,
    enabled: true,
    intensity: clampIntensity(intensity),
    params: { ...EFFECT_DEFAULTS[kind] },
    sortIndex,
  };
}
