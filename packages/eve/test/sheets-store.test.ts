import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSheets, type FakeSheets, makeServiceAccount } from "./fake-sheets";

const SPREADSHEET_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
const CLIENT_EMAIL = "lead-intake@test-project.iam.gserviceaccount.com";

let account: Awaited<ReturnType<typeof makeServiceAccount>>;
let fake: FakeSheets;

// Each test gets fresh modules (the store caches tabs, tokens and settings per process).
async function load(config: { sessionSecret?: string } = {}) {
  const storeConfig = await import("../extension/lib/store-config");
  storeConfig.configureLeadStore({
    sheets: { spreadsheetId: `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit#gid=0`, serviceAccountKey: account.keyJson },
    sessionSecret: config.sessionSecret,
    form: { baseUrl: "https://leads.example.com" },
  });
  return {
    leads: await import("../extension/lib/leads-db"),
    sheets: await import("../extension/lib/sheets"),
    fields: await import("../extension/lib/field-config"),
    secret: await import("../extension/lib/app-secret"),
  };
}

const email = (n: number, over: Partial<{ fromEmail: string; subject: string; body: string; threadId: string }> = {}) => ({
  resendEmailId: `re_${n}`,
  threadId: over.threadId ?? `resend:leads@us.test:thread${n}`,
  fromEmail: over.fromEmail ?? `buyer${n}@acme.co.th`,
  subject: over.subject ?? `สนใจใช้บริการสินค้า #${n}`,
  body: over.body ?? "สนใจใช้บริการสินค้า รบกวนติดต่อกลับ",
});

beforeAll(async () => {
  account = await makeServiceAccount(CLIENT_EMAIL);
});

