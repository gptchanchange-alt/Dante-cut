import { probeSqlite } from '../sqliteProbe';

jest.mock('expo-sqlite', () => {
  const rows: Array<{ note: string }> = [];
  return {
    openDatabaseAsync: jest.fn(async () => ({
      execAsync: jest.fn(async () => undefined),
      runAsync: jest.fn(async (_sql: string, note: string) => {
        rows.push({ note });
      }),
      getFirstAsync: jest.fn(async (sql: string) => {
        if (sql.includes('COUNT(*)')) {
          return { count: rows.length };
        }
        if (sql.includes('journal_mode')) {
          return { journal_mode: 'wal' };
        }
        return null;
      }),
      closeAsync: jest.fn(async () => undefined),
    })),
  };
});

describe('probeSqlite', () => {
  it('opens a local database, inserts a probe row, and reports journal mode', async () => {
    const result = await probeSqlite();
    expect(result.databaseName).toBe('dante-cut-phase1.db');
    expect(result.rowCount).toBeGreaterThan(0);
    expect(result.journalMode).toBe('wal');
  });
});
