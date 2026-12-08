import postgres from "postgres";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Postgres lead store against a real database. Runs only when
// TEST_DATABASE_URL points at a database the tests may wipe, e.g.
//   docker run -d -p 127.0.0.1:55432:5432 -e POSTGRES_PASSWORD=test postgres:17-alpine
//   TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:55432/postgres npm test
// Every test drops the app's tables first.

const DATABASE_URL = process.env.TEST_DATABASE_URL;

const TABLES = ["leads", "app_settings", "chat_state_cache", "chat_state_locks", "chat_state_lists", "chat_state_queues", "chat_state_subscriptions"];

const email = (n: number, over: Partial<{ fromEmail: string; subject: string; threadId: string }> = {}) => ({
  resendEmailId: `re_${n}`,
  threadId: over.threadId ?? `resend:leads@us.test:thread${n}`,
  fromEmail: over.fromEmail ?? `buyer${n}@acme.co.th`,
  subject: over.subject ?? `สนใจใช้บริการสินค้า #${n}`,
  body: "สนใจใช้บริการสินค้า รบกวนติดต่อกลับ",
});

describe.skipIf(!DATABASE_URL)("Postgres lead store", () => {
  const admin = DATABASE_URL ? postgres(DATABASE_URL, { max: 1, onnotice: () => {} }) : null;
  const opened: { end(): Promise<void> }[] = [];

  // Each test gets fresh modules (the store keeps one client and caches its schema per process).
  async function load(config: { sessionSecret?: string } = {}) {
    const storeConfig = await import("../extension/lib/store-config");
    storeConfig.configureLeadStore({
      databaseUrl: DATABASE_URL,
      sessionSecret: config.sessionSecret,
      form: { baseUrl: "https://leads.example.com" },
    });
    const db = await import("../extension/lib/db");
    opened.push({ end: () => db.sql().end() });
    return {
      leads: await import("../extension/lib/leads-db"),
      fields: await import("../extension/lib/field-config"),
      secret: await import("../extension/lib/app-secret"),
      chatState: await import("../extension/lib/chat-state"),
    };
  }

  beforeEach(async () => {
    vi.resetModules();
    await admin!.unsafe(`DROP TABLE IF EXISTS ${TABLES.join(", ")} CASCADE`);
  });

  afterEach(async () => {
    await Promise.all(opened.splice(0).map((client) => client.end()));
  });

  afterAll(async () => {
    await admin?.end();
  });

  it("creates the table on first use and saves a webhook retry of the same email once", async () => {
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    expect(await leads.recordInboundEmail(email(1))).toBe(id);
    expect(await leads.recordInboundEmail(email(2))).not.toBe(id);
    const [row] = await admin!`SELECT from_email, analysis_status, thread_id FROM leads WHERE id = ${id}`;
    expect(row).toMatchObject({ from_email: "buyer1@acme.co.th", analysis_status: "pending", thread_id: email(1).threadId });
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
    expect(await leads.getLead(id)).toMatchObject({
      enrichedContext: "Acme Co., Ltd. — Thai manufacturer, acme.co.th",
      intent: "interested in purchasing product",
      fields: { contactName: "สมชาย", phone: "0812345678" },
    });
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
    const a = await leads.insertLead({ fromEmail: "a@a.test", subject: "CRM", body: "", enrichedContext: "", intent: "buy", analysis: { score: "hot", scoreReason: "", fields: { company: "Alpha" } } });
    const b = await leads.insertLead({ fromEmail: "b@b.test", subject: "ERP", body: "", enrichedContext: "", intent: "info", analysis: { score: "cold", scoreReason: "", fields: {} } });
    const spam = await leads.insertLead({ fromEmail: "spam@s.test", subject: "SEO", body: "", enrichedContext: "", intent: "", status: "spam" });
    const test = await leads.insertLead({ fromEmail: "t@t.test", subject: "test", body: "", enrichedContext: "", intent: "", isTest: true });

    expect((await leads.listLeads()).map((l) => l.id)).toEqual([b.id, a.id]);
    expect((await leads.listLeads(undefined, { score: "hot" })).map((l) => l.id)).toEqual([a.id]);
    expect((await leads.listLeads("alpha")).map((l) => l.id)).toEqual([a.id]);
    expect((await leads.listLeads(undefined, { view: "spam" })).map((l) => l.id)).toEqual([spam.id]);
    expect((await leads.listLeads(undefined, { view: "test" })).map((l) => l.id)).toEqual([test.id]);
    expect(await leads.listLeadsPage(undefined, {}, 2, 1)).toMatchObject({ total: 2, leads: [{ id: a.id }] });
    expect(await leads.countSpamAndTest()).toEqual({ spam: 1, test: 1 });

    await leads.softDeleteLead(spam.id);
    expect(await leads.countSpamAndTest()).toEqual({ spam: 0, test: 1 });
    const [row] = await admin!`SELECT deleted_at FROM leads WHERE id = ${spam.id}`;
    expect(row!.deleted_at).not.toBeNull();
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
    const { leads } = await load();
    const id = await leads.recordInboundEmail(email(1));
    const age = (minutes: number) =>
      admin!`UPDATE leads SET analysis_requested_at = now() - make_interval(mins => ${minutes}) WHERE id = ${id}`;
    expect(await leads.claimStuckAnalyses(3, 10, 5)).toEqual([]); // not stale yet

    await age(11);
    expect((await leads.claimStuckAnalyses(3, 10, 5)).map((s) => s.id)).toEqual([id]);
    expect(await leads.claimStuckAnalyses(3, 10, 5)).toEqual([]); // just claimed

    await age(11);
    expect(await leads.claimStuckAnalyses(3, 10, 5)).toHaveLength(1); // attempt 3
    await age(11);
    expect(await leads.claimStuckAnalyses(3, 10, 5)).toEqual([]);
    expect((await leads.getLead(id))!.analysisStatus).toBe("failed");

    // "Analyze now" picks a failed row up again, but not twice within 30 s.
    expect(await leads.claimAnalysisNow(id)).toMatchObject({ id, threadId: email(1).threadId });
    expect(await leads.claimAnalysisNow(id)).toBeNull();
  });

  it("generates the session secret once and every instance reads the same one", async () => {
    const first = (await load()).secret;
    const secret = await first.appSecret();
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    vi.resetModules();
    const second = (await load()).secret;
    expect(await second.appSecret()).toBe(secret);
    const rows = await admin!`SELECT value FROM app_settings WHERE key = 'session_secret'`;
    expect(rows).toHaveLength(1);
  });

  it("saves and resets the lead field list", async () => {
    const { fields } = await load();
    expect(await fields.usingDefaultFields()).toBe(true);
    const defaults = await fields.getLeadFields();
    const renamed = defaults.map((f, i) => (i === 0 ? { ...f, label: "ชื่อผู้ติดต่อ (แก้)" } : f));
    expect(await fields.saveLeadFields(renamed)).toBeNull();
    expect(await fields.usingDefaultFields()).toBe(false);
    expect((await fields.getLeadFields())[0]!.label).toBe("ชื่อผู้ติดต่อ (แก้)");
    await fields.resetLeadFields();
    expect(await fields.usingDefaultFields()).toBe(true);
  });

  it("keeps email thread state in the same database when there is no Redis", async () => {
    const { chatState } = await load();
    expect(chatState.chatStateStore(undefined)).toBe("postgres");
    expect(chatState.chatStateStore("redis://localhost:6379")).toBe("redis");
    const state = chatState.createChatState(undefined);
    await state.connect();
    try {
      await state.set("thread:subject", "สนใจใช้บริการสินค้า", 60_000);
      expect(await state.get("thread:subject")).toBe("สนใจใช้บริการสินค้า");
      const [row] = await admin!`SELECT count(*)::int AS n FROM chat_state_cache WHERE key_prefix = 'lead-intake'`;
      expect(row!.n).toBe(1);
      expect(await chatState.deleteExpiredChatState()).toBe(0);
    } finally {
      await state.disconnect();
    }
  });
});
