import lead from "@mintelligence/eve-lead-intake";

// Lead intake from inbound email: the Resend email channel (webhook /eve/v1/resend), the
// lead__save_lead tool, the intake instructions, a re-analyze route and a daily maintenance job.
// Every setting: https://github.com/mintelligence-dev/eve-lead-intake-extension/tree/main/packages/eve
export default lead({
  // Where leads are kept: Postgres (any provider; the pooled URL on serverless)…
  databaseUrl: process.env.DATABASE_URL,
  // …or a Google Sheet instead. Set one, not both. Share the sheet with the service
  // account's client_email as Editor.
  // sheets: {
  //   spreadsheetId: process.env.GOOGLE_SHEET_ID!,               // the sheet's link or id
  //   serviceAccountKey: process.env.GOOGLE_SERVICE_ACCOUNT_KEY!, // the service account's JSON key
  // },

  // Email in and out through Resend. RESEND_API_KEY and RESEND_WEBHOOK_SECRET are read from the
  // environment. Point a Resend inbound webhook (email.received) at /eve/v1/resend.
  email: {
    fromAddress: process.env.RESEND_FROM_ADDRESS ?? "onboarding@resend.dev", // a verified domain in production
    replyTo: process.env.RESEND_REPLY_TO, // your inbound address
  },

  // Look up each sender's company through context.dev's MCP server. Leave out to work from
  // the email alone.
  // enrichment: { contextApiKey: process.env.CONTEXT_API_KEY! },

  // A link in the first reply to a form where the customer confirms their details. The form
  // page lives in your web app: see the example app and openLeadDesk() in the README.
  // form: { baseUrl: "https://leads.your-domain.example" },

  // The language the agent writes lead data in (the default is Thai). Replies always follow
  // the customer's language.
  dataLanguage: "English",
});
