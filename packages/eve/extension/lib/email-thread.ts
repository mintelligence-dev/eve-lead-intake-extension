import { createHash } from "node:crypto";
import { parseMarkdown } from "chat";
import { toHtml } from "hast-util-to-html";
import { toHast } from "mdast-util-to-hast";

// Email threading without a state store. A thread id is worked out from the
// email's own headers, in the same format the Resend Chat SDK adapter used, so
// thread ids already saved with leads keep matching:
//
//   resend:<sender address>:<first 16 hex of sha256(root Message-ID)>
//
// The root is the first Message-ID in References (the conversation's first
// email), else In-Reply-To, else the email's own Message-ID.

const WHITESPACE_RE = /\s+/;
const EMAIL_IN_BRACKETS_RE = /<([^>]+)>/;

/** Every Message-ID in References and In-Reply-To, root first. Accepts Resend's JSON-array form. */
export function extractMessageIds(inReplyTo?: string, references?: string): string[] {
  const ids: string[] = [];
  const refs = references?.trim();
  if (refs) {
    if (refs.startsWith("[")) {
      try {
        const parsed: unknown = JSON.parse(refs);
        if (Array.isArray(parsed)) ids.push(...parsed.map((s) => String(s).trim()).filter(Boolean));
      } catch {
        ids.push(...refs.split(WHITESPACE_RE).filter(Boolean));
      }
    } else {
      ids.push(...refs.split(WHITESPACE_RE).filter(Boolean));
    }
  }
  const reply = inReplyTo?.trim();
  if (reply && !ids.includes(reply)) ids.push(reply);
  return ids;
}

export function hashMessageId(messageId: string): string {
  return createHash("sha256").update(messageId).digest("hex").slice(0, 16);
}

/** "Name <a@b.c>" → "a@b.c", lower-cased. */
export function parseEmailAddress(input: string): string {
  const trimmed = input.trim();
  return (trimmed.match(EMAIL_IN_BRACKETS_RE)?.[1] ?? trimmed).toLowerCase();
}

/** A header by name, whatever case Resend used. */
export function header(headers: Record<string, unknown> | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted && value != null) return String(value);
  }
  return undefined;
}

export function threadIdFor(email: { from: string; messageId: string; headers?: Record<string, unknown> }): string {
  const ids = extractMessageIds(header(email.headers, "In-Reply-To"), header(email.headers, "References"));
  const root = ids[0] ?? email.messageId;
  return `resend:${parseEmailAddress(email.from)}:${hashMessageId(root)}`;
}

/** The customer's address from a thread id. */
export function threadAddress(threadId: string): string {
  const parts = threadId.split(":");
  if (parts.length !== 3 || parts[0] !== "resend" || !parts[1] || !parts[2]) {
    throw new Error(`Invalid thread ID format: ${threadId}`);
  }
  return parts[1];
}

export function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, "").trim();
}

/** The agent's Markdown as an email body, rendered as the Resend adapter rendered it. */
export function renderEmail(markdown: string): { html: string; text: string } {
  const hast = toHast(parseMarkdown(markdown) as Parameters<typeof toHast>[0]);
  const html = hast ? toHtml(hast) : "";
  return { html, text: markdown };
}
