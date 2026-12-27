import { SqlClient } from '../db/sqlClient';
import { createId, nowIso } from '../domain/ids';
import { AuditStatus } from '../domain/types';
import { computeReadiness, ReadinessReport } from './readiness';

export type AuditFeatureRow = {
  id: string;
  module: string;
  name: string;
  description: string;
  status: AuditStatus;
  evidence: string | null;
  updated_at: string;
};

export class DasService {
  constructor(private readonly db: SqlClient) {}

  async listFeatures(module?: string): Promise<AuditFeatureRow[]> {
    if (module) {
      return this.db.all<AuditFeatureRow>(
        'SELECT * FROM audit_features WHERE module = ? ORDER BY module, name',
        [module]
      );
    }
    return this.db.all<AuditFeatureRow>('SELECT * FROM audit_features ORDER BY module, name');
  }

  async setStatus(featureId: string, status: AuditStatus, evidence?: string): Promise<void> {
    if (status === 'VERIFIED') {
      const passed = await this.hasPassingTest(featureId);
      if (!passed) {
        throw new Error(`Cannot mark ${featureId} VERIFIED without a passing test result`);
      }
    }
    await this.db.run(
      'UPDATE audit_features SET status = ?, evidence = COALESCE(?, evidence), updated_at = ? WHERE id = ?',
      [status, evidence ?? null, nowIso(), featureId]
    );
  }

  async recordTest(featureId: string, name: string, passed: boolean, details: string): Promise<void> {
    const testId = createId('tst');
    const timestamp = nowIso();
    await this.db.run(
      'INSERT INTO audit_tests (id, feature_id, name, kind, command, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [testId, featureId, name, 'unit', 'jest', timestamp]
    );
    await this.db.run(
      'INSERT INTO audit_results (id, test_id, status, details, ran_at) VALUES (?, ?, ?, ?, ?)',
      [createId('res'), testId, passed ? 'passed' : 'failed', details, timestamp]
    );
    if (passed) {
      await this.setStatus(featureId, 'VERIFIED', details);
    }
  }

  async readiness(): Promise<ReadinessReport> {
    const features = await this.listFeatures();
    return computeReadiness(features);
  }

  async addBug(title: string, details: string, featureId?: string): Promise<void> {
    const timestamp = nowIso();
    await this.db.run(
      `INSERT INTO bug_reports (id, feature_id, title, details, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'open', ?, ?)`,
      [createId('bug'), featureId ?? null, title, details, timestamp, timestamp]
    );
  }

  async listBugs(): Promise<Array<{ id: string; feature_id: string | null; title: string; details: string; status: string; created_at: string }>> {
    return this.db.all('SELECT * FROM bug_reports ORDER BY created_at DESC');
  }

  async listTestHistory(): Promise<Array<{ id: string; feature_id: string; name: string; status: string; details: string | null; ran_at: string }>> {
    return this.db.all(
      `SELECT audit_tests.id, audit_tests.feature_id, audit_tests.name, audit_results.status, audit_results.details, audit_results.ran_at
       FROM audit_tests
       INNER JOIN audit_results ON audit_results.test_id = audit_tests.id
       ORDER BY audit_results.ran_at DESC`
    );
  }

  async failedTestCount(): Promise<number> {
    const row = await this.db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM audit_results WHERE status = 'failed'`
    );
    return row?.count ?? 0;
  }

  private async hasPassingTest(featureId: string): Promise<boolean> {
    const row = await this.db.get<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM audit_results
       INNER JOIN audit_tests ON audit_tests.id = audit_results.test_id
       WHERE audit_tests.feature_id = ? AND audit_results.status = 'passed'`,
      [featureId]
    );
    return (row?.count ?? 0) > 0;
  }
}
