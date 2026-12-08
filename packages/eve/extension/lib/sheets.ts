import { leadStoreConfig } from "./store-config";

// Google Sheets as the store: one spreadsheet, one tab per table, column names
// in row 1. Columns are found by name, so people can reorder them or add their
// own. Talks to the Sheets REST API as a service account (share the
// spreadsheet with its client_email as Editor). No Google SDK: the token is
// signed with Web Crypto, so this runs anywhere fetch does.
//
// Values are written RAW: text from an email is never parsed as a formula.

const API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 3;
/** Sheets allows 50,000 characters per cell; longer text is cut. */
export const MAX_CELL_CHARS = 49_000;
const TRUNCATED = "\n…[truncated]";
/** Reads within this window share one API call (the quota is per minute). */
const READ_CACHE_MS = 2_000;

export type CellValue = string | number | boolean | null;
export type SheetRecord = Readonly<Record<string, CellValue>>;
export type SheetRow = { readonly rowNumber: number; readonly values: SheetRecord };
export type SheetTable = { readonly headers: readonly string[]; readonly rows: readonly SheetRow[] };
/** A tab and the columns the code needs; missing ones are added to row 1. */
export type TabSpec = { readonly title: string; readonly columns: readonly string[] };

export class SheetsError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SheetsError";
  }
}

// ---- Configuration ----

type ServiceAccount = { readonly clientEmail: string; readonly privateKey: string; readonly tokenUri: string };

/** The spreadsheet id, from the id itself or a full https://docs.google.com/spreadsheets/d/<id>/… link. */
export function spreadsheetIdFrom(value: string): string {
  const fromUrl = /\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(value);
  const id = (fromUrl?.[1] ?? value).trim();
  if (!/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new SheetsError("The spreadsheet id is not valid (sheets.spreadsheetId).");
  return id;
}

/** Reads a service account JSON key: the downloaded file's text, or that text in base64. */
export function parseServiceAccountKey(raw: string): ServiceAccount {
  const text = raw.trim();
  let json: unknown;
  try {
    json = JSON.parse(text.startsWith("{") ? text : decodeBase64Text(text));
  } catch {
    throw new SheetsError("The service account key is not valid JSON (sheets.serviceAccountKey).");
  }
  const key = json as { client_email?: unknown; private_key?: unknown; token_uri?: unknown };
  if (typeof key.client_email !== "string" || typeof key.private_key !== "string") {
    throw new SheetsError("The service account key needs client_email and private_key (sheets.serviceAccountKey).");
  }
  return {
    clientEmail: key.client_email,
    privateKey: key.private_key,
    tokenUri: typeof key.token_uri === "string" ? key.token_uri : DEFAULT_TOKEN_URI,
  };
}

function settings(): { spreadsheetId: string; account: ServiceAccount } {
  const sheets = leadStoreConfig().sheets;
  if (!sheets) throw new SheetsError("No Google Sheet is configured for the lead store (sheets).");
  return { spreadsheetId: spreadsheetIdFrom(sheets.spreadsheetId), account: parseServiceAccountKey(sheets.serviceAccountKey) };
}

// ---- Access token (service account → OAuth, cached until a minute before expiry) ----

let cachedToken: { readonly email: string; readonly value: string; readonly expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  if (cachedToken && cachedToken.email === account.clientEmail && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.value;
  }
  const assertion = await signJwt(account);
  const response = await fetch(account.tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !body.access_token) {
    const reason = body.error_description ?? body.error ?? response.statusText;
    throw new SheetsError(`Google sign-in for the service account failed: ${reason}`, response.status);
  }
  cachedToken = {
    email: account.clientEmail,
    value: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
  return body.access_token;
}

async function signJwt(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlJson({ alg: "RS256", typ: "JWT" });
  const claims = base64UrlJson({ iss: account.clientEmail, scope: SCOPE, aud: account.tokenUri, iat: now, exp: now + 3600 });
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(account.privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  return `${header}.${claims}.${base64Url(new Uint8Array(signature))}`;
}

function pemToDer(pem: string): ArrayBuffer {
  // Keys pasted into env vars sometimes keep "\n" as two characters.
  const base64 = pem
    .replace(/-----[^-]+-----/g, "")
    .replace(/\\n/g, "")
    .replace(/\s+/g, "");
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return bytes.buffer;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const base64UrlJson = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));

function decodeBase64Text(text: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s+/g, "")), (c) => c.charCodeAt(0)));
}

