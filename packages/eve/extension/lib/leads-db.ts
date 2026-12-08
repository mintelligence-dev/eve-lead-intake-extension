import {
  type DetailsSource,
  LEAD_SCORES,
  LEAD_STATUSES,
  type LeadAnalysis,
  type LeadFieldValues,
  type LeadScore,
  type LeadStatus,
  oneOf,
} from "@eve-lead-intake-extension/core";
import { appendRow, readTable, type SheetRecord, serialized, type TabSpec, updateCells } from "./sheets";

// Lead storage in Google Sheets: one row per lead in the "Leads" tab (see
// sheets.ts). Shared by the agent's save_lead tool and the /leads page. The tab
// and its column names are created on first use, so a new spreadsheet needs no
// setup beyond sharing it with the service account.
//
// The app never removes a row: deleting a lead only fills deleted_at. Don't
// delete or clear rows by hand either: lead ids come from row positions, and a
// removed row can let its id be given out again.

export { LEAD_STATUSES, type LeadStatus } from "@eve-lead-intake-extension/core";

/**
 * AI analysis of an inbound email. Email leads are saved raw first ("pending")
 * so a model outage can't lose them; save_lead completes them ("done"). null =
 * not an email lead (always analyzed). "failed" = gave up after retries.
 */
export type AnalysisStatus = "pending" | "done" | "failed";

export type Lead = {
  readonly id: number;
  readonly createdAt: string;
  readonly fromEmail: string;
  readonly subject: string;
  readonly body: string;
  readonly enrichedContext: string;
  readonly intent: string;
  readonly status: LeadStatus;
  readonly notes: string;
  readonly updatedAt: string;
  readonly analysisStatus: AnalysisStatus | null;
  readonly score: LeadScore | null;
  readonly scoreReason: string;
  /** Values of the fields configured in lead-schema.ts (the "fields" column, JSON). */
  readonly fields: LeadFieldValues;
  /** null = no structured details yet (still pending, or spam). */
  readonly detailsSource: DetailsSource | null;
  readonly formSentAt: string | null;
  readonly formSubmittedAt: string | null;
  /** Created from the AI test page: kept out of the main table. */
  readonly isTest: boolean;
};

export type NewLead = {
  readonly fromEmail: string;
  readonly subject: string;
  readonly body: string;
  readonly enrichedContext: string;
  readonly intent: string;
  readonly status?: LeadStatus;
  readonly createdAt?: string;
  readonly analysis?: LeadAnalysis;
  readonly isTest?: boolean;
};

export type LeadEdit = {
  readonly intent: string;
  readonly enrichedContext: string;
  readonly status: LeadStatus;
  readonly notes: string;
  readonly analysis: LeadAnalysis;
};

/** The "Leads" tab. What the email said and what the AI found come first, for people reading the sheet. */
export const LEADS_TAB: TabSpec = {
  title: "Leads",
  columns: [
    "id",
    "created_at",
    "from_email",
    "subject",
    "body",
    "enriched_context",
    "intent",
    "score",
    "score_reason",
    "status",
    "fields",
    "notes",
    "analysis_status",
    "analysis_attempts",
    "analysis_requested_at",
    "details_source",
    "form_sent_at",
    "form_submitted_at",
    "consent_at",
    "is_test",
    "resend_email_id",
    "thread_id",
    "updated_at",
    "deleted_at",
  ],
};

/** A lead plus the bookkeeping columns the app doesn't show. */
type StoredLead = {
  readonly rowNumber: number;
  readonly lead: Lead;
  readonly analysisAttempts: number;
  readonly analysisRequestedAt: number | null;
  readonly resendEmailId: string | null;
  readonly threadId: string | null;
  readonly deletedAt: string | null;
};

// ---- Reading rows ----

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const optionalText = (value: unknown) => (value === null || value === undefined || value === "" ? null : String(value));

