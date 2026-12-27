/**
 * @jest-environment node
 */

import { computeReadiness } from '../../das/readiness';
import { DasService } from '../../das/dasService';
import { NodeSqlClient } from '../nodeClient';
import {
  assertRequiredTables,
  foreignKeysEnabled,
  integrityCheck,
  migrateDatabase,
} from '../migrate';
import { REQUIRED_TABLES, SCHEMA_VERSION } from '../schema';

describe('SQLite schema and migrations', () => {
  let db: NodeSqlClient;

  beforeEach(async () => {
    db = new NodeSqlClient();
    await migrateDatabase(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it('enables foreign keys and creates all 21 required tables', async () => {
    expect(await foreignKeysEnabled(db)).toBe(true);
    await assertRequiredTables(db);
    expect(REQUIRED_TABLES).toHaveLength(21);
    expect(await integrityCheck(db)).toBe('ok');
    const version = await db.get<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'schema_version'"
    );
    expect(version?.value).toBe(String(SCHEMA_VERSION));
  });

  it('is idempotent when migrations run twice', async () => {
    await migrateDatabase(db);
    const rows = await db.all('SELECT version FROM schema_migrations');
    expect(rows).toHaveLength(5);
  });

  it('rejects clip rows that reference a missing track', async () => {
    await expect(
      db.run(
        `INSERT INTO clips (
          id, track_id, media_asset_id, name, start_us, duration_us, in_us, out_us, group_id,
          speed, opacity, volume, created_at, updated_at
        ) VALUES ('c1', 'missing', NULL, 'Clip', 0, 1000, 0, 1000, NULL, 1, 1, 1, 'now', 'now')`
      )
    ).rejects.toThrow();
  });

  it('seeds the DAS registry and computes readiness only from VERIFIED features', async () => {
    const das = new DasService(db);
    const features = await das.listFeatures();
    expect(features.length).toBeGreaterThan(50);
    const before = await das.readiness();
    expect(before.verified).toBeGreaterThan(0);
    expect(before.ready).toBe(false);
    expect(before.byStatus.BLOCKED).toBeGreaterThanOrEqual(1);
    expect(features.find((feature) => feature.id === 'subtitle.asr')?.status).toBe('BLOCKED');
    expect(features.find((feature) => feature.id === 'photo.background-removal')?.status).toBe('FUNCTIONALLY TESTED');

    const nativeFeature = features.find((feature) => feature.id === 'preview.playback');
    expect(nativeFeature?.status).toBe('BUILD PASSED');
    await expect(das.setStatus(nativeFeature!.id, 'VERIFIED')).rejects.toThrow(/passing test/);
    await das.recordTest(nativeFeature!.id, 'schema seed', true, 'unit test passed');
    const after = await das.readiness();
    expect(after.verified).toBe(before.verified + 1);

    const honest = computeReadiness([
      { id: 'a', status: 'UI COMPLETE' },
      { id: 'b', status: 'CODE COMPLETE' },
      { id: 'c', status: 'VERIFIED' },
    ]);
    expect(honest.readinessRatio).toBeCloseTo(1 / 3);
    expect(honest.ready).toBe(false);
  });
});
