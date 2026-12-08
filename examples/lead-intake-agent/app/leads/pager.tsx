"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Pagination } from "@/components/ui/pagination";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/messages";

/** "Showing 1–10 of 42" and the page numbers. `query` is the current filters, without the page. */
export function Pager({
  page,
  pageSize,
  total,
  query,
}: {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly query: string;
}) {
  const router = useRouter();
  const { locale, t } = useI18n();
  // The next page waits on the store: show a spinner until it arrives.
  const [pending, startTransition] = useTransition();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const go = (target: number) => {
    const params = new URLSearchParams(query);
    if (target > 1) params.set("page", String(target));
    startTransition(() => router.push(`/leads${params.size ? `?${params}` : ""}`));
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-sm">
      <p className="flex items-center gap-2 text-muted-foreground">
        {fmt(t.leads.showing, { from, to, total })}
        {pending ? <Spinner className="size-3.5 text-brand" /> : null}
      </p>
      {pageCount > 1 ? <Pagination locale={locale} onPageChange={go} page={page} pageCount={pageCount} /> : null}
    </div>
  );
}
