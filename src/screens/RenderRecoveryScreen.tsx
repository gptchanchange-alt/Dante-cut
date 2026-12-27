import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';

import { useAppState } from '../app/AppState';
import { RenderJobRecord } from '../export/exportService';
import { recoveryMessage, RESTART_POLICY } from '../export/recovery';
import { Button, Card, Subtitle, Title } from '../ui/primitives';
import { useSafeAreaPadding } from '../ui/safeArea';

export function RenderRecoveryScreen() {
  const { session, currentProject, run } = useAppState();
  const safe = useSafeAreaPadding();
  const [jobs, setJobs] = useState<RenderJobRecord[]>([]);
  const [status, setStatus] = useState('Recovery reads render_jobs and render_checkpoints.');

  const refresh = async () => {
    if (!session) return;
    setJobs(await session.exports.listJobs(currentProject?.id));
  };

  useEffect(() => {
    void refresh();
  }, [session, currentProject?.id]);

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingTop: safe.top + 8, paddingBottom: 32 + safe.bottom }}>
      <Title icon="refresh">Render Recovery</Title>
      <Subtitle>
        Failed, cancelled, and storage-full jobs stay in SQLite. Media3 Transformer cannot resume a partial
        file, so retry uses {RESTART_POLICY}. Project edits are preserved after a failed export.
      </Subtitle>
      {jobs.map((job) => (
        <Card key={job.id}>
          <Subtitle>
            {job.status} · {(job.progress * 100).toFixed(0)}% · {job.output_uri ?? 'no output'}
          </Subtitle>
          <Subtitle>Restart policy: {job.restart_policy ?? RESTART_POLICY}</Subtitle>
          {job.error_code ? <Subtitle>Error code: {job.error_code}</Subtitle> : null}
          {job.error_message ? <Subtitle>{job.error_message}</Subtitle> : null}
          {job.status === 'failed' || job.status === 'cancelled' ? (
            <Button
              label="Retry from beginning"
              icon="refresh"
              onPress={() =>
                void run(async () => {
                  if (!session) return;
                  const retried = await session.exports.retryJob(job.id);
                  if (job.output_uri) {
                    await session.exports.cleanupTemp([job.output_uri]);
                  }
                  setStatus(
                    recoveryMessage({
                      code: job.error_code ?? 'EXPORT_FAILED',
                      message: retried.error_message ?? 'Retry queued',
                      restartPolicy: RESTART_POLICY,
                      retryable: true,
                    })
                  );
                  await refresh();
                })
              }
            />
          ) : null}
          <Button
            label="Show checkpoints"
            tone="secondary"
            onPress={() =>
              void run(async () => {
                if (!session) return;
                const checkpoints = await session.exports.listCheckpoints(job.id);
                setStatus(
                  checkpoints.length === 0
                    ? 'No checkpoints stored. Transformer still restarts from the beginning.'
                    : `${checkpoints.length} checkpoint record(s). These log job state; they do not resume a partial MP4.`
                );
              })
            }
          />
        </Card>
      ))}
      {jobs.length === 0 ? <Subtitle>No render jobs are stored for this workspace.</Subtitle> : null}
      <Subtitle>{status}</Subtitle>
    </ScrollView>
  );
}
