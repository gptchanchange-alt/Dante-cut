import * as SQLite from 'expo-sqlite';

export type SqliteProbeResult = {
  databaseName: string;
  rowCount: number;
  journalMode: string;
};

const DATABASE_NAME = 'dante-cut-phase1.db';

export async function probeSqlite(): Promise<SqliteProbeResult> {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
  try {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS phase1_probe (
        id INTEGER PRIMARY KEY NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
    await db.runAsync(
      'INSERT INTO phase1_probe (note, created_at) VALUES (?, ?)',
      'phase1-native-validation',
      new Date().toISOString()
    );
    const countRow = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM phase1_probe'
    );
    const journalRow = await db.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode');
    return {
      databaseName: DATABASE_NAME,
      rowCount: countRow?.count ?? 0,
      journalMode: journalRow?.journal_mode ?? 'unknown',
    };
  } finally {
    await db.closeAsync();
  }
}
