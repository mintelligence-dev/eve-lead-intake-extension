import { isAutomatedEmail, leadPrompt } from "@mintelligence/eve-lead-intake-core";
import { defineChannel, POST } from "eve/channels";
import { Resend } from "resend";
import { redispatchStuckAnalyses } from "../lib/analysis-retry";
import { parseEmailAddress, renderEmail, stripHtml, threadAddress, threadIdFor } from "../lib/email-thread";
import { formUrl } from "../lib/form-token";
import { claimFormLink, recordInboundEmail, subjectForThread, threadLeadIsSpam } from "../lib/leads-db";
import { useMountedConfig } from "../lib/shared";

// Customer email through Resend, as an eve channel of its own (`defineChannel`), the same way as
// the LINE channels of the appointment and quotation examples. What a conversation needs between
// emails (who to write to, the subject, the Message-IDs for In-Reply-To and References, today's
// reply count) lives in the eve session's channel state, which eve saves with the session. A
// redelivered webhook is dropped by eve through `idempotencyKey`. So the lead store needs no Redis
// and no chat-state table: a Google Sheet alone is enough.
//
// Webhook: POST /eve/v1/resend, event `email.received`, signed with RESEND_WEBHOOK_SECRET.

/** What one email thread keeps between emails. Saved with the eve session. */
interface EmailThreadState {
  threadId: string | null;
  /** The customer's address. */
  to: string | null;
  /** The subject of the first email; replies go out as "Re: <subject>". */
  subject: string | null;
  /** Message-IDs of the thread's emails, oldest first, for In-Reply-To and References. */
  messageIds: string[];
  /** Replies sent today (Bangkok date isn't needed: a UTC day is a fine loop guard). */
  replies: { day: string; count: number } | null;
}

const INITIAL: EmailThreadState = { threadId: null, to: null, subject: null, messageIds: [], replies: null };

/** Per-email values a webhook passes to the session; merged into the state by `deliver`. */
type DeliveryState = { threadId?: string; to?: string; subject?: string; messageId?: string };

const MAX_TRACKED_MESSAGES = 100;
const SPAM_NOTE = "saved as spam";
const SPAM_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;

interface ReceivedEmail {
  id: string;
  from: string;
  subject: string;
  message_id: string;
  text?: string | null;
  html?: string | null;
  headers?: Record<string, unknown> | null;
}

let client: Resend | null = null;
function resendClient(apiKey: string | undefined): Resend {
  const key = apiKey || process.env.RESEND_API_KEY;
  if (!key) throw new Error("Resend API key is required (email.apiKey or RESEND_API_KEY).");
  client ??= new Resend(key);
  return client;
}

/**
 * Sessions start without auth: nobody signs in to send an email. save_lead tells a customer's lead
 * from an AI-test-page lead by that (see tools/save_lead.ts).
 */
const NO_AUTH = null;

// The first reply to a new lead carries a link to the contact form, so the customer can confirm
// name/phone/company themselves. Added here (not by the model) so the URL is always exact.
async function withFormLink(threadId: string, markdown: string): Promise<string> {
  try {
    const leadId = await claimFormLink(threadId);
    const url = leadId === null ? null : await formUrl(leadId);
    if (!url) return markdown;
    return (
      markdown +
      `\n\n---\n\nเพื่อให้ทีมติดต่อกลับได้สะดวกและรวดเร็ว รบกวนกรอกข้อมูลติดต่อสั้นๆ (ประมาณ 1 นาที):\n` +
      `[กรอกข้อมูลติดต่อกลับ](${url})\n\n` +
      `To help us get back to you faster, please share your contact details (about 1 minute): ${url}`
    );
  } catch (error) {
    console.warn("[lead-intake] could not add form link", { threadId, error });
    return markdown;
  }
}

