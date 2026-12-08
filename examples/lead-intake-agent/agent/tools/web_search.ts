import { disableTool } from "eve/tools";

// eve gives a Gemini model Google Search grounding as its default web_search tool.
// Grounding has its own quota, and on the Gemini free tier every request that
// carries it is refused with 429 RESOURCE_EXHAUSTED, which fails the whole turn.
// The agent looks companies up through context.dev (connections/context.ts,
// including its own web search), so it doesn't need this one.
export default disableTool();
