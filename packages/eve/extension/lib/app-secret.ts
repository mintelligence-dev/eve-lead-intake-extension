import { getSettingText, setSettingText } from "./settings";
import { leadStoreConfig } from "./store-config";

// The secret that signs login cookies and customer form links. Taken from
// the configured sessionSecret when set; otherwise generated once and stored
// with the settings (Postgres table app_settings, or the spreadsheet's
// Settings tab), so a new deployment doesn't have to invent one. Every
// instance (Next.js pages and the eve service) reads the same value. Anyone
// with access to the store can read it, the same as the leads themselves; with
// a Google Sheet that can be many people, so set sessionSecret there.

const SECRET_KEY = "session_secret";

let stored: Promise<string | null> | null = null;

export function appSecret(): Promise<string | null> {
  const configured = leadStoreConfig().sessionSecret;
  if (configured) return Promise.resolve(configured);
  stored ??= loadOrCreate().catch((error: unknown) => {
    // Fail closed (no login, no form links) and try again on the next call.
    stored = null;
    console.error("[auth] could not load the generated session secret", error);
    return null;
  });
  return stored;
}

async function loadOrCreate(): Promise<string | null> {
  const existing = await getSettingText(SECRET_KEY, { fresh: true });
  if (existing) return existing;
  const random = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  await setSettingText(SECRET_KEY, random, { onlyIfMissing: true });
  // Read back: when two instances start at once, both use the first value written.
  return getSettingText(SECRET_KEY, { fresh: true });
}
