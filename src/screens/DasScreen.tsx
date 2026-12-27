import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { useAppState } from '../app/AppState';
import { checkArchitecture, checkDependencies, checkIntegrity, CheckResult, releaseChecklist } from '../das/checkers';
import { AuditFeatureRow } from '../das/dasService';
import { ReadinessReport } from '../das/readiness';
import { AUDIT_STATUSES } from '../domain/types';
import { StatusBadge } from '../ui/icons';
import { Button, Card, Field, Row, Subtitle, Title } from '../ui/primitives';
import { useSafeAreaPadding } from '../ui/safeArea';
import { colors } from '../ui/theme';

export function DasScreen() {
  const { session, run } = useAppState();
  const safe = useSafeAreaPadding();
  const [features, setFeatures] = useState<AuditFeatureRow[]>([]);
  const [readiness, setReadiness] = useState<ReadinessReport | null>(null);
  const [checks, setChecks] = useState<CheckResult[]>([]);
  const [failedTests, setFailedTests] = useState(0);
  const [bugs, setBugs] = useState<Array<{ id: string; title: string; status: string; details: string }>>([]);
  const [history, setHistory] = useState<Array<{ id: string; name: string; status: string; ran_at: string }>>([]);
  const [checklist, setChecklist] = useState<Array<{ id: string; label: string; done: boolean }>>([]);
  const [bugTitle, setBugTitle] = useState('');
  const [bugDetails, setBugDetails] = useState('');

  const refresh = async () => {
    if (!session) return;
    setFeatures(await session.das.listFeatures());
    setReadiness(await session.das.readiness());
    setChecks([
      await checkDependencies(session.db),
      await checkArchitecture(session.db),
      await checkIntegrity(session.db),
    ]);
    setFailedTests(await session.das.failedTestCount());
    setBugs(await session.das.listBugs());
    setHistory(await session.das.listTestHistory());
    setChecklist((await releaseChecklist(session.das)).items);
  };

  useEffect(() => {
    void refresh();
  }, [session]);

  const incomplete = features.filter((feature) => feature.status !== 'VERIFIED' && feature.status !== 'BLOCKED').length;
  const completed = features.filter((feature) =>
    ['CODE COMPLETE', 'BUILD PASSED', 'FUNCTIONALLY TESTED', 'VERIFIED'].includes(feature.status)
  ).length;

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 + safe.bottom }}>
      <Title icon="shield-checkmark">Dante Development Audit System</Title>
      <Subtitle>
        Release readiness is computed only from features marked VERIFIED after a passing test result.
        UI screens alone never increase readiness.
      </Subtitle>
      {readiness ? (
        <Card>
          <Subtitle>
            Planned {readiness.total} · completed {completed} · verified {readiness.verified} · incomplete {incomplete} ·
            blocked {readiness.blocked} · failed tests {failedTests} · open bugs {bugs.filter((bug) => bug.status === 'open').length}
          </Subtitle>
          <Subtitle>Honest readiness {(readiness.readinessRatio * 100).toFixed(1)}% (VERIFIED / planned)</Subtitle>
          {AUDIT_STATUSES.map((status) => (
            <Row key={status}>
              <StatusBadge status={status} />
              <Subtitle>{readiness.byStatus[status]}</Subtitle>
            </Row>
          ))}
        </Card>
      ) : null}
      <Card>
        <Subtitle>Dependency, architecture, and integrity checkers</Subtitle>
        {checks.map((check) => (
          <Row key={check.name}>
            <StatusBadge status={check.ok ? 'pass' : 'fail'} />
            <Subtitle>
              {check.name}: {check.details}
            </Subtitle>
          </Row>
        ))}
        <Button label="Re-run checkers" tone="secondary" onPress={() => void run(refresh)} />
      </Card>
      <Card>
        <Subtitle>Release checklist</Subtitle>
        {checklist.map((item) => (
          <Row key={item.id}>
            <StatusBadge status={item.done ? 'done' : 'open'} />
            <Subtitle>{item.label}</Subtitle>
          </Row>
        ))}
      </Card>
      <Card>
        <Subtitle>Bug tracker</Subtitle>
        <Field value={bugTitle} onChangeText={setBugTitle} placeholder="Bug title" />
        <Field value={bugDetails} onChangeText={setBugDetails} placeholder="Details" />
        <Button
          label="Record bug"
          onPress={() =>
            void run(async () => {
              if (!session || !bugTitle.trim()) return;
              await session.das.addBug(bugTitle.trim(), bugDetails.trim() || bugTitle.trim());
              setBugTitle('');
              setBugDetails('');
              await refresh();
            })
          }
        />
        {bugs.map((bug) => (
          <Row key={bug.id}>
            <StatusBadge status={bug.status} />
            <Subtitle>{bug.title}</Subtitle>
          </Row>
        ))}
      </Card>
      <Card>
        <Subtitle>Test history</Subtitle>
        {history.slice(0, 20).map((row) => (
          <Row key={`${row.id}-${row.ran_at}`}>
            <StatusBadge status={row.status} />
            <Subtitle>
              {row.name} · {row.ran_at}
            </Subtitle>
          </Row>
        ))}
      </Card>
      {features.map((feature) => (
        <Card key={feature.id}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{feature.name}</Text>
          <Row>
            <Subtitle>{feature.module}</Subtitle>
            <StatusBadge status={feature.status} />
          </Row>
          {feature.evidence ? <Subtitle>{feature.evidence}</Subtitle> : null}
        </Card>
      ))}
    </ScrollView>
  );
}
