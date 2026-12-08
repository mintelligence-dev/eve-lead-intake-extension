import { AiTestPage } from "@/app/_components/ai-test-page";
import { shellCounts } from "@/lib/shell-counts";

export const dynamic = "force-dynamic";

export default async function NewTestPage() {
  return <AiTestPage counts={await shellCounts()} />;
}
