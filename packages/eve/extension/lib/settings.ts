import { appendRow, readTable, serialized, type TabSpec, updateCells } from "./sheets";

// Small key → JSON store for app-wide settings: the "Settings" tab of the
// spreadsheet (shared with the generated session secret in app-secret.ts).
// The first row with a key wins; a deleted key keeps its row with an empty value.

export const SETTINGS_TAB: TabSpec = { title: "Settings", columns: ["key", "value", "updated_at"] };

async function findRow(key: string, fresh: boolean) {
  const table = await readTable(SETTINGS_TAB, { fresh });
  return { table, row: table.rows.find((row) => String(row.values.key ?? "") === key) };
}

/** The raw text of a setting, or null when it isn't set. */
export async function getSettingText(key: string, { fresh = false }: { fresh?: boolean } = {}): Promise<string | null> {
  const { row } = await findRow(key, fresh);
  const value = row?.values.value;
  return value === null || value === undefined || value === "" ? null : String(value);
}

export async function getSetting<T>(key: string): Promise<T | null> {
  const text = await getSettingText(key);
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** Adds a row for the key, or replaces its value. `onlyIfMissing` keeps an existing value. */
export async function setSettingText(key: string, value: string, { onlyIfMissing = false } = {}): Promise<void> {
  await serialized(SETTINGS_TAB, async () => {
    const { table, row } = await findRow(key, true);
    const now = new Date().toISOString();
    if (!row) {
      await appendRow(SETTINGS_TAB, table.headers, { key, value, updated_at: now });
      return;
    }
    if (onlyIfMissing && row.values.value !== null && row.values.value !== "") return;
    await updateCells(SETTINGS_TAB, table.headers, [{ rowNumber: row.rowNumber, values: { value, updated_at: now } }]);
  });
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await setSettingText(key, JSON.stringify(value));
}

export async function deleteSetting(key: string): Promise<void> {
  await serialized(SETTINGS_TAB, async () => {
    const { table, row } = await findRow(key, true);
    if (!row) return;
    await updateCells(SETTINGS_TAB, table.headers, [
      { rowNumber: row.rowNumber, values: { value: "", updated_at: new Date().toISOString() } },
    ]);
  });
}