// ---- REST calls (retried on rate limits, server errors and network failures) ----

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { spreadsheetId, account } = settings();
  const url = `${API}/${spreadsheetId}${path}`;
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: init.method ?? "GET",
        headers: { Authorization: `Bearer ${await accessToken(account)}`, "Content-Type": "application/json" },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof SheetsError || attempt >= MAX_RETRIES) throw error;
      await backoff(attempt);
      continue;
    }
    if (response.ok) return (await response.json()) as T;
    if (response.status === 401 && attempt === 0) {
      cachedToken = null;
      continue;
    }
    if ((response.status === 429 || response.status >= 500) && attempt < MAX_RETRIES) {
      await backoff(attempt);
      continue;
    }
    const detail = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new SheetsError(sheetsErrorMessage(response.status, detail?.error?.message, account), response.status);
  }
}

function sheetsErrorMessage(status: number, message: string | undefined, account: ServiceAccount): string {
  if (status === 403 || status === 404) {
    return (
      `Google Sheets refused access (${status}). Share the spreadsheet with ${account.clientEmail} as Editor, ` +
      `and check the spreadsheet id.${message ? ` ${message}` : ""}`
    );
  }
  return `Google Sheets request failed (${status})${message ? `: ${message}` : ""}`;
}

const backoff = (attempt: number) =>
  new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt + Math.floor(Math.random() * 200)));

// ---- A1 notation ----

/** 'Leads' → "'Leads'" (quotes doubled), safe in any range. */
const quoteTitle = (title: string) => `'${title.replace(/'/g, "''")}'`;

/** 0 → A, 25 → Z, 26 → AA. */
export function columnLetter(index: number): string {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

const rangePath = (range: string) => `/values/${encodeURIComponent(range)}`;

/** The first row number in an A1 range such as "'Leads'!A7:X7". */
export function rowNumberOf(range: string): number {
  const match = /![A-Z]+(\d+)/.exec(range);
  if (!match) throw new SheetsError(`Unexpected range from Google Sheets: ${range}`);
  return Number(match[1]);
}

// ---- Tabs ----

type SheetProperties = { title: string; sheetId: number; gridProperties?: { columnCount?: number } };

const tabsReady = new Map<string, Promise<void>>();

/** Creates the tab if it's missing and adds any missing column names to row 1. Once per process. */
export function ensureTab(tab: TabSpec): Promise<void> {
  const key = `${settings().spreadsheetId}:${tab.title}`;
  let ready = tabsReady.get(key);
  if (!ready) {
    ready = setUpTab(tab).catch((error: unknown) => {
      tabsReady.delete(key);
      throw error;
    });
    tabsReady.set(key, ready);
  }
  return ready;
}

async function setUpTab(tab: TabSpec): Promise<void> {
  let properties = await tabProperties(tab.title);
  if (!properties) {
    try {
      await call(":batchUpdate", {
        method: "POST",
        body: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: tab.title,
                  gridProperties: { frozenRowCount: 1, columnCount: Math.max(26, tab.columns.length) },
                },
              },
            },
          ],
        },
      });
    } catch (error) {
      // Another instance created it first.
      if (!(error instanceof SheetsError && error.status === 400 && /already exists/i.test(error.message))) throw error;
    }
    properties = await tabProperties(tab.title);
    if (!properties) throw new SheetsError(`Could not create the "${tab.title}" tab.`);
  }
  const header = await call<{ values?: unknown[][] }>(rangePath(`${quoteTitle(tab.title)}!1:1`));
  const existing = (header.values?.[0] ?? []).map((cell) => String(cell ?? "").trim());
  const missing = tab.columns.filter((column) => !existing.includes(column));
  if (missing.length === 0) return;
  // New names go after the last used header cell.
  const start = existing.length;
  const needed = start + missing.length;
  const columnCount = properties.gridProperties?.columnCount ?? 26;
  if (needed > columnCount) {
    await call(":batchUpdate", {
      method: "POST",
      body: {
        requests: [{ appendDimension: { sheetId: properties.sheetId, dimension: "COLUMNS", length: needed - columnCount } }],
      },
    });
  }
  const range = `${quoteTitle(tab.title)}!${columnLetter(start)}1:${columnLetter(needed - 1)}1`;
  await call(`${rangePath(range)}?valueInputOption=RAW`, { method: "PUT", body: { range, values: [missing] } });
}

