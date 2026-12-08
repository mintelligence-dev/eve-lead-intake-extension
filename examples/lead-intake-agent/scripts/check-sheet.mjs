// Checks the Google Sheet setup: signs in as the service account, creates the
// "Leads" and "Settings" tabs (with their column names) if they're missing,
// and counts the leads. Changes nothing else.
//
// Run from examples/lead-intake-agent, after `npm run build:eve` at the repository root:
//   node --env-file=.env.local scripts/check-sheet.mjs
import { openLeadDesk } from "@eve-lead-intake-extension/eve/desk";

const spreadsheetId = process.env.GOOGLE_SHEET_ID?.trim();
const serviceAccountKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.trim();
if (!spreadsheetId || !serviceAccountKey) {
  console.error("Set GOOGLE_SHEET_ID and GOOGLE_SERVICE_ACCOUNT_KEY in .env.local first.");
  process.exit(1);
}

const desk = openLeadDesk({ sheets: { spreadsheetId, serviceAccountKey } });
try {
  const [leads, { spam, test }, fields] = await Promise.all([
    desk.listLeads(),
    desk.countSpamAndTest(),
    desk.getLeadFields(),
  ]);
  console.log(`OK: ${leads.length} leads, ${spam} spam, ${test} test · ${fields.length} lead fields`);
} catch (error) {
  console.error(`Failed: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
