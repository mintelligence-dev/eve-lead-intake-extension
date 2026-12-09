"use client";

import { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils";

/**
 * A thin bar sweeping along the bottom edge while the clicked link's page loads. Place it inside a Link
 * (or a positioned box inside one) with overflow hidden. Always rendered, so showing it shifts nothing.
 */
export function LinkPending({ className }: { readonly className?: string }) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden opacity-0 transition-opacity duration-200",
        pending && "opacity-100",
        className,
      )}
    >
      <span className="block h-full w-1/3 bg-[image:var(--brand-gradient)] motion-safe:animate-link-pending" />
    </span>
  );
}
