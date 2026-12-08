import { sql } from "./db";

// App-wide settings in Postgres: table app_settings, one row per key (shared
// with the generated session secret in app-secret.ts).

async function ensureTable() {
  await sql()`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
}

/** The raw text of a setting, or null when it isn't set. */
export async function getSettingText(key: string): Promise<string | null> {
  await ensureTable();
  const [row] = await sql()`SELECT value FROM app_settings WHERE key = ${key}`;
  return row ? String(row.value) : null;
}

/** Adds the key, or replaces its value. `onlyIfMissing` keeps an existing value (first writer wins). */
export async function setSettingText(key: string, value: string, { onlyIfMissing = false } = {}): Promise<void> {
  await ensureTable();
  if (onlyIfMissing) {
    await sql()`INSERT INTO app_settings (key, value) VALUES (${key}, ${value}) ON CONFLICT (key) DO NOTHING`;
    return;
  }
  await sql()`
    INSERT INTO app_settings (key, value) VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
}

export async function deleteSetting(key: string): Promise<void> {
  await ensureTable();
  await sql()`DELETE FROM app_settings WHERE key = ${key}`;
}
