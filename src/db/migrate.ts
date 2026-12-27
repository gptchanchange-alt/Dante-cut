import { refreshAuditRegistry } from '../das/featureRegistry';
import { nowIso } from '../domain/ids';
import { MIGRATION_V1, MIGRATION_V2, MIGRATION_V3, MIGRATION_V4, MIGRATION_V5, REQUIRED_TABLES, SCHEMA_VERSION } from './schema';
import { SqlClient } from './sqlClient';

export async function migrateDatabase(db: SqlClient): Promise<number> {
  await db.exec('PRAGMA foreign_keys = ON');
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const current = await db.get<{ version: number }>(
    'SELECT MAX(version) as version FROM schema_migrations'
  );
  let version = current?.version ?? 0;

  if (version < 1) {
    await db.withTransaction(async () => {
      await db.exec(MIGRATION_V1);
      await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [1, nowIso()]);
    });
    version = 1;
  }

  if (version < 2) {
    await db.withTransaction(async () => {
      await db.exec(MIGRATION_V2);
      await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [2, nowIso()]);
    });
    version = 2;
  }

  if (version < 3) {
    await db.withTransaction(async () => {
      await db.exec(MIGRATION_V3);
      await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [3, nowIso()]);
    });
    version = 3;
  }

  if (version < 4) {
    await db.withTransaction(async () => {
      await db.exec(MIGRATION_V4);
      await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [4, nowIso()]);
    });
    version = 4;
  }

  if (version < 5) {
    await db.withTransaction(async () => {
      await db.exec(MIGRATION_V5);
      await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [5, nowIso()]);
    });
    version = 5;
  }

  await db.run('UPDATE projects SET schema_version = ? WHERE schema_version < ?', [SCHEMA_VERSION, SCHEMA_VERSION]);
  await refreshAuditRegistry(db);
  await db.run('INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)', [
    'schema_version',
    String(SCHEMA_VERSION),
    nowIso(),
  ]);
  await db.exec('PRAGMA foreign_keys = ON');
  return SCHEMA_VERSION;
}

export async function seedAuditFeatures(db: SqlClient): Promise<void> {
  await refreshAuditRegistry(db);
}

export async function listTables(db: SqlClient): Promise<string[]> {
  const rows = await db.all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  return rows.map((row) => row.name);
}

export async function assertRequiredTables(db: SqlClient): Promise<void> {
  const tables = new Set(await listTables(db));
  const missing = REQUIRED_TABLES.filter((table) => !tables.has(table));
  if (missing.length > 0) {
    throw new Error(`Missing required tables: ${missing.join(', ')}`);
  }
}

export async function foreignKeysEnabled(db: SqlClient): Promise<boolean> {
  const row = await db.get<{ foreign_keys: number }>('PRAGMA foreign_keys');
  return row?.foreign_keys === 1;
}

export async function integrityCheck(db: SqlClient): Promise<string> {
  const row = await db.get<{ integrity_check: string }>('PRAGMA integrity_check');
  return row?.integrity_check ?? 'unknown';
}
