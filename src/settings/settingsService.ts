import { SqlClient } from '../db/sqlClient';
import { nowIso } from '../domain/ids';

export class SettingsService {
  constructor(private readonly db: SqlClient) {}

  async get(key: string, fallback = ''): Promise<string> {
    const row = await this.db.get<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [key]);
    return row?.value ?? fallback;
  }

  async set(key: string, value: string): Promise<void> {
    await this.db.run(
      'INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)',
      [key, value, nowIso()]
    );
  }

  async all(): Promise<Array<{ key: string; value: string }>> {
    return this.db.all('SELECT key, value FROM app_settings ORDER BY key');
  }
}
