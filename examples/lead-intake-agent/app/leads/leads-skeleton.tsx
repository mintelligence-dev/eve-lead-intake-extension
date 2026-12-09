"use client";

import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n/client";

/** The leads page while it loads (a filter, search or page change waits on the store): same frame, shimmering placeholders. */
export function LeadsSkeleton() {
  const { t } = useI18n();
  const view = useSearchParams().get("view");
  const active = view === "spam" ? "spam" : view === "test" ? "test" : "leads";
  const title = active === "spam" ? t.leads.spamTitle : active === "test" ? t.leads.testTitle : t.common.leads;
  const description = active === "spam" ? t.leads.spamSubtitle : active === "test" ? t.leads.testSubtitle : t.leads.subtitle;

  return (
    <AppShell active={active} description={description} title={title}>
      <div aria-busy="true" className="mx-auto flex max-w-7xl flex-col gap-6">
        <span className="sr-only" role="status">
          {t.common.loading}
        </span>
        {active === "spam" ? null : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            {[0, 1, 2, 3].map((index) => (
              <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-xs sm:p-5" key={index}>
                <div className="flex items-center gap-2">
                  <Skeleton className="size-7 rounded-lg" />
                  <Skeleton className="h-4 w-20" />
                </div>
                <Skeleton className="h-8 w-12" />
              </div>
            ))}
          </div>
        )}
        <Card className="gap-0 overflow-hidden py-0">
          <div className="flex items-center gap-3 border-b px-5 py-3">
            <Skeleton className="h-9 w-full max-w-md" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div className="flex items-center gap-3 border-b px-5 py-4 last:border-0" key={index}>
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-full max-w-40" />
                <Skeleton className="h-3 w-full max-w-64" />
              </div>
              <Skeleton className="h-5 w-14 rounded-full" />
              <Skeleton className="hidden h-5 w-12 rounded-full sm:block" />
              <Skeleton className="hidden h-4 w-24 md:block" />
            </div>
          ))}
        </Card>
      </div>
    </AppShell>
  );
}
