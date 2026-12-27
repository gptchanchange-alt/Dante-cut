import { AuditStatus } from '../domain/types';

export type FeatureStatusRow = {
  id: string;
  status: AuditStatus;
};

export type ReadinessReport = {
  total: number;
  verified: number;
  blocked: number;
  byStatus: Record<AuditStatus, number>;
  readinessRatio: number;
  ready: boolean;
};

const EMPTY_COUNTS: Record<AuditStatus, number> = {
  'NOT STARTED': 0,
  'IN PROGRESS': 0,
  'UI COMPLETE': 0,
  'CODE COMPLETE': 0,
  'BUILD PASSED': 0,
  'FUNCTIONALLY TESTED': 0,
  VERIFIED: 0,
  BLOCKED: 0,
};

export function computeReadiness(features: FeatureStatusRow[]): ReadinessReport {
  const byStatus = { ...EMPTY_COUNTS };
  for (const feature of features) {
    byStatus[feature.status] += 1;
  }
  const total = features.length;
  const verified = byStatus.VERIFIED;
  return {
    total,
    verified,
    blocked: byStatus.BLOCKED,
    byStatus,
    readinessRatio: total === 0 ? 0 : verified / total,
    ready: total > 0 && verified === total && byStatus.BLOCKED === 0,
  };
}

export function canMarkVerified(status: AuditStatus, testsPassed: boolean): boolean {
  return testsPassed && (status === 'FUNCTIONALLY TESTED' || status === 'VERIFIED' || status === 'BUILD PASSED');
}
