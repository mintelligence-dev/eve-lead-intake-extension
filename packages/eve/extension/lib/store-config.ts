// The settings the lead store needs: where leads are kept (Postgres or a Google
// Sheet) and how links and login cookies are signed. Set once per process,
// either by the mounted extension (from its config) or by openLeadDesk() in
// code that runs outside the agent, such as a web page. Nothing here reads
// environment variables.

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
  /**
   * Postgres URL (any provider) for leads and settings. Use the provider's pooled URL on
   * serverless. Set this or `sheets`, not both.
   */
  readonly databaseUrl?: string | undefined;
  /**
   * A Google Sheet for leads and settings instead of Postgres. Tabs "Leads" and "Settings" are
   * created on first use. Set this or `databaseUrl`, not both.
   */
  readonly sheets?: SheetsConfig | undefined;
  /**
   * Signs admin login cookies and, unless `form.secret` is set, customer form
   * links. Leave out to generate one on first use and keep it in the lead store.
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

export type LeadStoreKind = "postgres" | "sheets";

let current: LeadStoreConfig | null = null;

export function configureLeadStore(config: LeadStoreConfig): void {
  if (
    current &&
    ((current.databaseUrl || undefined) !== (config.databaseUrl || undefined) ||
      current.sheets?.spreadsheetId !== config.sheets?.spreadsheetId)
  ) {
    throw new Error("The lead store is already configured with a different database or spreadsheet. Use one store per process.");
  }
  current = config;
}

export function leadStoreConfig(): LeadStoreConfig {
  if (!current) {
    throw new Error("The lead store is not configured. Mount the lead extension, or call openLeadDesk() first.");
  }
  return current;
}

/** Which store holds the leads. Throws when neither or both are configured. */
export function leadStoreKind(): LeadStoreKind {
  const { databaseUrl, sheets } = leadStoreConfig();
  if (databaseUrl && sheets) {
    throw new Error(
      "Both a Postgres databaseUrl and a Google Sheet (sheets) are configured for the lead store. Set only one.",
    );
  }
  if (databaseUrl) return "postgres";
  if (sheets) return "sheets";
  throw new Error("No lead store is configured: set databaseUrl (Postgres) or sheets (Google Sheets).");
}
