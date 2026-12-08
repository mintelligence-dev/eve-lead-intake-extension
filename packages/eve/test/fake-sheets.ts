// An in-memory stand-in for the parts of the Google Sheets REST API and
// Google's token endpoint that extension/lib/sheets.ts calls. It checks the
// service account's signed JWT, so the token code is tested too.

type Cell = string | number | boolean;
type Tab = { sheetId: number; columnCount: number; rows: Cell[][] };

export type FakeSheets = ReturnType<typeof createFakeSheets>;

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://sheets.googleapis.com/v4/spreadsheets/";

export function createFakeSheets(options: { spreadsheetId: string; publicKey: CryptoKey; clientEmail: string }) {
  const tabs = new Map<string, Tab>();
  const requests: { method: string; url: string; body: unknown }[] = [];
  let nextSheetId = 1;
  let refuse: number | null = null;

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  function tab(title: string): Tab {
    const found = tabs.get(title);
    if (!found) throw Object.assign(new Error(`Unable to parse range: ${title}`), { status: 400 });
    return found;
  }

  /** "'Leads'!C5", "'Leads'!1:1", "'Leads'!A1:X1", "'Leads'" → tab + top-left cell. */
  function parseRange(range: string): { title: string; row: number; column: number } {
    const match = /^'((?:[^']|'')*)'(?:!(.*))?$/.exec(range);
    if (!match) throw new Error(`bad range ${range}`);
    const title = match[1]!.replace(/''/g, "'");
    const ref = match[2] ?? "A1";
    const rowsOnly = /^(\d+):\d+$/.exec(ref);
    if (rowsOnly) return { title, row: Number(rowsOnly[1]), column: 0 };
    const cell = /^([A-Z]+)(\d+)/.exec(ref);
    if (!cell) throw new Error(`bad ref ${ref}`);
    const column = [...cell[1]!].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;
    return { title, row: Number(cell[2]), column };
  }

  function write(t: Tab, row: number, column: number, values: Cell[][]) {
    values.forEach((cells, r) => {
      const target = (t.rows[row - 1 + r] ??= []);
      cells.forEach((value, c) => {
        if (column + c >= t.columnCount) throw Object.assign(new Error("exceeds grid limits"), { status: 400 });
        target[column + c] = value;
      });
    });
    for (let i = 0; i < t.rows.length; i++) t.rows[i] ??= [];
  }

  function trimmed(t: Tab): Cell[][] {
    const rows = t.rows.map((row) => {
      const copy = [...row].map((cell) => cell ?? "");
      while (copy.length && copy.at(-1) === "") copy.pop();
      return copy;
    });
    while (rows.length && rows.at(-1)!.length === 0) rows.pop();
    return rows;
  }

  async function verifyJwt(assertion: string) {
    const [header, claims, signature] = assertion.split(".");
    const decode = (part: string) => Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      options.publicKey,
      decode(signature!),
      new TextEncoder().encode(`${header}.${claims}`),
    );
    const body = JSON.parse(new TextDecoder().decode(decode(claims!))) as { iss?: string; scope?: string };
    return ok && body.iss === options.clientEmail && body.scope === "https://www.googleapis.com/auth/spreadsheets";
  }

  async function handle(method: string, url: URL, body: any): Promise<Response> {
    if (url.href === TOKEN_URL) {
      const form = new URLSearchParams(body as string);
      if (!(await verifyJwt(form.get("assertion") ?? ""))) return json(400, { error: "invalid_grant" });
      return json(200, { access_token: "fake-token", expires_in: 3600 });
    }
    if (refuse) return json(refuse, { error: { message: "The caller does not have permission" } });
    const rest = url.href.slice(API.length).split("?")[0]!;
    if (!rest.startsWith(options.spreadsheetId)) return json(404, { error: { message: "Requested entity was not found." } });
    const path = rest.slice(options.spreadsheetId.length);

    if (path === "" && method === "GET") {
      return json(200, {
        sheets: [...tabs].map(([title, t]) => ({
          properties: { title, sheetId: t.sheetId, gridProperties: { columnCount: t.columnCount } },
        })),
      });
    }
    if (path === ":batchUpdate") {
      for (const request of body.requests) {
        if (request.addSheet) {
          const { title, gridProperties } = request.addSheet.properties;
          if (tabs.has(title)) return json(400, { error: { message: `A sheet with the name "${title}" already exists.` } });
          tabs.set(title, { sheetId: nextSheetId++, columnCount: gridProperties?.columnCount ?? 26, rows: [] });
        } else if (request.appendDimension) {
          const t = [...tabs.values()].find((candidate) => candidate.sheetId === request.appendDimension.sheetId)!;
          t.columnCount += request.appendDimension.length;
        }
      }
      return json(200, {});
    }
    if (path === "/values:batchUpdate") {
      if (body.valueInputOption !== "RAW") return json(400, { error: { message: "RAW expected" } });
      for (const { range, values } of body.data) {
        const { title, row, column } = parseRange(range);
        write(tab(title), row, column, values);
      }
      return json(200, {});
    }
    const valuesPath = /^\/values\/([^:]+)(:append)?$/.exec(path);
    if (valuesPath) {
      const { title, row, column } = parseRange(decodeURIComponent(valuesPath[1]!));
      const t = tab(title);
      if (valuesPath[2]) {
        if (url.searchParams.get("valueInputOption") !== "RAW") return json(400, { error: { message: "RAW expected" } });
        const next = trimmed(t).length + 1;
        write(t, next, 0, body.values);
        return json(200, { updates: { updatedRange: `'${title}'!A${next}:Z${next}` } });
      }
      if (method === "PUT") {
        if (url.searchParams.get("valueInputOption") !== "RAW") return json(400, { error: { message: "RAW expected" } });
        write(t, row, column, body.values);
        return json(200, {});
      }
      const all = trimmed(t);
      const isHeaderOnly = /!1:1$/.test(decodeURIComponent(valuesPath[1]!));
      return json(200, { values: isHeaderOnly ? all.slice(0, 1) : all });
    }
    return json(404, { error: { message: `not faked: ${method} ${path}` } });
  }

  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = init?.method ?? "GET";
    const raw = typeof init?.body === "string" ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : undefined;
    const body = raw === undefined ? undefined : url.href === TOKEN_URL ? raw : JSON.parse(raw);
    requests.push({ method, url: url.href, body });
    try {
      return await handle(method, url, body);
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      return json(status, { error: { message: (error as Error).message } });
    }
  };

  return {
    fetch,
    requests,
    /** The tab's cells, header row first, trailing blanks trimmed. */
    rows: (title: string) => trimmed(tab(title)),
    /** Row 1 → { name: value } per data row. */
    records(title: string): Record<string, Cell>[] {
      const [header = [], ...data] = trimmed(tab(title));
      return data.map((row) => Object.fromEntries(header.map((name, i) => [String(name), row[i] ?? ""])));
    },
    /** What a person editing the sheet might do. */
    deleteRow(title: string, rowNumber: number) {
      tab(title).rows.splice(rowNumber - 1, 1);
    },
    swapColumns(title: string, a: number, b: number) {
      for (const row of tab(title).rows) [row[a], row[b]] = [row[b] ?? "", row[a] ?? ""];
    },
    refuseWith(status: number | null) {
      refuse = status;
    },
  };
}

/** A throwaway RSA key pair and the JSON key file a service account would have. */
export async function makeServiceAccount(clientEmail: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  let binary = "";
  for (const byte of der) binary += String.fromCharCode(byte);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(binary).replace(/.{64}/g, "$&\n")}\n-----END PRIVATE KEY-----\n`;
  const keyJson = JSON.stringify({ type: "service_account", client_email: clientEmail, private_key: pem });
  return { publicKey: pair.publicKey, keyJson };
}