beforeEach(() => {
  vi.resetModules();
  fake = createFakeSheets({ spreadsheetId: SPREADSHEET_ID, publicKey: account.publicKey, clientEmail: CLIENT_EMAIL });
  vi.stubGlobal("fetch", fake.fetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Google Sheets lead store", () => {
  it("creates the Leads tab with its columns and saves an inbound email as a row", async () => {
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    expect(id).toBe(1);

    expect(fake.rows("Leads")[0]).toEqual((await import("../extension/lib/leads-sheets")).LEADS_TAB.columns);
    const [row] = fake.records("Leads");
    expect(row).toMatchObject({
      id: 1,
      from_email: "buyer1@acme.co.th",
      subject: "สนใจใช้บริการสินค้า #1",
      body: "สนใจใช้บริการสินค้า รบกวนติดต่อกลับ",
      analysis_status: "pending",
      analysis_attempts: 1,
      resend_email_id: "re_1",
      is_test: false,
    });
  });

  it("writes every value RAW, so email text is never run as a formula", async () => {
    const { leads } = await load();
    await leads.recordInboundEmail(email(1, { body: '=IMPORTXML("https://evil.test","//a")' }));
    expect(fake.records("Leads")[0]!.body).toBe('=IMPORTXML("https://evil.test","//a")');
    const writes = fake.requests.filter((r) => r.method !== "GET" && r.url.includes("/values"));
    expect(writes.length).toBeGreaterThan(0);
    for (const write of writes) {
      const raw = new URL(write.url).searchParams.get("valueInputOption") ?? (write.body as { valueInputOption?: string }).valueInputOption;
      expect(raw).toBe("RAW");
    }
  });

  it("saves a webhook retry of the same email once", async () => {
    const { leads } = await load();
    expect(await leads.recordInboundEmail(email(1))).toBe(1);
    expect(await leads.recordInboundEmail(email(1))).toBe(1);
    expect(await leads.recordInboundEmail(email(2))).toBe(2);
    expect(fake.records("Leads")).toHaveLength(2);
  });

  it("completes the analysis: intent, company context, score and fields go into the same row", async () => {
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    expect(await leads.findPendingAnalysis("BUYER1@acme.co.th", "ignored", id)).toBe(id);
    expect(await leads.findPendingAnalysis("buyer1@acme.co.th", "สนใจใช้บริการสินค้า #1")).toBe(id);
    expect(await leads.findPendingAnalysis("someone@else.test", "สนใจใช้บริการสินค้า #1", id)).toBeNull();

    const saved = await leads.completeAnalysis(id, {
      enrichedContext: "Acme Co., Ltd. — Thai manufacturer, acme.co.th",
      intent: "interested in purchasing product",
      status: "new",
      analysis: { score: "hot", scoreReason: "ขอใบเสนอราคาพร้อมงบ", fields: { contactName: "สมชาย", phone: "0812345678" } },
    });
    expect(saved).toMatchObject({ id, analysisStatus: "done", score: "hot", detailsSource: "ai" });

    const [row] = fake.records("Leads");
    expect(row).toMatchObject({
      enriched_context: "Acme Co., Ltd. — Thai manufacturer, acme.co.th",
      intent: "interested in purchasing product",
      score: "hot",
      analysis_status: "done",
    });
    // Phone numbers keep their leading zero (RAW, inside JSON).
    expect(JSON.parse(String(row!.fields))).toEqual({ contactName: "สมชาย", phone: "0812345678" });
    expect(await leads.findPendingAnalysis("buyer1@acme.co.th", "สนใจใช้บริการสินค้า #1", id)).toBeNull();
  });

  it("never lets a re-analysis overwrite details the customer confirmed", async () => {
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    await leads.completeAnalysis(id, {
      enrichedContext: "",
      intent: "demo",
      status: "new",
      analysis: { score: "warm", scoreReason: "r", fields: { contactName: "AI guess" } },
    });
    expect(await leads.submitCustomerDetails(id, { contactName: "คุณสมชาย ใจดี" })).toBe(true);
    await leads.completeAnalysis(id, {
      enrichedContext: "",
      intent: "demo",
      status: "new",
      analysis: { score: "cold", scoreReason: "r2", fields: { contactName: "AI again" } },
    });
    const lead = await leads.getLead(id);
    expect(lead).toMatchObject({ detailsSource: "customer", score: "warm", fields: { contactName: "คุณสมชาย ใจดี" } });
    expect(lead!.formSubmittedAt).not.toBeNull();
  });

  it("lists, filters, searches, pages and counts like the leads page needs", async () => {
    const { leads } = await load();
    await leads.insertLead({ fromEmail: "a@a.test", subject: "CRM", body: "", enrichedContext: "", intent: "buy", analysis: { score: "hot", scoreReason: "", fields: { company: "Alpha" } } });
    await leads.insertLead({ fromEmail: "b@b.test", subject: "ERP", body: "", enrichedContext: "", intent: "info", analysis: { score: "cold", scoreReason: "", fields: {} } });
    await leads.insertLead({ fromEmail: "spam@s.test", subject: "SEO", body: "", enrichedContext: "", intent: "", status: "spam" });
    await leads.insertLead({ fromEmail: "t@t.test", subject: "test", body: "", enrichedContext: "", intent: "", isTest: true });

    expect((await leads.listLeads()).map((l) => l.fromEmail)).toEqual(["b@b.test", "a@a.test"]);
    expect((await leads.listLeads(undefined, { score: "hot" })).map((l) => l.id)).toEqual([1]);
    expect((await leads.listLeads("alpha")).map((l) => l.id)).toEqual([1]);
    expect((await leads.listLeads(undefined, { view: "spam" })).map((l) => l.id)).toEqual([3]);
    expect((await leads.listLeads(undefined, { view: "test" })).map((l) => l.id)).toEqual([4]);
    expect(await leads.listLeadsPage(undefined, {}, 2, 1)).toMatchObject({ total: 2, leads: [{ id: 1 }] });
    expect(await leads.countSpamAndTest()).toEqual({ spam: 1, test: 1 });

    await leads.softDeleteLead(3);
    expect(await leads.countSpamAndTest()).toEqual({ spam: 0, test: 1 });
    expect(fake.records("Leads")[2]!.deleted_at).not.toBe("");
  });

  it("summarises a view in one small read, for a page that polls for changes", async () => {
    const { leads } = await load();
    expect(await leads.leadsVersion("leads")).toEqual({ total: 0, maxId: null, updatedAt: null, pending: 0 });

    const waiting = await leads.recordInboundEmail(email(1));
    const hot = await leads.insertLead({ fromEmail: "a@a.test", subject: "CRM", body: "", enrichedContext: "", intent: "buy", analysis: { score: "hot", scoreReason: "", fields: {} } });
    await leads.insertLead({ fromEmail: "spam@s.test", subject: "SEO", body: "", enrichedContext: "", intent: "", status: "spam" });
    const before = await leads.leadsVersion("leads");
    expect(before).toMatchObject({ total: 2, maxId: hot.id, pending: 1 });
    expect(await leads.leadsVersion("spam")).toMatchObject({ total: 1, pending: 0 });
    expect(await leads.leadsVersion("test")).toEqual({ total: 0, maxId: null, updatedAt: null, pending: 0 });

    // A finished analysis moves the latest update and leaves nothing pending.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await leads.completeAnalysis(waiting, { enrichedContext: "", intent: "demo", status: "new", analysis: { score: "warm", scoreReason: "", fields: {} } });
    const after = await leads.leadsVersion("leads");
    expect(after.pending).toBe(0);
    expect(Date.parse(after.updatedAt!)).toBeGreaterThan(Date.parse(before.updatedAt!));

    await leads.softDeleteLead(hot.id);
    expect(await leads.leadsVersion("leads")).toMatchObject({ total: 1, maxId: waiting });
  });

  it("edits a lead and keeps fields that are no longer configured", async () => {
    const { leads } = await load();
    const lead = await leads.insertLead({ fromEmail: "a@a.test", subject: "s", body: "", enrichedContext: "", intent: "x", analysis: { score: "warm", scoreReason: "", fields: { oldField: "keep", company: "A" } } });
    await leads.updateLead(lead.id, {
      intent: "y",
      enrichedContext: "ctx",
      status: "contacted",
      notes: "called",
      analysis: { score: "hot", scoreReason: "now", fields: { company: "B" } },
    });
    expect(await leads.getLead(lead.id)).toMatchObject({
      intent: "y",
      status: "contacted",
      notes: "called",
      score: "hot",
      fields: { oldField: "keep", company: "B" },
      detailsSource: "ai",
    });
  });

  it("adds the form link to a thread's first reply only", async () => {
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    expect(await leads.claimFormLink(email(1).threadId)).toBeNull(); // not analyzed yet
    await leads.completeAnalysis(id, { enrichedContext: "", intent: "", status: "new" });
    expect(await leads.claimFormLink(email(1).threadId)).toBe(id);
    expect(await leads.claimFormLink(email(1).threadId)).toBeNull();
  });

  it("knows a spam thread and the thread's original subject", async () => {
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    await leads.completeAnalysis(id, { enrichedContext: "", intent: "", status: "spam" });
    expect(await leads.threadLeadIsSpam(email(1).threadId, "x@x.test", 1000)).toBe(true);
    expect(await leads.threadLeadIsSpam("resend:leads@us.test:other", "buyer1@acme.co.th", 60_000)).toBe(true);
    expect(await leads.threadLeadIsSpam("resend:leads@us.test:other", "new@x.test", 60_000)).toBe(false);
    expect(await leads.subjectForThread(email(1).threadId)).toBe("สนใจใช้บริการสินค้า #1");
  });

  it("re-dispatches stuck analyses, then marks them failed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T03:00:00Z"));
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    expect(await leads.claimStuckAnalyses(3, 10, 5)).toEqual([]); // not stale yet

    vi.setSystemTime(new Date("2026-12-08T03:11:00Z"));
    expect((await leads.claimStuckAnalyses(3, 10, 5)).map((s) => s.id)).toEqual([id]);
    expect(fake.records("Leads")[0]!.analysis_attempts).toBe(2);
    expect(await leads.claimStuckAnalyses(3, 10, 5)).toEqual([]); // just claimed

    vi.setSystemTime(new Date("2026-12-08T03:22:00Z"));
    expect(await leads.claimStuckAnalyses(3, 10, 5)).toHaveLength(1); // attempt 3
    vi.setSystemTime(new Date("2026-12-08T03:33:00Z"));
    expect(await leads.claimStuckAnalyses(3, 10, 5)).toEqual([]);
    expect((await leads.getLead(id))!.analysisStatus).toBe("failed");

    // "Analyze now" picks a failed row up again, but not twice within 30 s.
    expect(await leads.claimAnalysisNow(id)).toMatchObject({ id, threadId: email(1).threadId });
    expect(await leads.claimAnalysisNow(id)).toBeNull();
  });

  it("does not hand out an id twice when a person deletes a row in the sheet", async () => {
    const { leads } = await load();
    for (const n of [1, 2, 3]) await leads.recordInboundEmail(email(n));
    fake.deleteRow("Leads", 3); // lead 2
    const id = await leads.recordInboundEmail(email(4));
    expect(id).toBe(4);
    expect(fake.records("Leads").map((r) => r.id)).toEqual([1, 3, 4]);
  });

  it("finds columns by name after a person reorders them", async () => {
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    fake.swapColumns("Leads", 2, 6); // from_email ↔ intent
    vi.resetModules();
    const again = await load();
    await again.leads.completeAnalysis(id, { enrichedContext: "", intent: "wants a demo", status: "new" });
    expect(await again.leads.getLead(id)).toMatchObject({ fromEmail: "buyer1@acme.co.th", intent: "wants a demo" });
    expect(fake.rows("Leads")[0]![2]).toBe("intent");
  });

  it("cuts text longer than a cell can hold", async () => {
    const { leads, sheets } = await load();
    await leads.recordInboundEmail(email(1, { body: "ก".repeat(60_000) }));
    const body = String(fake.records("Leads")[0]!.body);
    expect(body.length).toBe(sheets.MAX_CELL_CHARS);
    expect(body.endsWith("[truncated]")).toBe(true);
  });

  it("says which account to share the sheet with when access is refused", async () => {
    const { leads } = await load();
    fake.refuseWith(403);
    await expect(leads.listLeads()).rejects.toThrow(CLIENT_EMAIL);
  });
});

