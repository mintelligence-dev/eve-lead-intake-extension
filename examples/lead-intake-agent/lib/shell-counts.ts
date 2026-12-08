import { desk } from "@/lead.desk";

/** Spam and test counts for the sidebar badges; zero if the store can't be reached (the page shows its own error). */
export async function shellCounts(): Promise<{ spam: number; test: number }> {
  try {
    return await desk.countSpamAndTest();
  } catch {
    return { spam: 0, test: 0 };
  }
}
