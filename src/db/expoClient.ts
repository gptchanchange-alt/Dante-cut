import * as SQLite from 'expo-sqlite';

import { SqlClient, SqlRunResult, toSqlParams } from './sqlClient';

export class ExpoSqlClient implements SqlClient {
  private constructor(private readonly db: SQLite.SQLiteDatabase) {}

  static async open(name = 'dante-cut.db'): Promise<ExpoSqlClient> {
    const db = await SQLite.openDatabaseAsync(name);
    await db.execAsync('PRAGMA foreign_keys = ON');
    await db.execAsync('PRAGMA journal_mode = WAL');
    return new ExpoSqlClient(db);
  }

  async exec(sql: string): Promise<void> {
    await this.db.execAsync(sql);
  }

  async run(sql: string, params: unknown[] = []): Promise<SqlRunResult> {
    const result = await this.db.runAsync(sql, toSqlParams(params));
    return {
      changes: result.changes,
      lastInsertRowId: result.lastInsertRowId,
    };
  }

  async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.db.getAllAsync<T>(sql, toSqlParams(params));
  }

  async get<T>(sql: string, params: unknown[] = []): Promise<T | null> {
    return (await this.db.getFirstAsync<T>(sql, toSqlParams(params))) ?? null;
  }

  async withTransaction<T>(fn: () => Promise<T>): Promise<T> {
    let result!: T;
    await this.db.withTransactionAsync(async () => {
      result = await fn();
    });
    return result;
  }

  async close(): Promise<void> {
    await this.db.closeAsync();
  }
}
