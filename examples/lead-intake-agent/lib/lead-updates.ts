import type { LeadView } from "@eve-lead-intake-extension/eve/desk";
import { desk } from "@/lead.desk";

/** What the leads page polls to notice changes without reloading. */
export type LeadUpdates = {
  /**
   * Changes whenever a lead in the view is added, edited, analysed or deleted, or the spam and test
   * counts change. Equal versions mean the page shows the current data.
   */
  readonly version: string;
  /** The highest lead id in the view: rows above it arrived later. */
  readonly lastId: number | null;
  /** The highest id among real leads (not spam, not tests). Ids only grow, so a higher one is a new lead. */
  readonly lastLeadId: number | null;
  /** How many real leads there are, to say how many arrived. */
  readonly leadsTotal: number;
  /** The newest real lead, when it is newer than the `since` id the caller passed. */
  readonly newLead: { readonly id: number; readonly fromEmail: string; readonly subject: string } | null;
};

/**
 * The current state of a view from a few small aggregate reads (no lead rows), cheap enough to poll.
 * `since` is the highest real-lead id the caller already shows; a newer lead comes back as `newLead`.
 */
export async function leadUpdates(view: LeadView, since?: number): Promise<LeadUpdates> {
  const [inView, real, counts] = await Promise.all([
    desk.leadsVersion(view),
    view === "leads" ? null : desk.leadsVersion("leads"),
    desk.countSpamAndTest(),
  ]);
  const leads = real ?? inView;
  const arrived = since !== undefined && leads.maxId !== null && leads.maxId > since;
  const newest = arrived && leads.maxId !== null ? await desk.getLead(leads.maxId) : null;
  return {
    version: [inView.total, inView.maxId, inView.updatedAt, inView.pending, leads.maxId, counts.spam, counts.test].join(":"),
    lastId: inView.maxId,
    lastLeadId: leads.maxId,
    leadsTotal: leads.total,
    newLead: newest ? { id: newest.id, fromEmail: newest.fromEmail, subject: newest.subject } : null,
  };
}
