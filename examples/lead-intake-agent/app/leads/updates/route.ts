import type { LeadView } from "@eve-lead-intake-extension/eve/desk";
import { leadUpdates } from "@/lib/lead-updates";
import { isAdmin } from "@/lib/require-admin";

export const dynamic = "force-dynamic";

// The leads page polls this to see whether anything changed (see live-updates.tsx).
export async function GET(request: Request) {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const param = new URL(request.url).searchParams.get("view");
  const view: LeadView = param === "spam" || param === "test" ? param : "leads";
  try {
    return Response.json(await leadUpdates(view), { headers: { "Cache-Control": "no-store" } });
  } catch {
    // The store is unreachable: the page keeps what it shows and asks again later.
    return Response.json({ error: "Store unavailable" }, { status: 503 });
  }
}
