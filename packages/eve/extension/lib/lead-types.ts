import type { DetailsSource, LeadAnalysis, LeadFieldValues, LeadScore, LeadStatus } from "@mintelligence/eve-lead-intake-core";

// What every lead store works with. There are two stores with the same
// functions and the same rules: Postgres (leads-postgres.ts) and Google Sheets
// (leads-sheets.ts). leads-db.ts picks one from the configuration.

export { LEAD_STATUSES, type LeadStatus } from "@mintelligence/eve-lead-intake-core";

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
  /** Values of the fields configured in lead-schema.ts (stored as JSON). */
  readonly fields: LeadFieldValues;
  /** null = no structured details yet (still pending, spam, or an older Postgres row). */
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

/** leads: real, non-spam · spam: real spam · test: everything from the test page. */
export type LeadView = "leads" | "spam" | "test";

export type LeadFilters = { view?: LeadView; score?: LeadScore | null };

/**
 * A summary of one view that changes whenever a lead in it is added, edited, analysed or deleted,
 * cheap enough to poll (see leads-db.ts).
 */
export type LeadsVersion = {
  readonly total: number;
  /** The highest lead id in the view. Ids only grow, so a higher one is a lead that arrived since. */
  readonly maxId: number | null;
  /** The latest `updatedAt` in the view (ISO). */
  readonly updatedAt: string | null;
  /** Leads still waiting for their analysis: giving up on one changes this, not `updatedAt`. */
  readonly pending: number;
};

export type InboundEmail = {
  readonly resendEmailId: string;
  readonly threadId: string;
  readonly fromEmail: string;
  readonly subject: string;
  readonly body: string;
};

export type StuckAnalysis = {
  readonly id: number;
  readonly threadId: string;
  readonly fromEmail: string;
  readonly subject: string;
  readonly body: string;
};

export type FormLead = {
  readonly id: number;
  readonly fromEmail: string;
  readonly fields: LeadFieldValues;
  readonly formSubmittedAt: string | null;
};

/** The functions each lead store offers. leads-db.ts documents what they do. */
export type LeadStore = {
  insertLead(lead: NewLead): Promise<Lead>;
  listLeads(search?: string, filters?: LeadFilters): Promise<Lead[]>;
  listLeadsPage(
    search: string | undefined,
    filters: LeadFilters,
    page: number,
    pageSize: number,
  ): Promise<{ leads: Lead[]; total: number }>;
  countSpamAndTest(): Promise<{ spam: number; test: number }>;
  leadsVersion(view: LeadView): Promise<LeadsVersion>;
  threadLeadIsSpam(threadId: string, email: string, withinMs: number): Promise<boolean>;
  subjectForThread(threadId: string): Promise<string | null>;
  updateLead(id: number, edit: LeadEdit): Promise<void>;
  softDeleteLead(id: number): Promise<void>;
  getLead(id: number): Promise<Lead | null>;
  recordInboundEmail(email: InboundEmail): Promise<number>;
  findPendingAnalysis(fromEmail: string, subject: string, leadId?: number): Promise<number | null>;
  completeAnalysis(id: number, result: AnalysisResult): Promise<Lead>;
  claimStuckAnalyses(maxAttempts: number, staleMinutes: number, limit: number): Promise<StuckAnalysis[]>;
  claimAnalysisNow(id: number): Promise<StuckAnalysis | null>;
  claimFormLink(threadId: string): Promise<number | null>;
  getLeadForForm(id: number): Promise<FormLead | null>;
  submitCustomerDetails(id: number, fields: LeadFieldValues): Promise<boolean>;
};

/** What save_lead found for a pending email lead. */
export type AnalysisResult = {
  readonly enrichedContext: string;
  readonly intent: string;
  readonly status: LeadStatus;
  readonly analysis?: LeadAnalysis;
};
