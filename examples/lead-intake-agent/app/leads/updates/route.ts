import type { LeadView } from "@mintelligence/eve-lead-intake/desk";
import { leadUpdates } from "@/lib/lead-updates";
import { isAdmin } from "@/lib/require-admin";

export const dynamic = "force-dynamic";

// The leads page polls this to see whether anything changed (see live-updates.tsx).
// ?view= the page's view · ?since= the highest real-lead id the page shows.
export async function GET(request: Request) {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const param = params.get("view");
  const view: LeadView = param === "spam" || param === "test" ? param : "leads";
  const since = params.has("since") ? Number(params.get("since")) : Number.NaN;
  try {
    const updates = await leadUpdates(view, Number.isSafeInteger(since) && since >= 0 ? since : undefined);
    return Response.json(updates, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // The store is unreachable: the page keeps what it shows and asks again later.
    return Response.json({ error: "Store unavailable" }, { status: 503 });
  }
}
