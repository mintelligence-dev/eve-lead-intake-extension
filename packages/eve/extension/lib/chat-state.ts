import { createMemoryState } from "@chat-adapter/state-memory";
import { createRedisState } from "@chat-adapter/state-redis";
import type { StateAdapter } from "chat";
import { resilientState } from "./resilient-state";

// Chat state (thread subjects, Message-IDs, subscriptions, locks, dedupe and
// follow-up counters). It needs atomic writes and many small reads per email,
// which Google Sheets can't give, so it lives in Redis when `redisUrl` is set
// (e.g. Upstash from the Vercel Marketplace). Without Redis it is kept in
// memory: fine for one long-running process, but on serverless a customer's
// reply can lose its thread (no "Re:" headers, treated as a new email).
// Redis keys expire by themselves; nothing needs cleaning up.

const KEY_PREFIX = "lead-intake";

export function createChatState(redisUrl: string | undefined): StateAdapter {
  if (!redisUrl) return createMemoryState();
  return resilientState(createRedisState({ url: redisUrl, keyPrefix: KEY_PREFIX }), createMemoryState());
}
