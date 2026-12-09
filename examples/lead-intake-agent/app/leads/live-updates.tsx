"use client";

import type { LeadView } from "@mintelligence/eve-lead-intake/desk";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/messages";
import type { LeadUpdates } from "@/lib/lead-updates";
import { cn } from "@/lib/utils";

const POLL_MS = 30_000;

/**
 * Keeps the leads page current without a reload: while the tab is visible it asks the server every
 * 30 seconds whether anything changed, refreshes the page if so, and announces new leads with a toast.
 * Renders the small "Live" pill for the page header.
 */
export function LiveUpdates({
  view,
  current,
  showingLatest,
}: {
  readonly view: LeadView;
  /** The state the page was rendered from. */
  readonly current: LeadUpdates;
  /** True on the unfiltered first page, where a new lead shows up at the top. */
  readonly showingLatest: boolean;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [refreshing, startRefresh] = useTransition();
  // What the page shows now. A page render (a refresh, or a save on this page) brings the new state.
  const known = useRef(current);
  useEffect(() => {
    known.current = current;
  }, [current]);

  // The latest values for the polling loop, which outlives renders.
  const latest = useRef({ t, showingLatest });
  useEffect(() => {
    latest.current = { t, showingLatest };
  }, [t, showingLatest]);

  useEffect(() => {
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const before = known.current;
        const since = before.lastLeadId ?? 0;
        const response = await fetch(`/leads/updates?view=${view}&since=${since}`, { cache: "no-store" });
        if (!response.ok) return;
        const next = (await response.json()) as LeadUpdates;
        if (next.version === before.version) return;

        // Ids only grow, so a higher one is a lead that arrived (its email date may be older).
        if (next.newLead && next.newLead.id > since) {
          const { t: messages, showingLatest: atTop } = latest.current;
          toast.success(fmt(messages.live.newLeads, { n: Math.max(1, next.leadsTotal - before.leadsTotal) }), {
            description: fmt(messages.live.from, { email: next.newLead.fromEmail, subject: next.newLead.subject }),
            action: atTop ? undefined : { label: messages.live.show, onClick: () => router.push("/leads") },
          });
        }
        known.current = next;
        startRefresh(() => router.refresh());
      } catch {
        // Offline or the store is down: try again on the next tick.
      } finally {
        busy = false;
      }
    };

    const timer = setInterval(check, POLL_MS);
    // Coming back to the tab: check at once instead of waiting for the next tick.
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, view]);

  return (
    <span
      className="hidden h-8 items-center gap-2 rounded-full border bg-background/60 px-3 font-medium text-muted-foreground text-xs sm:inline-flex"
      title={t.live.hint}
    >
      <span aria-hidden className="relative flex size-2">
        <span
          className={cn(
            "absolute inline-flex size-full rounded-full bg-success opacity-60 motion-safe:animate-ping",
            refreshing && "bg-brand",
          )}
        />
        <span className={cn("relative inline-flex size-2 rounded-full bg-success", refreshing && "bg-brand")} />
      </span>
      {t.live.on}
    </span>
  );
}
