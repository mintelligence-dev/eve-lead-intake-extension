import { Suspense } from "react";
import { LeadsSkeleton } from "./leads-skeleton";

/** Shown at once when the leads page is opened or its filters change, until the store answers. */
export default function Loading() {
  return (
    <Suspense>
      <LeadsSkeleton />
    </Suspense>
  );
}
