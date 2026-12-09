# @mintelligence/eve-lead-intake

An [eve](https://eve.dev) extension that reads inbound customer emails, scores and saves each lead (Hot / Warm / Cold), and replies with a short acknowledgment and a contact-form link. Leads and settings live in Postgres or, instead, in a Google Sheet (a service account writes it); email goes through [Resend](https://resend.com). Email thread state lives in Redis when set, else in Postgres, else in memory.

Add it to an eve agent with one command, which installs this package and writes `agent/extensions/lead.ts`, a starting mount:

```bash
eve add https://cdn.jsdelivr.net/npm/@mintelligence/eve-lead-intake/r/lead-intake.json
```

Or install it and mount it yourself:

```bash
npm install @mintelligence/eve-lead-intake
```

Needs eve 1.4 or later and Node.js 24. Source, the example app and the Thai docs are in the [repository](https://github.com/mintelligence-dev/eve-lead-intake-extension).

## Mount it

```ts
// agent/extensions/lead.ts
import lead from "@mintelligence/eve-lead-intake";

export default lead({
  databaseUrl: process.env.DATABASE_URL,
  // or, instead of Postgres, a Google Sheet:
  // sheets: { spreadsheetId: process.env.GOOGLE_SHEET_ID!, serviceAccountKey: process.env.GOOGLE_SERVICE_ACCOUNT_KEY! },
  email: { fromAddress: "leads@mail.example.com", replyTo: "inbox@example.com" },
  enrichment: { contextApiKey: process.env.CONTEXT_API_KEY! },
  form: { baseUrl: "https://leads.example.com" },
  dataLanguage: "English",
});
```

The file name is the prefix. Mounted as `lead.ts`, the agent gets:

| Contribution | Name | What it does |
|---|---|---|
| Channel | `lead__resend` | Resend webhook at `/eve/v1/resend`. Saves each email before the model runs, skips automated mail, dedupes webhook retries, never replies to spam, caps replies per thread per day, and appends the form link to the first reply. |
| Connection | `lead__context` | context.dev's MCP server ([`connection/context`](https://eve.dev/integrations/context)), signed in with `enrichment.contextApiKey` and limited to `brand-retrieve-unified` and `web-search`. Not added without a key. |
| Tool | `lead__save_lead` | Saves the lead: intent, score, reason and the configured fields. Completes the row the channel saved. |
| Instructions | `1-workflow.md`, `2-lead-fields.ts` | The intake workflow, the scoring rubric, the untrusted-input rules, and the live field list. They don't set the agent's identity. |
| Channel | `lead__lead-admin` | `POST /eve/v1/lead-admin/reanalyze/:leadId` for a signed-in admin. |
| Schedule | `lead__daily-maintenance` | Daily at 02:00 UTC: re-runs stuck analyses and, when thread state is in Postgres, deletes expired thread state. |

## Settings

| Setting | Default | |
|---|---|---|
| `databaseUrl` | none | Postgres URL. Tables are created on first use. Set this or `sheets`, not both; without either, saving fails. |
| `sheets.spreadsheetId` | none | Instead of Postgres: the spreadsheet's link or id. Tabs `Leads` and `Settings` and their column names are created on first use. |
| `sheets.serviceAccountKey` | none | The service account's JSON key (the file's text, or base64 of it). Share the spreadsheet with its `client_email` as Editor. |
| `redisUrl` | none | No longer used: email thread state lives in the eve session. Still accepted so existing mounts keep working. |
| `sessionSecret` | generated | Signs admin cookies and form links. Generated once and kept in `app_settings` or the `Settings` tab when left out (with a sheet, readable by anyone who can open it). |
| `email.fromAddress` | required | Sender address of replies. |
| `email.fromName` | `"Lead Intake Bot"` | |
| `email.replyTo` | none | Your inbound address, so customer replies come back. |
| `email.apiKey`, `email.webhookSecret` | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` | Read by the Resend adapter when left out. |
| `email.maxFollowUpsPerDay` | `3` | |
| `enrichment.contextApiKey` | none | context.dev API key for the `context` connection (sent as a Bearer token; no Vercel Connect). Leave `enrichment` out to skip the company lookup. |
| `form.baseUrl` | none | Public origin of the page that serves `/f/<token>`. Leave out to send no form link. |
| `form.secret`, `form.validDays` | session secret, `14` | |
| `dataLanguage` | `"Thai"` | Language of the lead data the model writes. Replies follow the customer. |

## The desk

Code that runs outside the agent, like the web pages that list leads or show the customer form, uses the desk with the same settings:

```ts
import { openLeadDesk } from "@mintelligence/eve-lead-intake/desk";

export const desk = openLeadDesk({ databaseUrl, sheets, sessionSecret, form });

await desk.listLeadsPage(search, { view: "leads" }, 1, 10);
await desk.verifyFormToken(token);
```

Anyone who can call the desk can read and change every lead. Check your own sign-in first, for example with `desk.isAdminRequest(request)`. The [example app](../../examples/lead-intake-agent) shows the full setup: one config module shared by the mount and the desk.

## Limits

- Email-first: mounting the extension always adds the Resend channel.
- One database or spreadsheet per process. With a Google Sheet there are no transactions: writes are serialized per process, and every read loads the whole Leads tab (fine for thousands of rows). Don't delete or sort rows by hand; lead ids come from row positions.
- Resend only. `channels/resend.ts` is an eve channel on Resend's API; a customer's reply joins its thread through the `References` header.