async function tabProperties(title: string): Promise<SheetProperties | undefined> {
  const info = await call<{ sheets?: { properties: SheetProperties }[] }>(
    "?fields=sheets.properties(title,sheetId,gridProperties.columnCount)",
  );
  return info.sheets?.map((sheet) => sheet.properties).find((properties) => properties.title === title);
}

// ---- Rows ----

const recentReads = new Map<string, { at: number; table: Promise<SheetTable> }>();

/**
 * Every row of a tab, keyed by the names in row 1. Empty rows are skipped.
 * `fresh` skips the short read cache; use it before writing.
 */
export async function readTable(tab: TabSpec, { fresh = false }: { fresh?: boolean } = {}): Promise<SheetTable> {
  await ensureTab(tab);
  const recent = recentReads.get(tab.title);
  if (!fresh && recent && Date.now() - recent.at < READ_CACHE_MS) return recent.table;
  const table = fetchTable(tab.title);
  recentReads.set(tab.title, { at: Date.now(), table });
  table.catch(() => recentReads.delete(tab.title));
  return table;
}

async function fetchTable(title: string): Promise<SheetTable> {
  const result = await call<{ values?: unknown[][] }>(
    `${rangePath(quoteTitle(title))}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
  );
  const [headerRow = [], ...dataRows] = result.values ?? [];
  const headers = headerRow.map((cell) => String(cell ?? "").trim());
  const rows: SheetRow[] = [];
  dataRows.forEach((cells, index) => {
    if (!cells.some((cell) => cell !== "" && cell !== null && cell !== undefined)) return;
    const values: Record<string, CellValue> = {};
    headers.forEach((name, column) => {
      if (name) values[name] = toCellValue(cells[column]);
    });
    rows.push({ rowNumber: index + 2, values });
  });
  return { headers, rows };
}

function toCellValue(value: unknown): CellValue {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return String(value);
}

function toWritable(value: CellValue | undefined): string | number | boolean {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" && value.length > MAX_CELL_CHARS) {
    return value.slice(0, MAX_CELL_CHARS - TRUNCATED.length) + TRUNCATED;
  }
  return value;
}

/** Writes a new row after the last one and returns its row number. Columns not in `headers` are dropped. */
export async function appendRow(tab: TabSpec, headers: readonly string[], record: SheetRecord): Promise<number> {
  await ensureTab(tab);
  recentReads.delete(tab.title);
  const row = headers.map((name) => toWritable(name ? record[name] : null));
  const range = `${quoteTitle(tab.title)}!A1`;
  const result = await call<{ updates?: { updatedRange?: string } }>(
    `${rangePath(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: "POST", body: { values: [row] } },
  );
  const updated = result.updates?.updatedRange;
  if (!updated) throw new SheetsError("Google Sheets did not say where the new row went.");
  return rowNumberOf(updated);
}

/** Changes only the given cells, in one request. */
export async function updateCells(
  tab: TabSpec,
  headers: readonly string[],
  changes: readonly { readonly rowNumber: number; readonly values: SheetRecord }[],
): Promise<void> {
  const data: { range: string; values: (string | number | boolean)[][] }[] = [];
  for (const { rowNumber, values } of changes) {
    for (const [name, value] of Object.entries(values)) {
      const column = headers.indexOf(name);
      if (column < 0) throw new SheetsError(`Column "${name}" is missing from the "${tab.title}" tab.`);
      data.push({ range: `${quoteTitle(tab.title)}!${columnLetter(column)}${rowNumber}`, values: [[toWritable(value)]] });
    }
  }
  if (data.length === 0) return;
  recentReads.delete(tab.title);
  await call("/values:batchUpdate", { method: "POST", body: { valueInputOption: "RAW", data } });
}

// ---- One writer at a time (per process) ----

const queues = new Map<string, Promise<unknown>>();

/**
 * Runs read-then-write steps on a tab one at a time within this process.
 * Sheets has no transactions: two server instances can still interleave.
 */
export function serialized<T>(tab: TabSpec, work: () => Promise<T>): Promise<T> {
  const previous = queues.get(tab.title) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(work);
  queues.set(tab.title, next);
  return next;
}
