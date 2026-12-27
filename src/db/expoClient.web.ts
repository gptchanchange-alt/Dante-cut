import initSqlJs, { Database, SqlJsStatic } from 'sql.js';

import { SqlClient, SqlRunResult, toSqlParams } from './sqlClient';

const STORAGE_KEY = 'dante-cut-web-sqlite-v1';

let sqlModule: SqlJsStatic | null = null;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function loadSql(): Promise<SqlJsStatic> {
  if (sqlModule) return sqlModule;
  sqlModule = await initSqlJs({
    locateFile: (file) => `/${file}`,
  });
  return sqlModule;
}

export class ExpoSqlClient implements SqlClient {
  private inTransaction = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  private constructor(private readonly db: Database) {}

  static async open(_name = 'dante-cut.db'): Promise<ExpoSqlClient> {
    const SQL = await loadSql();
    let db: Database;
    try {
      const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
      db = saved ? new SQL.Database(base64ToBytes(saved)) : new SQL.Database();
    } catch {
      db = new SQL.Database();
    }
    db.run('PRAGMA foreign_keys = ON');
    return new ExpoSqlClient(db);
  }

  private persist(immediate = false): void {
    if (this.inTransaction || typeof localStorage === 'undefined') return;
    const write = () => {
      this.persistTimer = null;
      try {
        localStorage.setItem(STORAGE_KEY, bytesToBase64(this.db.export()));
      } catch {
        // Keep the in-memory database if persistence quota is exceeded.
      }
    };
    if (immediate) {
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      write();
      return;
    }
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(write, 120);
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
    this.persist();
  }

  async run(sql: string, params: unknown[] = []): Promise<SqlRunResult> {
    this.db.run(sql, toSqlParams(params) as never);
    const changes = this.db.getRowsModified();
    this.persist();
    return { changes, lastInsertRowId: 0 };
  }

  async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const statement = this.db.prepare(sql);
    try {
      statement.bind(toSqlParams(params) as never);
      const rows: T[] = [];
      while (statement.step()) {
        rows.push(statement.getAsObject() as T);
      }
      return rows;
    } finally {
      statement.free();
    }
  }

  async get<T>(sql: string, params: unknown[] = []): Promise<T | null> {
    const rows = await this.all<T>(sql, params);
    return rows[0] ?? null;
  }

  async withTransaction<T>(fn: () => Promise<T>): Promise<T> {
    this.db.run('BEGIN');
    this.inTransaction = true;
    try {
      const result = await fn();
      this.db.run('COMMIT');
      this.inTransaction = false;
      this.persist(true);
      return result;
    } catch (error) {
      this.db.run('ROLLBACK');
      this.inTransaction = false;
      throw error;
    }
  }

  async close(): Promise<void> {
    this.persist(true);
    this.db.close();
  }
}