describe("Settings tab", () => {
  it("generates the session secret once and every instance reads the same one", async () => {
    const first = (await load()).secret;
    const secret = await first.appSecret();
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    vi.resetModules();
    const second = (await load()).secret;
    expect(await second.appSecret()).toBe(secret);
    expect(fake.records("Settings").filter((r) => r.key === "session_secret")).toHaveLength(1);
  });

  it("uses a configured session secret without touching the sheet", async () => {
    const { secret } = await load({ sessionSecret: "configured" });
    expect(await secret.appSecret()).toBe("configured");
    expect(fake.requests).toHaveLength(0);
  });

  it("saves and resets the lead field list", async () => {
    const { fields } = await load();
    expect(await fields.usingDefaultFields()).toBe(true);
    const defaults = await fields.getLeadFields();
    const renamed = defaults.map((f, i) => (i === 0 ? { ...f, label: "ชื่อผู้ติดต่อ (แก้)" } : f));
    expect(await fields.saveLeadFields(renamed)).toBeNull();
    expect(await fields.usingDefaultFields()).toBe(false);
    expect(fake.records("Settings").find((r) => r.key === "lead_fields")).toBeDefined();
    await fields.resetLeadFields();
    expect(await fields.usingDefaultFields()).toBe(true);
  });
});

describe("sheet settings", () => {
  it("takes a spreadsheet link or id, and a JSON or base64 key", async () => {
    const { sheets } = await load();
    expect(sheets.spreadsheetIdFrom(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit`)).toBe(SPREADSHEET_ID);
    expect(sheets.spreadsheetIdFrom(SPREADSHEET_ID)).toBe(SPREADSHEET_ID);
    expect(() => sheets.spreadsheetIdFrom("nope")).toThrow();
    expect(sheets.parseServiceAccountKey(btoa(account.keyJson)).clientEmail).toBe(CLIENT_EMAIL);
    expect(() => sheets.parseServiceAccountKey('{"client_email":"x"}')).toThrow(/private_key/);
    expect(sheets.columnLetter(0)).toBe("A");
    expect(sheets.columnLetter(25)).toBe("Z");
    expect(sheets.columnLetter(26)).toBe("AA");
    expect(sheets.rowNumberOf("'Leads'!A7:X7")).toBe(7);
  });
});
