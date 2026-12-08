import { defineDynamic, defineMcpClientConnection } from "eve/connections";
import { useMountedConfig } from "../lib/shared";

// context.dev's hosted MCP server: the eve registry's `connection/context`
// (https://eve.dev/integrations/context). Mounted as `<mount>__context`, so its
// tools are `lead__context__brand-retrieve-unified` and so on.
//
// The registry version signs in through Vercel Connect as each end-user. An
// inbound email has no signed-in user, so this one acts as the app with the
// team's context.dev API key, which the server accepts as a Bearer token for
// clients that can't run OAuth. Without a key there is no connection, and the
// agent works from the email alone.
//
// Only read-only lookups are allowed: email text is untrusted, and the server
// also has tools that start paid crawls and batches or change account settings.

export default defineDynamic(async () => {
  const apiKey = useMountedConfig().enrichment?.contextApiKey;
  if (!apiKey) return null;
  return defineMcpClientConnection({
    url: "https://mcp.context.dev/mcp",
    description:
      "context.dev: look up the company behind a lead's email address (brand-retrieve-unified, type by_email), " +
      "with a web search when no company profile is found.",
    // eve keys stored authorization state on this; a different key is a different account.
    instanceKey: `context.dev:${await fingerprint(apiKey)}`,
    auth: { principalType: "app", getToken: async () => ({ token: apiKey }) },
    tools: { allow: ["brand-retrieve-unified", "web-search"] },
  });
});

/** A short, non-reversible id for the API key (never the key itself). */
async function fingerprint(secret: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)));
  return Array.from(digest.slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
