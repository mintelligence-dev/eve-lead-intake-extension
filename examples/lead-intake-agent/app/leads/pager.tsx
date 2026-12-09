"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import type { ReactNode } from "react";
import { pageRange } from "@/components/ui/pagination";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";

// The Mintel pagination's look, as links: each page has a URL that can be opened in a new tab or shared.
const CELL =
  "relative inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-2 font-medium text-sm tabular-nums outline-none transition-colors duration-300 focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-10 pointer-coarse:min-w-10";

/** "Showing 1–10 of 42" and the page links. `query` is the current filters, without the page. */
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
  const { t } = useI18n();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const href = (target: number) => {
    const params = new URLSearchParams(query);
    if (target > 1) params.set("page", String(target));
    return `/leads${params.size ? `?${params}` : ""}`;
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-sm">
      <p className="text-muted-foreground">{fmt(t.leads.showing, { from, to, total })}</p>
      {pageCount > 1 ? (
        <nav aria-label={t.leads.pageNav}>
          <ul className="flex items-center gap-0.5 sm:gap-1">
            <li>
              <PageLink disabled={page <= 1} href={href(page - 1)} label={t.leads.prevPage}>
                <ChevronLeftIcon className="size-4" />
              </PageLink>
            </li>
            {pageRange(page, pageCount).map((p, index) =>
              p === "…" ? (
                <li aria-hidden className="px-0.5 text-muted-foreground sm:px-1" key={`gap-${index}`}>
                  …
                </li>
              ) : (
                <li key={p}>
                  <PageLink current={p === page} href={href(p)}>
                    {p}
                  </PageLink>
                </li>
              ),
            )}
            <li>
              <PageLink disabled={page >= pageCount} href={href(page + 1)} label={t.leads.nextPage}>
                <ChevronRightIcon className="size-4" />
              </PageLink>
            </li>
          </ul>
        </nav>
      ) : null}
    </div>
  );
}

function PageLink({
  href,
  current = false,
  disabled = false,
  label,
  children,
}: {
  readonly href: string;
  readonly current?: boolean;
  readonly disabled?: boolean;
  readonly label?: string;
  readonly children: ReactNode;
}) {
  if (disabled) {
    return (
      <span aria-disabled="true" aria-label={label} className={cn(CELL, "opacity-40")} role="link">
        {children}
      </span>
    );
  }
  return (
    <Link
      aria-current={current ? "page" : undefined}
      aria-label={label}
      className={cn(CELL, current ? "bg-brand text-brand-foreground shadow-md shadow-brand/25" : "hover:bg-muted")}
      href={href}
      title={label}
    >
      <PendingContent>{children}</PendingContent>
    </Link>
  );
}

/** The link's content, or a spinner while the clicked page loads (the store can take a moment). */
function PendingContent({ children }: { readonly children: ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className="size-3.5" /> : <>{children}</>;
}
