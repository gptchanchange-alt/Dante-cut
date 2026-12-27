import { useEffect, useState } from 'react';

import { useAppState } from '../../app/AppState';
import { ClipRecord } from '../../domain/types';
import { evaluateMotion } from '../../motion/keyframeEngine';
import { InterpolationMode } from '../../motion/interpolation';
import { KeyframeRecord } from '../../studio/studioService';
import { Button, Card, Row, Subtitle } from '../../ui/primitives';

const PROPERTIES = ['posX', 'posY', 'scaleX', 'scaleY', 'rotation', 'opacity', 'volume', 'speed'] as const;
const MODES: InterpolationMode[] = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'cubic-bezier'];

let copiedKeyframes: KeyframeRecord[] = [];

export function MotionStudio({ clip }: { clip: ClipRecord | null }) {
  const { session, currentProject, timeline, run } = useAppState();
  const [keyframes, setKeyframes] = useState<KeyframeRecord[]>([]);
  const [property, setProperty] = useState<(typeof PROPERTIES)[number]>('opacity');
  const [mode, setMode] = useState<InterpolationMode>('ease-in-out');
  const [handles, setHandles] = useState({ x1: 0.42, y1: 0, x2: 0.58, y2: 1 });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reload = async () => {
    if (!session || !currentProject || !clip) {
      setKeyframes([]);
      return;
    }
    setKeyframes(await session.studio.listKeyframes(currentProject.id, clip.id));
  };

  useEffect(() => {
    void reload();
  }, [session, currentProject?.id, clip?.id, timeline?.playheadUs]);

  if (!session || !currentProject || !timeline) return null;
  if (!clip) {
    return (
      <Card>
        <Subtitle>Select a clip to edit motion keyframes.</Subtitle>
      </Card>
    );
  }

  const localUs = Math.max(0, timeline.playheadUs - clip.start_us);
  const sample = evaluateMotion(keyframes, localUs, {
    posX: 0.5,
    posY: 0.5,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: clip.opacity,
    volume: clip.volume,
    speed: clip.speed,
  });
  const selected = keyframes.find((row) => row.id === selectedId) ?? null;

  const currentValue = (): number => {
    if (property === 'opacity') return clip.opacity;
    if (property === 'volume') return clip.volume;
    if (property === 'speed') return clip.speed;
    return sample[property] ?? 0;
  };

  return (
    <Card>
      <Subtitle>Motion & Keyframe Engine</Subtitle>
      <Row>
        {PROPERTIES.map((item) => (
          <Button key={item} label={item} tone={property === item ? 'primary' : 'secondary'} onPress={() => setProperty(item)} />
        ))}
      </Row>
      <Row>
        {MODES.map((item) => (
          <Button key={item} label={item} tone={mode === item ? 'primary' : 'secondary'} onPress={() => setMode(item)} />
        ))}
      </Row>
      {mode === 'cubic-bezier' ? (
        <Row>
          {(['x1', 'y1', 'x2', 'y2'] as const).map((key) => (
            <Button
              key={key}
              label={`${key} ${handles[key].toFixed(2)}`}
              tone="secondary"
              onPress={() => setHandles((current) => ({ ...current, [key]: Math.min(1, Math.max(0, current[key] + 0.05)) }))}
            />
          ))}
        </Row>
      ) : null}
      <Row>
        <Button
          label="Add keyframe at playhead"
          onPress={() =>
            void run(async () => {
              await session.studio.addKeyframe({
                project_id: currentProject.id,
                clip_id: clip.id,
                effect_id: null,
                property,
                time_us: localUs,
                value_json: JSON.stringify(currentValue()),
                interpolation: mode,
                curve_json: JSON.stringify(handles),
              });
              await session.projects.autosave(currentProject.id);
              await reload();
            })
          }
        />
        <Button
          label="Copy keyframes"
          tone="secondary"
          onPress={() => {
            copiedKeyframes = keyframes;
          }}
        />
        <Button
          label="Paste keyframes"
          tone="secondary"
          disabled={copiedKeyframes.length === 0}
          onPress={() =>
            void run(async () => {
              for (const keyframe of copiedKeyframes) {
                await session.studio.addKeyframe({
                  ...keyframe,
                  clip_id: clip.id,
                  project_id: currentProject.id,
                });
              }
              await reload();
            })
          }
        />
      </Row>
      {keyframes.map((keyframe) => (
        <Row key={keyframe.id}>
          <Button
            label={`${keyframe.property} @ ${keyframe.time_us} ${keyframe.interpolation}`}
            tone={selectedId === keyframe.id ? 'primary' : 'secondary'}
            onPress={() => setSelectedId(keyframe.id)}
          />
        </Row>
      ))}
      {selected ? (
        <Row>
          <Button
            label="Move -1f"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                await session.studio.updateKeyframe(selected.id, { time_us: Math.max(0, selected.time_us - 33_333) });
                await reload();
              })
            }
          />
          <Button
            label="Move +1f"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                await session.studio.updateKeyframe(selected.id, { time_us: selected.time_us + 33_333 });
                await reload();
              })
            }
          />
          <Button
            label="Value +"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                const value = Number(JSON.parse(selected.value_json));
                await session.studio.updateKeyframe(selected.id, { value_json: JSON.stringify((Number.isFinite(value) ? value : 0) + 0.05) });
                await reload();
              })
            }
          />
          <Button
            label="Apply curve"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                await session.studio.updateKeyframe(selected.id, { interpolation: mode, curve_json: JSON.stringify(handles) });
                await reload();
              })
            }
          />
          <Button
            label="Delete"
            tone="danger"
            onPress={() =>
              void run(async () => {
                await session.studio.deleteKeyframe(selected.id);
                await reload();
              })
            }
          />
        </Row>
      ) : null}
      <Subtitle>
        Playhead sample · opacity {sample.opacity.toFixed(2)} · volume {sample.volume.toFixed(2)} · speed {sample.speed.toFixed(2)} ·
        pos {sample.posX.toFixed(2)},{sample.posY.toFixed(2)}
      </Subtitle>
    </Card>
  );
}
