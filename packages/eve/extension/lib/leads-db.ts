import type { LeadStore } from "./lead-types";
import * as postgres from "./leads-postgres";
import * as sheets from "./leads-sheets";
import { type LeadStoreKind, leadStoreKind } from "./store-config";

// Lead storage, shared by the agent's save_lead tool, the email channel and the
// /leads page. The configuration picks the store: Postgres (databaseUrl, see
// leads-postgres.ts) or a Google Sheet (sheets, see leads-sheets.ts). Both keep
// the same records under the same rules, so callers never need to know which.

export type {
  AnalysisResult,
  AnalysisStatus,
  FormLead,
  InboundEmail,
  Lead,
  LeadEdit,
  LeadFilters,
  LeadsVersion,
  LeadView,
  NewLead,
  StuckAnalysis,
} from "./lead-types";
export { LEAD_STATUSES, type LeadStatus } from "./lead-types";

const stores: Record<LeadStoreKind, LeadStore> = { postgres, sheets };

// Called inside each async wrapper, so a missing store is a rejected promise like any other store error.
function store(): LeadStore {
  return stores[leadStoreKind()];
}

/** Saves a finished lead (not from an inbound email), with its analysis if given. */
export const insertLead: LeadStore["insertLead"] = async (...args) => store().insertLead(...args);

/** Active (not deleted) leads, newest first. `view` picks real leads (default), real spam, or test-page leads. */
export const listLeads: LeadStore["listLeads"] = async (...args) => store().listLeads(...args);

/** One page of `listLeads` plus the total number of matching leads. */
export const listLeadsPage: LeadStore["listLeadsPage"] = async (...args) => store().listLeadsPage(...args);

/** Sizes of the spam and test views. */
export const countSpamAndTest: LeadStore["countSpamAndTest"] = async (...args) => store().countSpamAndTest(...args);

/**
 * How many leads a view has, its highest id, latest update and leads still being analysed: one
 * small query, for a page that polls to notice new or changed leads without reading them all.
 */
export const leadsVersion: LeadStore["leadsVersion"] = async (...args) => store().leadsVersion(...args);

/**
 * True if the reply in this email thread must not be sent because the lead is spam. Judged by
 * the thread's own lead; threads without one fall back to the sender's latest lead within `withinMs`.
 */
export const threadLeadIsSpam: LeadStore["threadLeadIsSpam"] = async (...args) => store().threadLeadIsSpam(...args);

/** The original subject of an email thread, for replies when the email session no longer has it. */
export const subjectForThread: LeadStore["subjectForThread"] = async (...args) => store().subjectForThread(...args);

/** An admin's edit from /leads. Fields merge, and customer-confirmed details stay "customer". */
export const updateLead: LeadStore["updateLead"] = async (...args) => store().updateLead(...args);

/** Soft delete: hidden from the app and exports, kept in the store for recovery. */
export const softDeleteLead: LeadStore["softDeleteLead"] = async (...args) => store().softDeleteLead(...args);

/** An active (not deleted) lead by id. */
export const getLead: LeadStore["getLead"] = async (...args) => store().getLead(...args);

/** Saves an inbound email before the agent runs. Idempotent per Resend email id. */
export const recordInboundEmail: LeadStore["recordInboundEmail"] = async (...args) => store().recordInboundEmail(...args);

/**
 * The pending email lead save_lead should complete: by id when it belongs to the same sender,
 * else the sender's latest pending lead with that subject from the last hour.
 */
export const findPendingAnalysis: LeadStore["findPendingAnalysis"] = async (...args) => store().findPendingAnalysis(...args);

/** Fills in the agent's analysis on a raw-first lead (keeps the original subject and body). */
export const completeAnalysis: LeadStore["completeAnalysis"] = async (...args) => store().completeAnalysis(...args);

/**
 * Pending email leads whose analysis didn't finish within `staleMinutes`. Leads that used up
 * `maxAttempts` are marked "failed" (still visible, with a retry button) instead of being returned.
 */
export const claimStuckAnalyses: LeadStore["claimStuckAnalyses"] = async (...args) => store().claimStuckAnalyses(...args);

/**
 * Manual "analyze now" from /leads. Null if the lead doesn't exist, is already analyzed, or was
 * dispatched less than 30 s ago (guards against double clicks).
 */
export const claimAnalysisNow: LeadStore["claimAnalysisNow"] = async (...args) => store().claimAnalysisNow(...args);

/**
 * Marks the form link as sent for the thread's lead and returns its id: only once per lead, only
 * for analyzed, non-spam email leads.
 */
export const claimFormLink: LeadStore["claimFormLink"] = async (...args) => store().claimFormLink(...args);

/** What the public form may show: only this lead's own contact details. */
export const getLeadForForm: LeadStore["getLeadForForm"] = async (...args) => store().getLeadForForm(...args);

/** Saves what the customer entered on the form, merged over the AI's values. The AI's score is kept. */
export const submitCustomerDetails: LeadStore["submitCustomerDetails"] = async (...args) =>
  store().submitCustomerDetails(...args);
