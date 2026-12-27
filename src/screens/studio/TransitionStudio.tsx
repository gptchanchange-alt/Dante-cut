import { useEffect, useState } from 'react';

import { useAppState } from '../../app/AppState';
import { ClipRecord } from '../../domain/types';
import { TransitionRecord } from '../../studio/studioService';
import {
  TRANSITION_KINDS,
  TRANSITION_PRESETS,
  TransitionKind,
  evaluateTransition,
  validateTransitionOverlap,
} from '../../transitions/engine';
import { toTransitionSpec } from '../../preview/previewEvaluation';
import { Button, Card, Row, Subtitle } from '../../ui/primitives';

export function TransitionStudio({ clip }: { clip: ClipRecord | null }) {
  const { session, currentProject, timeline, run } = useAppState();
  const [rows, setRows] = useState<TransitionRecord[]>([]);
  const [kind, setKind] = useState<TransitionKind>('cross-dissolve');
  const [durationUs, setDurationUs] = useState(500_000);

  const reload = async () => {
    if (!session || !currentProject || !timeline) return;
    setRows(await session.studio.listTransitions(currentProject.id, timeline.sequenceId));
  };

  useEffect(() => {
    void reload();
  }, [session, currentProject?.id, timeline?.sequenceId, timeline?.playheadUs]);

  if (!session || !currentProject || !timeline) return null;

  const ordered = [...timeline.clips].sort((a, b) => a.start_us - b.start_us);
  const outgoing = clip ?? ordered[0] ?? null;
  const incoming = outgoing ? ordered.find((item) => item.start_us >= outgoing.start_us + outgoing.duration_us - 1 && item.id !== outgoing.id) : null;

  return (
    <Card>
      <Subtitle>Transition Studio</Subtitle>
      <Row>
        {TRANSITION_KINDS.map((item) => (
          <Button key={item} label={item} tone={kind === item ? 'primary' : 'secondary'} onPress={() => setKind(item)} />
        ))}
      </Row>
      <Row>
        {[250_000, 500_000, 1_000_000].map((value) => (
          <Button key={value} label={`${value / 1000} ms`} tone={durationUs === value ? 'primary' : 'secondary'} onPress={() => setDurationUs(value)} />
        ))}
        {TRANSITION_PRESETS.map((preset) => (
          <Button
            key={preset.id}
            label={preset.name}
            tone="secondary"
            onPress={() => {
              setKind(preset.kind);
              setDurationUs(preset.durationUs);
            }}
          />
        ))}
      </Row>
      <Button
        label="Add transition at clip boundary"
        disabled={!outgoing || !incoming}
        onPress={() =>
          outgoing &&
          incoming &&
          void run(async () => {
            const spec = {
              id: 'pending',
              kind,
              durationUs,
              fromClipId: outgoing.id,
              toClipId: incoming.id,
              cutUs: incoming.start_us,
              params: { direction: 'left' as const, softness: 0.08 },
            };
            validateTransitionOverlap(spec, outgoing, incoming);
            await session.studio.addTransition({
              project_id: currentProject.id,
              sequence_id: timeline.sequenceId,
              from_clip_id: outgoing.id,
              to_clip_id: incoming.id,
              kind,
              duration_us: durationUs,
              params_json: JSON.stringify(spec.params),
            });
            await session.projects.autosave(currentProject.id);
            await reload();
          })
        }
      />
      {rows.map((row) => {
        const spec = toTransitionSpec(row, timeline);
        const evaluation = spec ? evaluateTransition(spec, timeline.playheadUs) : null;
        return (
          <Row key={row.id}>
            <Subtitle>
              {row.kind} · {row.duration_us / 1000} ms · playhead {evaluation?.active ? `${Math.round(evaluation.progress * 100)}%` : 'idle'}
            </Subtitle>
            <Button
              label="Duration +"
              tone="secondary"
              onPress={() =>
                void run(async () => {
                  await session.studio.updateTransition(row.id, { duration_us: row.duration_us + 100_000 });
                  await reload();
                })
              }
            />
            <Button
              label="Keyframe progress"
              tone="secondary"
              onPress={() =>
                outgoing &&
                void run(async () => {
                  await session.studio.addKeyframe({
                    project_id: currentProject.id,
                    clip_id: outgoing.id,
                    effect_id: null,
                    property: `transition:${row.id}`,
                    time_us: Math.max(0, timeline.playheadUs - outgoing.start_us),
                    value_json: JSON.stringify(evaluation?.progress ?? 0),
                    interpolation: 'ease-in-out',
                    curve_json: '{}',
                  });
                })
              }
            />
            <Button
              label="Delete"
              tone="danger"
              onPress={() =>
                void run(async () => {
                  await session.studio.deleteTransition(row.id);
                  await reload();
                })
              }
            />
          </Row>
        );
      })}
      <Subtitle>
        Preview evaluates the transition at the playhead and runs the matching GLSL hook. Two-source dissolve compositing is completed in the Phase 10 export pipeline.
      </Subtitle>
    </Card>
  );
}
