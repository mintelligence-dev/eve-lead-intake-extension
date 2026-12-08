// The settings the lead store needs: which Google Sheet holds the leads and how
// links and login cookies are signed. Set once per process, either by the
// mounted extension (from its config) or by openLeadDesk() in code that runs
// outside the agent, such as a web page. Nothing here reads environment variables.

export type SheetsConfig = {
  /** The spreadsheet id, or its full https://docs.google.com/spreadsheets/d/<id>/… link. */
  readonly spreadsheetId: string;
  /**
   * The service account's JSON key (the downloaded file's text, or that text in base64).
   * Share the spreadsheet with the key's client_email as Editor.
   */
  readonly serviceAccountKey: string;
};

export type LeadStoreConfig = {
  /** The Google Sheet for leads and settings. Tabs "Leads" and "Settings" are created on first use. */
  readonly sheets?: SheetsConfig | undefined;
  /**
   * Signs admin login cookies and, unless `form.secret` is set, customer form
   * links. Leave out to generate one on first use and keep it in the Settings tab.
   */
  readonly sessionSecret?: string | undefined;
  readonly form?: {
    /** Public address of the web app; a form link is `<baseUrl>/f/<token>`. Leave out for no form links. */
    readonly baseUrl?: string | undefined;
    /** A separate secret for form links. */
    readonly secret?: string | undefined;
    /** How many days a form link works. */
    readonly validDays?: number | undefined;
  };
};

let current: LeadStoreConfig | null = null;

export function configureLeadStore(config: LeadStoreConfig): void {
  if (current && current.sheets?.spreadsheetId !== config.sheets?.spreadsheetId) {
    throw new Error("The lead store is already configured with a different spreadsheet. Use one spreadsheet per process.");
  }
  current = config;
}

export function leadStoreConfig(): LeadStoreConfig {
  if (!current) {
    throw new Error("The lead store is not configured. Mount the lead extension, or call openLeadDesk() first.");
  }
  return current;
}
