import { AiTestPage } from "@/app/_components/ai-test-page";
import { shellCounts } from "@/lib/shell-counts";

export const dynamic = "force-dynamic";

export default async function TestResultPage({
  params,
}: {
  readonly params: Promise<{ readonly sessionId: string }>;
}) {
  const [{ sessionId }, counts] = await Promise.all([params, shellCounts()]);
  return <AiTestPage counts={counts} sessionId={sessionId} />;
}
