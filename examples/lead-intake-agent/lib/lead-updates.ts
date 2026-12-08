import type { Lead, LeadView } from "@eve-lead-intake-extension/eve/desk";
import { desk } from "@/lead.desk";

/** What the leads page polls to notice changes without reloading. */
export type LeadUpdates = {
  /**
   * Changes whenever a lead in the view is added, edited, analysed or deleted, or the spam and test
   * counts change. Equal versions mean the page shows the current data.
   */
  readonly version: string;
  /** The newest real lead (not spam, not a test), to announce new ones. */
  readonly newestLead: { readonly id: number; readonly fromEmail: string; readonly subject: string } | null;
  /** How many real leads there are, to say how many arrived. */
  readonly leadsTotal: number;
};

/**
 * The current state of a view, small enough to poll every few seconds. Reads the whole view: the
 * Google Sheet store reads the whole tab anyway, and the leads of an inbox are a modest list.
 */
export async function leadUpdates(view: LeadView): Promise<LeadUpdates> {
  const [viewLeads, realLeads, counts] = await Promise.all([
    desk.listLeads(undefined, { view }),
    view === "leads" ? null : desk.listLeads(undefined, { view: "leads" }),
    desk.countSpamAndTest(),
  ]);
  const leads = realLeads ?? viewLeads;
  // Newest first, so the first lead is the latest one.
  const [newest] = leads;
  return {
    version: fingerprint(viewLeads, `${counts.spam}:${counts.test}`),
    newestLead: newest ? { id: newest.id, fromEmail: newest.fromEmail, subject: newest.subject } : null,
    leadsTotal: leads.length,
  };
}

/** A short hash (32-bit FNV-1a) of each lead's id, last update and analysis state. */
function fingerprint(leads: readonly Lead[], extra: string): string {
  let hash = 0x811c9dc5;
  const text = `${extra}|${leads.map((lead) => `${lead.id}:${lead.updatedAt}:${lead.analysisStatus ?? ""}`).join("|")}`;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${leads.length}-${(hash >>> 0).toString(36)}`;
}
