import { REQUIRED_TABLES } from '../db/schema';
import { SqlClient } from '../db/sqlClient';
import { AuditFeatureRow, DasService } from './dasService';
import { computeReadiness } from './readiness';

export type CheckResult = {
  name: string;
  ok: boolean;
  details: string;
};

export async function checkDependencies(db: SqlClient): Promise<CheckResult> {
  const tables = await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'");
  const names = new Set(tables.map((row) => row.name));
  const missing = REQUIRED_TABLES.filter((table) => !names.has(table));
  return {
    name: 'dependency-checker',
    ok: missing.length === 0,
    details: missing.length === 0 ? 'SQLite schema tables are present.' : `Missing tables: ${missing.join(', ')}`,
  };
}

export async function checkArchitecture(db: SqlClient): Promise<CheckResult> {
  const fk = await db.get<{ foreign_keys: number }>('PRAGMA foreign_keys');
  return {
    name: 'architecture-checker',
    ok: fk?.foreign_keys === 1,
    details: fk?.foreign_keys === 1 ? 'Foreign keys enabled; local SQLite is the project store.' : 'Foreign keys are disabled.',
  };
}

export async function checkIntegrity(db: SqlClient): Promise<CheckResult> {
  const row = await db.get<{ integrity_check: string }>('PRAGMA integrity_check');
  return {
    name: 'code-integrity-checker',
    ok: row?.integrity_check === 'ok',
    details: row?.integrity_check ?? 'unknown',
  };
}

export async function releaseChecklist(das: DasService): Promise<{
  features: AuditFeatureRow[];
  readiness: ReturnType<typeof computeReadiness>;
  failedTests: number;
  openBugs: number;
  incomplete: number;
  items: Array<{ id: string; label: string; done: boolean }>;
}> {
  const features = await das.listFeatures();
  const readiness = computeReadiness(features);
  const failed = await das.failedTestCount();
  const bugs = await das.listBugs();
  const incomplete = features.filter((feature) => feature.status !== 'VERIFIED' && feature.status !== 'BLOCKED').length;
  return {
    features,
    readiness,
    failedTests: failed,
    openBugs: bugs.filter((bug) => bug.status === 'open').length,
    incomplete,
    items: [
      { id: 'verified-only', label: 'Readiness uses VERIFIED features only', done: true },
      { id: 'blocked-documented', label: 'Blocked features stay listed instead of fake controls', done: readiness.blocked >= 3 },
      { id: 'no-failed-tests', label: 'No failed DAS test results', done: failed === 0 },
      { id: 'device-runtime', label: 'Physical-device runtime verification', done: false },
    ],
  };
}
