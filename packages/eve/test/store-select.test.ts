import { beforeEach, describe, expect, it, vi } from "vitest";

// Which store the configuration picks, without touching either store.

beforeEach(() => {
  vi.resetModules();
});

async function configure(config: { databaseUrl?: string; sheets?: { spreadsheetId: string; serviceAccountKey: string } }) {
  const storeConfig = await import("../extension/lib/store-config");
  storeConfig.configureLeadStore(config);
  return storeConfig;
}

const sheets = { spreadsheetId: "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789", serviceAccountKey: "{}" };

describe("lead store selection", () => {
  it("uses Postgres when databaseUrl is set", async () => {
    const { leadStoreKind } = await configure({ databaseUrl: "postgres://localhost/leads" });
    expect(leadStoreKind()).toBe("postgres");
  });

  it("uses the Google Sheet when sheets is set", async () => {
    const { leadStoreKind } = await configure({ sheets });
    expect(leadStoreKind()).toBe("sheets");
  });

  it("refuses to guess when both or neither are set", async () => {
    expect((await configure({ databaseUrl: "postgres://localhost/leads", sheets })).leadStoreKind).toThrow(/Set only one/);
    vi.resetModules();
    const none = await configure({});
    expect(none.leadStoreKind).toThrow(/No lead store is configured/);
    const leads = await import("../extension/lib/leads-db");
    await expect(leads.listLeads()).rejects.toThrow(/No lead store is configured/);
  });

  it("refuses a second, different store in the same process", async () => {
    const storeConfig = await configure({ databaseUrl: "postgres://localhost/leads" });
    expect(() => storeConfig.configureLeadStore({ databaseUrl: "postgres://localhost/leads" })).not.toThrow();
    expect(() => storeConfig.configureLeadStore({ sheets })).toThrow(/different database or spreadsheet/);
  });

  it("keeps chat state in Redis, else Postgres, else memory", async () => {
    await configure({ databaseUrl: "postgres://localhost/leads" });
    const chatState = await import("../extension/lib/chat-state");
    expect(chatState.chatStateStore("redis://localhost:6379")).toBe("redis");
    expect(chatState.chatStateStore(undefined)).toBe("postgres");
    vi.resetModules();
    await configure({ sheets });
    expect((await import("../extension/lib/chat-state")).chatStateStore(undefined)).toBe("memory");
  });
});