export default defineChannel<EmailThreadState, { state: EmailThreadState }, { threadId: string }>({
  state: INITIAL,
  context: (state) => ({ state }),

  // Each email passes its thread, sender, subject and Message-ID along with the message.
  deliver(payload, channel) {
    const incoming = (payload.state ?? {}) as DeliveryState;
    const { state } = channel;
    if (incoming.threadId) state.threadId = incoming.threadId;
    if (incoming.to) state.to = incoming.to;
    if (incoming.subject && !state.subject) state.subject = incoming.subject;
    if (incoming.messageId && !state.messageIds.includes(incoming.messageId)) {
      state.messageIds = [...state.messageIds, incoming.messageId].slice(-MAX_TRACKED_MESSAGES);
    }
  },

  // Re-runs from the admin page and the daily job (`to(resendChannel, { threadId })`): the session
  // may have ended, so the thread's address and subject come from the thread id and the lead store.
  async receive({ message, target, ...send }, { from }) {
    useMountedConfig();
    const subject = (await subjectForThread(target.threadId).catch(() => null)) ?? undefined;
    const state: DeliveryState = { threadId: target.threadId, to: threadAddress(target.threadId), subject };
    return await from(target.threadId).send(message, { ...send, state });
  },

  routes: [
    POST("/eve/v1/resend", async (request, { from }) => {
      const config = useMountedConfig();
      const webhookSecret = config.email.webhookSecret || process.env.RESEND_WEBHOOK_SECRET;
      if (!webhookSecret) return new Response("Resend webhook secret is not configured.", { status: 503 });
      const resend = resendClient(config.email.apiKey);

      const body = await request.text();
      let event: { type: string; data: { email_id: string } };
      try {
        event = resend.webhooks.verify({
          payload: body,
          headers: {
            id: request.headers.get("svix-id") ?? "",
            timestamp: request.headers.get("svix-timestamp") ?? "",
            signature: request.headers.get("svix-signature") ?? "",
          },
          webhookSecret,
        }) as typeof event;
      } catch {
        return new Response("Bad signature.", { status: 401 });
      }
      if (event.type !== "email.received") return new Response(null, { status: 200 });

      const fetched = await resend.emails.receiving.get(event.data.email_id);
      if (fetched.error || !fetched.data) {
        // Let Resend retry: the email can't be read yet.
        console.error("[lead-intake] could not fetch inbound email", fetched.error);
        return new Response("Could not fetch the email.", { status: 502 });
      }
      const email = fetched.data as unknown as ReceivedEmail;
      const headers = email.headers ?? {};
      const sender = parseEmailAddress(email.from);

      // Auto-replies, bounces, mailing lists and no-reply senders never reach the agent.
      if (isAutomatedEmail({ from: sender, headers: headers as Record<string, string>, ownAddress: config.email.fromAddress })) {
        console.info("[lead-intake] skipped automated email", { from: sender });
        return new Response(null, { status: 200 });
      }

      const threadId = threadIdFor({ from: email.from, messageId: email.message_id, headers });
      const text = email.text || stripHtml(email.html || "");
      const state: DeliveryState = { threadId, to: sender, subject: email.subject, messageId: email.message_id };
      // eve drops a key it has seen, so a webhook Resend delivers again does not run twice.
      const options = { auth: NO_AUTH, idempotencyKey: `resend:${email.id}`, state };

      // A thread that already has a lead is a follow-up; the first email of a thread is a new lead.
      // Asked of the lead store, not the session, so a reply days later (after the session ended)
      // never becomes a second lead.
      const known = (await subjectForThread(threadId).catch(() => null)) !== null;
      if (known) {
        await from(threadId).send(leadPrompt({ type: "follow-up", fromEmail: sender, subject: email.subject, body: text }), options);
        return new Response(null, { status: 200 });
      }

      // Save the email before the agent runs, so a model outage can't lose the lead.
      let leadId: number | undefined;
      try {
        leadId = await recordInboundEmail({ resendEmailId: email.id, threadId, fromEmail: sender, subject: email.subject, body: text });
      } catch (error) {
        console.error("[lead-intake] could not save inbound email before analysis", error);
      }
      await from(threadId).send(leadPrompt({ type: "new-lead", fromEmail: sender, subject: email.subject, body: text, leadId }), {
        ...options,
        title: email.subject,
      });

      // Give earlier emails whose analysis never finished another run, in their own thread.
      await redispatchStuckAnalyses(async (row, prompt) => {
        const subject = row.subject || undefined;
        await from(row.threadId).send(prompt, { auth: NO_AUTH, state: { threadId: row.threadId, to: threadAddress(row.threadId), subject } });
      });
      return new Response(null, { status: 200 });
    }),
  ],

  events: {
    // The agent's reply, sent as an email in the thread.
    async "content.completed"(event, ctx) {
      const { kind, phase, value } = event.data;
      if (kind !== "text" || phase === "narration" || typeof value !== "string" || !value.trim()) return;
      const config = useMountedConfig();
      const { state } = ctx.channel;
      if (!state.threadId || !state.to) {
        console.warn("[lead-intake] reply has no thread to go to");
        return;
      }

      // Never email spam. The agent saves spam with status "spam" and ends with an internal note.
      if (value.includes(SPAM_NOTE) || (await threadLeadIsSpam(state.threadId, state.to, SPAM_LOOKBACK_MS).catch(() => false))) {
        console.info("[lead-intake] reply suppressed: lead is spam", { threadId: state.threadId });
        return;
      }

      // A last guard against reply loops with senders the header check doesn't recognize: the first
      // reply plus at most maxFollowUpsPerDay follow-up replies a day.
      const day = new Date().toISOString().slice(0, 10);
      const sentToday = state.replies?.day === day ? state.replies.count : 0;
      if (sentToday >= config.email.maxFollowUpsPerDay + 1) {
        console.info("[lead-intake] follow-up limit reached", { threadId: state.threadId });
        return;
      }

      const subject = state.subject ?? (await subjectForThread(state.threadId).catch(() => null));
      const markdown = await withFormLink(state.threadId, value);
      const { html, text } = renderEmail(markdown);
      const last = state.messageIds.at(-1);
      const fromHeader = config.email.fromName ? `${config.email.fromName} <${config.email.fromAddress}>` : config.email.fromAddress;

      const sent = await resendClient(config.email.apiKey).emails.send({
        from: fromHeader,
        to: [state.to],
        subject: subject ? `Re: ${subject}` : "New message",
        html,
        text,
        ...(config.email.replyTo ? { replyTo: config.email.replyTo } : {}),
        ...(last ? { headers: { "In-Reply-To": last, References: state.messageIds.join(" ") } } : {}),
      });
      if (sent.error) throw new Error(`Failed to send email: ${sent.error.message}`);
      state.replies = { day, count: sentToday + 1 };
    },
  },
});