function isoOrNull(value: unknown): string | null {
  const raw = optionalText(value);
  if (!raw) return null;
  const time = Date.parse(raw);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

const timeOf = (iso: string | null) => (iso ? Date.parse(iso) : null);

function leadIdOf(value: unknown): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseFields(value: unknown): LeadFieldValues {
  const raw = optionalText(value);
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  return Object.fromEntries(
    Object.entries(parsed as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  );
}

function toStored(values: SheetRecord, rowNumber: number): StoredLead | null {
  const id = leadIdOf(values.id);
  if (id === null) return null;
  const createdAt = isoOrNull(values.created_at) ?? new Date(0).toISOString();
  return {
    rowNumber,
    lead: {
      id,
      createdAt,
      fromEmail: text(values.from_email),
      subject: text(values.subject),
      body: text(values.body),
      enrichedContext: text(values.enriched_context),
      intent: text(values.intent),
      status: oneOf(LEAD_STATUSES, values.status) ?? "new",
      notes: text(values.notes),
      updatedAt: isoOrNull(values.updated_at) ?? createdAt,
      analysisStatus: oneOf(["pending", "done", "failed"] as const, values.analysis_status),
      score: oneOf(LEAD_SCORES, values.score),
      scoreReason: text(values.score_reason),
      fields: parseFields(values.fields),
      detailsSource: oneOf(["ai", "customer"] as const, values.details_source),
      formSentAt: isoOrNull(values.form_sent_at),
      formSubmittedAt: isoOrNull(values.form_submitted_at),
      isTest: values.is_test === true || text(values.is_test).toUpperCase() === "TRUE",
    },
    analysisAttempts: Math.max(0, Math.floor(Number(values.analysis_attempts) || 0)),
    analysisRequestedAt: timeOf(isoOrNull(values.analysis_requested_at)),
    resendEmailId: optionalText(values.resend_email_id),
    threadId: optionalText(values.thread_id),
    deletedAt: optionalText(values.deleted_at),
  };
}

async function loadLeads(fresh = false): Promise<{ headers: readonly string[]; leads: StoredLead[] }> {
  const table = await readTable(LEADS_TAB, { fresh });
  const leads = table.rows.map((row) => toStored(row.values, row.rowNumber)).filter((lead) => lead !== null);
  return { headers: table.headers, leads };
}

const active = (leads: readonly StoredLead[]) => leads.filter((stored) => stored.deletedAt === null);
const byId = (leads: readonly StoredLead[], id: number) => leads.find((stored) => stored.lead.id === id);
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const newestFirst = (a: StoredLead, b: StoredLead) =>
  Date.parse(b.lead.createdAt) - Date.parse(a.lead.createdAt) || b.lead.id - a.lead.id;
const oldestFirst = (a: StoredLead, b: StoredLead) => -newestFirst(a, b);

// ---- Writing rows (callers hold serialized(LEADS_TAB)) ----

/**
 * Appends a lead and gives it an id: its row number minus the header row,
 * unless that id is taken (rows were moved or removed by hand); then one more
 * than the highest id. Two server instances appending at once get different
 * rows, so they get different ids.
 */
async function appendLead(headers: readonly string[], record: SheetRecord): Promise<StoredLead> {
  const rowNumber = await appendRow(LEADS_TAB, headers, { ...record, id: null });
  const { headers: current, leads } = await loadLeads(true);
  const used = new Set(leads.filter((stored) => stored.rowNumber !== rowNumber).map((stored) => stored.lead.id));
  let id = rowNumber - 1;
  if (id < 1 || used.has(id)) id = Math.max(0, ...used) + 1;
  await updateCells(LEADS_TAB, current, [{ rowNumber, values: { id } }]);
  const stored = toStored({ ...record, id }, rowNumber);
  if (!stored) throw new Error("Could not read back the saved lead.");
  return stored;
}

const fieldsJson = (fields: LeadFieldValues) => JSON.stringify(fields);

/** Columns for the agent's analysis (score + fields, merged over what's there). */
function analysisCells(current: LeadFieldValues, analysis: LeadAnalysis, source: DetailsSource): SheetRecord {
  return {
    score: analysis.score,
    score_reason: analysis.scoreReason,
    fields: fieldsJson({ ...current, ...analysis.fields }),
    details_source: source,
  };
}

async function patch(headers: readonly string[], stored: StoredLead, values: SheetRecord): Promise<StoredLead> {
  await updateCells(LEADS_TAB, headers, [{ rowNumber: stored.rowNumber, values }]);
  const next = toStored({ ...leadRecord(stored), ...values }, stored.rowNumber);
  if (!next) throw new Error("Could not read back the updated lead.");
  return next;
}

/** A stored lead back as sheet cells (for merging a patch into it). */
function leadRecord(stored: StoredLead): SheetRecord {
  const { lead } = stored;
  return {
    id: lead.id,
    created_at: lead.createdAt,
    from_email: lead.fromEmail,
    subject: lead.subject,
    body: lead.body,
    enriched_context: lead.enrichedContext,
    intent: lead.intent,
    score: lead.score,
    score_reason: lead.scoreReason,
    status: lead.status,
    fields: fieldsJson(lead.fields),
    notes: lead.notes,
    analysis_status: lead.analysisStatus,
    analysis_attempts: stored.analysisAttempts,
    analysis_requested_at: stored.analysisRequestedAt === null ? null : new Date(stored.analysisRequestedAt).toISOString(),
    details_source: lead.detailsSource,
    form_sent_at: lead.formSentAt,
    form_submitted_at: lead.formSubmittedAt,
    is_test: lead.isTest,
    resend_email_id: stored.resendEmailId,
    thread_id: stored.threadId,
    updated_at: lead.updatedAt,
    deleted_at: stored.deletedAt,
  };
}

const writeLeads = <T>(work: () => Promise<T>) => serialized(LEADS_TAB, work);

// ---- Leads ----

export async function insertLead(lead: NewLead): Promise<Lead> {
  return writeLeads(async () => {
    const { headers } = await loadLeads();
    const now = new Date().toISOString();
    const stored = await appendLead(headers, {
      created_at: lead.createdAt ?? now,
      from_email: lead.fromEmail,
      subject: lead.subject,
      body: lead.body,
      enriched_context: lead.enrichedContext,
      intent: lead.intent,
      status: lead.status ?? "new",
      fields: "{}",
      is_test: lead.isTest ?? false,
      updated_at: now,
      ...(lead.analysis ? analysisCells({}, lead.analysis, "ai") : {}),
    });
    return stored.lead;
  });
}

/** leads: real, non-spam · spam: real spam · test: everything from the test page. */
export type LeadView = "leads" | "spam" | "test";
export type LeadFilters = { view?: LeadView; score?: LeadScore | null };

/**
 * Active (not deleted) leads, newest first, optionally filtered by a search term.
 * `view` picks real leads (default), real spam, or test-page leads.
 */
export async function listLeads(search?: string, filters: LeadFilters = {}): Promise<Lead[]> {
  return (await queryLeads(search, filters, null, 0)).leads;
}

/** One page of `listLeads` plus the total number of matching leads. */
export async function listLeadsPage(
  search: string | undefined,
  filters: LeadFilters,
  page: number,
  pageSize: number,
): Promise<{ leads: Lead[]; total: number }> {
  return queryLeads(search, filters, pageSize, (page - 1) * pageSize);
}

async function queryLeads(
  search: string | undefined,
  { view = "leads", score = null }: LeadFilters,
  limit: number | null,
  offset: number,
): Promise<{ leads: Lead[]; total: number }> {
  const { leads } = await loadLeads();
  const term = search?.trim().toLowerCase() || null;
  const matches = active(leads)
    .map((stored) => stored.lead)
    .filter((lead) => lead.isTest === (view === "test"))
    .filter((lead) => view === "test" || (lead.status === "spam") === (view === "spam"))
    .filter((lead) => score === null || lead.score === score)
    .filter((lead) => term === null || searchable(lead).includes(term))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id);
  return { leads: limit === null ? matches.slice(offset) : matches.slice(offset, offset + limit), total: matches.length };
}

const searchable = (lead: Lead) =>
  [lead.fromEmail, lead.subject, lead.body, lead.intent, lead.enrichedContext, lead.notes, JSON.stringify(lead.fields)]
    .join("\n")
    .toLowerCase();

/** Sizes of the spam and test views. */
export async function countSpamAndTest(): Promise<{ spam: number; test: number }> {
  const { leads } = await loadLeads();
  const current = active(leads).map((stored) => stored.lead);
  return {
    spam: current.filter((lead) => lead.status === "spam" && !lead.isTest).length,
    test: current.filter((lead) => lead.isTest).length,
  };
}

/**
 * True if the reply in this email thread must not be sent because the lead is
 * spam. Judged by the thread's own lead, so one spam email from a sender never
 * silences their other, real threads. Threads without a saved lead fall back
 * to the sender's most recent lead within `withinMs`.
 */
export async function threadLeadIsSpam(threadId: string, email: string, withinMs: number): Promise<boolean> {
  const current = active((await loadLeads()).leads);
  const [inThread] = current.filter((stored) => stored.threadId === threadId).sort(newestFirst);
  if (inThread) return inThread.lead.status === "spam";
  const since = Date.now() - withinMs;
  const [recent] = current
    .filter((stored) => sameEmail(stored.lead.fromEmail, email) && Date.parse(stored.lead.createdAt) >= since)
    .sort(newestFirst);
  return recent?.lead.status === "spam";
}

/** The original subject of an email thread, for replies when chat state no longer has it. */
export async function subjectForThread(threadId: string): Promise<string | null> {
  const [first] = active((await loadLeads()).leads)
    .filter((stored) => stored.threadId === threadId && stored.lead.subject !== "")
    .sort(oldestFirst);
  return first?.lead.subject ?? null;
}

export async function updateLead(id: number, edit: LeadEdit): Promise<void> {
  await writeLeads(async () => {
    const { headers, leads } = await loadLeads(true);
    const stored = byId(active(leads), id);
    if (!stored) return;
    // Admin edits keep the source: customer-confirmed details stay "customer".
    // Fields merge, so values of fields removed from lead-schema.ts are kept.
    await patch(headers, stored, {
      intent: edit.intent,
      enriched_context: edit.enrichedContext,
      status: edit.status,
      notes: edit.notes,
      updated_at: new Date().toISOString(),
      ...analysisCells(stored.lead.fields, edit.analysis, stored.lead.detailsSource ?? "ai"),
    });
  });
}

/** Soft delete: hidden from the app and exports, kept in the sheet for recovery (clear deleted_at to restore). */
export async function softDeleteLead(id: number): Promise<void> {
  await writeLeads(async () => {
    const { headers, leads } = await loadLeads(true);
    const stored = byId(active(leads), id);
    if (!stored) return;
    const now = new Date().toISOString();
    await patch(headers, stored, { deleted_at: now, updated_at: now });
  });
}

export async function getLead(id: number): Promise<Lead | null> {
  return byId(active((await loadLeads()).leads), id)?.lead ?? null;
}

// ---- Raw-first email intake ----

export type InboundEmail = {
  readonly resendEmailId: string;
  readonly threadId: string;
  readonly fromEmail: string;
  readonly subject: string;
  readonly body: string;
};

/**
 * Saves an inbound email before the agent runs. Idempotent per Resend email id.
 */
export async function recordInboundEmail(email: InboundEmail): Promise<number> {
  return writeLeads(async () => {
    const { headers, leads } = await loadLeads(true);
    const existing = leads.find((stored) => stored.resendEmailId === email.resendEmailId);
    if (existing) return existing.lead.id;
    const now = new Date().toISOString();
    const stored = await appendLead(headers, {
      created_at: now,
      from_email: email.fromEmail,
      subject: email.subject,
      body: email.body,
      status: "new",
      fields: "{}",
      analysis_status: "pending",
      analysis_attempts: 1,
      analysis_requested_at: now,
      is_test: false,
      resend_email_id: email.resendEmailId,
      thread_id: email.threadId,
      updated_at: now,
    });
    return stored.lead.id;
  });
}

const awaitingAnalysis = (stored: StoredLead) =>
  stored.lead.analysisStatus === "pending" || stored.lead.analysisStatus === "failed";

/**
 * The pending email row save_lead should complete: by id (from the prompt's
 * Lead-Id line) when it belongs to the same sender, else the sender's latest
 * pending row with that subject from the last hour.
 */
export async function findPendingAnalysis(fromEmail: string, subject: string, leadId?: number): Promise<number | null> {
  const candidates = active((await loadLeads(true)).leads).filter(
    (stored) => awaitingAnalysis(stored) && sameEmail(stored.lead.fromEmail, fromEmail),
  );
  if (leadId !== undefined && Number.isInteger(leadId)) {
    const match = byId(candidates, leadId);
    if (match) return match.lead.id;
  }
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const [bySubject] = candidates
    .filter((stored) => stored.lead.subject === subject && Date.parse(stored.lead.createdAt) > hourAgo)
    .sort(newestFirst);
  return bySubject?.lead.id ?? null;
}

/** Fills in the agent's analysis on a raw-first row (keeps the original subject/body). */
export async function completeAnalysis(
  id: number,
  result: {
    readonly enrichedContext: string;
    readonly intent: string;
    readonly status: LeadStatus;
    readonly analysis?: LeadAnalysis;
  },
): Promise<Lead> {
  return writeLeads(async () => {
    const { headers, leads } = await loadLeads(true);
    const stored = byId(leads, id);
    if (!stored) throw new Error(`Lead ${id} was not found.`);
    // A re-analysis never overwrites details the customer already confirmed.
    const keepCustomerDetails = stored.lead.detailsSource === "customer";
    const saved = await patch(headers, stored, {
      enriched_context: result.enrichedContext,
      intent: result.intent,
      status: result.status,
      analysis_status: "done",
      updated_at: new Date().toISOString(),
      ...(result.analysis && !keepCustomerDetails ? analysisCells(stored.lead.fields, result.analysis, "ai") : {}),
    });
    return saved.lead;
  });
}

export type StuckAnalysis = {
  readonly id: number;
  readonly threadId: string;
  readonly fromEmail: string;
  readonly subject: string;
  readonly body: string;
};

const toStuck = (stored: StoredLead): StuckAnalysis => ({
  id: stored.lead.id,
  threadId: stored.threadId ?? "",
  fromEmail: stored.lead.fromEmail,
  subject: stored.lead.subject,
  body: stored.lead.body,
});

/**
 * Pending email rows whose analysis didn't finish within `staleMinutes`.
 * Rows that used up `maxAttempts` are marked "failed" (still visible to the
 * team, with a retry button) instead of being returned.
 */
export async function claimStuckAnalyses(maxAttempts: number, staleMinutes: number, limit: number): Promise<StuckAnalysis[]> {
  return writeLeads(async () => {
    const { headers, leads } = await loadLeads(true);
    const staleBefore = Date.now() - staleMinutes * 60 * 1000;
    const stale = (stored: StoredLead) =>
      stored.lead.analysisStatus === "pending" &&
      stored.analysisRequestedAt !== null &&
      stored.analysisRequestedAt < staleBefore;
    const giveUp = leads.filter((stored) => stale(stored) && stored.analysisAttempts >= maxAttempts);
    // Claim by bumping attempts + timestamp so the next sweep skips them.
    const claimed = active(leads)
      .filter((stored) => stale(stored) && stored.threadId !== null && stored.analysisAttempts < maxAttempts)
      .sort(oldestFirst)
      .slice(0, limit);
    const now = new Date().toISOString();
    await updateCells(LEADS_TAB, headers, [
      ...giveUp.map((stored) => ({ rowNumber: stored.rowNumber, values: { analysis_status: "failed" } })),
      ...claimed.map((stored) => ({
        rowNumber: stored.rowNumber,
        values: { analysis_attempts: stored.analysisAttempts + 1, analysis_requested_at: now },
      })),
    ]);
    return claimed.map(toStuck);
  });
}

/**
 * Manual "analyze now" from /leads: claims one pending/failed email row for an
 * immediate re-dispatch. Returns null if it doesn't exist, is already analyzed,
 * or was dispatched less than 30 s ago (guards against double clicks).
 */
export async function claimAnalysisNow(id: number): Promise<StuckAnalysis | null> {
  return writeLeads(async () => {
    const { headers, leads } = await loadLeads(true);
    const stored = byId(active(leads), id);
    const recentlyRequested = stored?.analysisRequestedAt != null && stored.analysisRequestedAt >= Date.now() - 30_000;
    if (!stored || stored.threadId === null || !awaitingAnalysis(stored) || recentlyRequested) return null;
    await patch(headers, stored, {
      analysis_status: "pending",
      analysis_attempts: 1,
      analysis_requested_at: new Date().toISOString(),
    });
    return toStuck(stored);
  });
}

// ---- Customer contact form ----

/**
 * Marks the form link as sent for the thread's lead and returns its id — only
 * once per lead, only for analyzed, non-spam email leads. Called right before
 * the first reply goes out, so the link is added to that reply only.
 */
export async function claimFormLink(threadId: string): Promise<number | null> {
  return writeLeads(async () => {
    const { headers, leads } = await loadLeads(true);
    const [stored] = active(leads)
      .filter(
        (candidate) =>
          candidate.threadId === threadId &&
          candidate.lead.status !== "spam" &&
          candidate.lead.analysisStatus === "done" &&
          candidate.lead.formSentAt === null,
      )
      .sort(newestFirst);
    if (!stored) return null;
    await patch(headers, stored, { form_sent_at: new Date().toISOString() });
    return stored.lead.id;
  });
}

export type FormLead = {
  readonly id: number;
  readonly fromEmail: string;
  readonly fields: LeadFieldValues;
  readonly formSubmittedAt: string | null;
};

/** What the public form may show: only this lead's own contact details. */
export async function getLeadForForm(id: number): Promise<FormLead | null> {
  const stored = byId(active((await loadLeads(true)).leads), id);
  if (!stored || stored.lead.status === "spam") return null;
  const { lead } = stored;
  return { id: lead.id, fromEmail: lead.fromEmail, fields: lead.fields, formSubmittedAt: lead.formSubmittedAt };
}

/**
 * Saves what the customer entered on the form (with their consent), merged
 * over the AI's values. The AI's score is kept.
 */
export async function submitCustomerDetails(id: number, fields: LeadFieldValues): Promise<boolean> {
  return writeLeads(async () => {
    const { headers, leads } = await loadLeads(true);
    const stored = byId(active(leads), id);
    if (!stored || stored.lead.status === "spam") return false;
    const now = new Date().toISOString();
    await patch(headers, stored, {
      fields: fieldsJson({ ...stored.lead.fields, ...fields }),
      details_source: "customer",
      form_submitted_at: now,
      consent_at: now,
      updated_at: now,
    });
    return true;
  });
}
