import * as postgres from "./settings-postgres";
import * as sheets from "./settings-sheets";
import { type LeadStoreKind, leadStoreKind } from "./store-config";

// Small key → JSON store for app-wide settings (lead fields, the generated
// session secret), kept in the same place as the leads: Postgres table
// app_settings, or the spreadsheet's Settings tab.

type SettingsStore = {
  /** The raw text of a setting, or null when it isn't set. `fresh` skips any read cache. */
  getSettingText(key: string, options?: { fresh?: boolean }): Promise<string | null>;
  /** Adds the key, or replaces its value. `onlyIfMissing` keeps an existing value (first writer wins). */
  setSettingText(key: string, value: string, options?: { onlyIfMissing?: boolean }): Promise<void>;
  deleteSetting(key: string): Promise<void>;
};

const stores: Record<LeadStoreKind, SettingsStore> = { postgres, sheets };

function store(): SettingsStore {
  return stores[leadStoreKind()];
}

export const getSettingText: SettingsStore["getSettingText"] = async (...args) => store().getSettingText(...args);
export const setSettingText: SettingsStore["setSettingText"] = async (...args) => store().setSettingText(...args);
export const deleteSetting: SettingsStore["deleteSetting"] = async (...args) => store().deleteSetting(...args);

export async function getSetting<T>(key: string): Promise<T | null> {
  const text = await getSettingText(key);
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await setSettingText(key, JSON.stringify(value));
}
