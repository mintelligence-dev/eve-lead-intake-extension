import { getSettingText, setSettingText } from "./settings";
import { leadStoreConfig } from "./store-config";

// The secret that signs login cookies and customer form links. Taken from
// the configured sessionSecret when set; otherwise generated once and stored in
// the Settings tab, so a new deployment doesn't have to invent one. Every
// instance (Next.js pages and the eve service) reads the same row. Anyone who
// can open the spreadsheet can read it, the same as the leads themselves, so
// set sessionSecret in production.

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
  // Read back: when two instances start at once, both use the first row's value.
  return getSettingText(SECRET_KEY, { fresh: true });
}
