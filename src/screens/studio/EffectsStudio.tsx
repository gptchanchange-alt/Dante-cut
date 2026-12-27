import { useEffect, useState } from 'react';

import { useAppState } from '../../app/AppState';
import { EFFECT_DEFAULTS, EFFECT_KINDS, EFFECT_PRESETS, EffectKind, clampIntensity } from '../../effects/catalog';
import { recordsToStack, reorderStack } from '../../effects/stack';
import { ClipRecord } from '../../domain/types';
import { EffectRecord } from '../../studio/studioService';
import { Button, Card, Row, Subtitle } from '../../ui/primitives';

let copiedEffects: EffectRecord[] = [];

export function EffectsStudio({ clip }: { clip: ClipRecord | null }) {
  const { session, currentProject, timeline, run } = useAppState();
  const [effects, setEffects] = useState<EffectRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reload = async () => {
    if (!session || !currentProject || !clip) {
      setEffects([]);
      return;
    }
    const rows = (await session.studio.listEffects(currentProject.id, clip.id)).filter(
      (row) => row.kind !== 'studio' && row.kind !== 'chroma'
    );
    setEffects(rows);
    setSelectedId((current) => current ?? rows[0]?.id ?? null);
  };

  useEffect(() => {
    void reload();
  }, [session, currentProject?.id, clip?.id]);

  if (!session || !currentProject || !timeline) return null;
  if (!clip) {
    return (
      <Card>
        <Subtitle>Select a clip to stack effects.</Subtitle>
      </Card>
    );
  }

  const selected = effects.find((row) => row.id === selectedId) ?? effects[0] ?? null;
  const stack = recordsToStack(effects);

  return (
    <Card>
      <Subtitle>Effects Studio · ordered OpenGL chain</Subtitle>
      <Row>
        {EFFECT_KINDS.map((kind) => (
          <Button
            key={kind}
            label={kind}
            tone="secondary"
            onPress={() =>
              void run(async () => {
                const row = await session.studio.addEffect(currentProject.id, clip.id, kind, EFFECT_DEFAULTS[kind], 1);
                setSelectedId(row.id);
                await session.projects.autosave(currentProject.id);
                await reload();
              })
            }
          />
        ))}
      </Row>
      <Row>
        {EFFECT_PRESETS.map((preset) => (
          <Button
            key={preset.id}
            label={preset.name}
            tone="secondary"
            onPress={() =>
              void run(async () => {
                for (const item of preset.effects) {
                  await session.studio.addEffect(currentProject.id, clip.id, item.kind, item.params, item.intensity);
                }
                await session.projects.autosave(currentProject.id);
                await reload();
              })
            }
          />
        ))}
        <Button
          label="Copy effects"
          tone="secondary"
          onPress={() =>
            void run(async () => {
              copiedEffects = await session.studio.copyEffects(currentProject.id, clip.id);
            })
          }
        />
        <Button
          label="Paste effects"
          tone="secondary"
          disabled={copiedEffects.length === 0}
          onPress={() =>
            void run(async () => {
              await session.studio.pasteEffects(currentProject.id, clip.id, copiedEffects);
              await session.projects.autosave(currentProject.id);
              await reload();
            })
          }
        />
      </Row>
      {stack.map((effect, index) => (
        <Row key={effect.id}>
          <Button
            label={`${index + 1}. ${effect.kind} ${Math.round(effect.intensity * 100)}%`}
            tone={selected?.id === effect.id ? 'primary' : 'secondary'}
            onPress={() => setSelectedId(effect.id)}
          />
          <Button
            label="Up"
            tone="secondary"
            disabled={index === 0}
            onPress={() =>
              void run(async () => {
                const next = reorderStack(stack, index, index - 1);
                await session.studio.reorderEffects(
                  currentProject.id,
                  clip.id,
                  next.map((item) => item.id)
                );
                await reload();
              })
            }
          />
          <Button
            label="Down"
            tone="secondary"
            disabled={index === stack.length - 1}
            onPress={() =>
              void run(async () => {
                const next = reorderStack(stack, index, index + 1);
                await session.studio.reorderEffects(
                  currentProject.id,
                  clip.id,
                  next.map((item) => item.id)
                );
                await reload();
              })
            }
          />
        </Row>
      ))}
      {selected ? (
        <>
          <Row>
            <Button
              label={selected.enabled ? 'Enabled' : 'Disabled'}
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  await session.studio.updateEffect(selected.id, { enabled: selected.enabled ? 0 : 1 });
                  await reload();
                })
              }
            />
            {[0.25, 0.5, 0.75, 1].map((intensity) => (
              <Button
                key={intensity}
                label={`${Math.round(intensity * 100)}%`}
                tone="secondary"
                onPress={() =>
                  void run(async () => {
                    await session.studio.updateEffect(selected.id, { intensity: clampIntensity(intensity) });
                    await reload();
                  })
                }
              />
            ))}
            <Button
              label="Intensity keyframe"
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  await session.studio.addKeyframe({
                    project_id: currentProject.id,
                    clip_id: clip.id,
                    effect_id: selected.id,
                    property: 'intensity',
                    time_us: Math.max(0, timeline.playheadUs - clip.start_us),
                    value_json: JSON.stringify(selected.intensity),
                    interpolation: 'linear',
                    curve_json: '{}',
                  });
                  await session.projects.autosave(currentProject.id);
                })
              }
            />
            <Button
              label="Delete effect"
              tone="danger"
              onPress={() =>
                void run(async () => {
                  await session.studio.deleteEffect(selected.id);
                  await reload();
                })
              }
            />
          </Row>
          <EffectParamButtons
            kind={selected.kind as EffectKind}
            params={JSON.parse(selected.params_json || '{}') as Record<string, number | string>}
            onChange={(params) =>
              void run(async () => {
                await session.studio.updateEffect(selected.id, { params_json: JSON.stringify(params) });
                await reload();
              })
            }
          />
        </>
      ) : (
        <Subtitle>Add an effect to edit intensity, parameters, and keyframes.</Subtitle>
      )}
      <Subtitle>
        Motion blur uses a multi-tap directional shader driven by angle and distance. Optical-flow motion blur is not
        available on this pipeline.
      </Subtitle>
    </Card>
  );
}

function EffectParamButtons({
  kind,
  params,
  onChange,
}: {
  kind: EffectKind;
  params: Record<string, number | string>;
  onChange: (params: Record<string, number | string>) => void;
}) {
  const bump = (key: string, delta: number) => {
    const current = Number(params[key] ?? EFFECT_DEFAULTS[kind][key] ?? 0);
    onChange({ ...params, [key]: current + delta });
  };
  return (
    <Row>
      {Object.keys(EFFECT_DEFAULTS[kind]).map((key) =>
        key === 'mode' ? (
          <>
            <Button key="barrel" label="Barrel" tone="secondary" onPress={() => onChange({ ...params, mode: 'barrel' })} />
            <Button key="wave" label="Wave" tone="secondary" onPress={() => onChange({ ...params, mode: 'wave' })} />
          </>
        ) : (
          <Button key={key} label={`${key} +`} tone="secondary" onPress={() => bump(key, key === 'samples' || key === 'size' ? 1 : 0.05)} />
        )
      )}
    </Row>
  );
}
