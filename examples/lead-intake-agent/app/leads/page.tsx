import { DownloadIcon, FlaskConicalIcon, InboxIcon, LayersIcon, SearchIcon, SearchXIcon, ShieldCheckIcon, SparklesIcon, XIcon } from "lucide-react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { AppShell, type ShellPage } from "@/components/app-shell";
import { LinkPending } from "@/components/link-pending";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { BlurFade } from "@/components/ui/blur-fade";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { MagicCard } from "@/components/ui/magic-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ShineBorder } from "@/components/ui/shine-border";
import { cn } from "@/lib/utils";
import { fmt } from "@/lib/i18n/messages";
import { getI18n } from "@/lib/i18n/server";
import { leadUpdates, type LeadUpdates } from "@/lib/lead-updates";
import { LEAD_SCORES, SCORE_LABELS, oneOf, visibleFields, type LeadScore } from "@mintelligence/eve-lead-intake-core";
import type { Lead, LeadView } from "@mintelligence/eve-lead-intake/desk";
import { desk } from "@/lead.desk";
import { SCORE_ICONS, SCORE_MOTION, SCORE_TEXT } from "./lead-badges";
import { LeadsTable } from "./leads-table";
import { LiveUpdates } from "./live-updates";
import { Pager } from "./pager";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;

export default async function LeadsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ q?: string; view?: string; score?: string; page?: string }>;
}) {
  const { q, view, score: scoreParam, page: pageParam } = await searchParams;
  const page = Math.max(1, Math.floor(Number(pageParam)) || 1);
  const search = q?.trim() ?? "";
  const leadView: LeadView = view === "spam" || view === "test" ? view : "leads";
  const spamView = leadView === "spam";
  const testView = leadView === "test";
  const score = spamView ? null : oneOf(LEAD_SCORES, scoreParam);
  let leads: Lead[] = [];
  let total = 0;
  let counts = { spam: 0, test: 0 };
  // Totals per score for the stat cards, with the same search and view (not the score filter).
  let scoreTotals: Record<"all" | LeadScore, number> | null = null;
  // What the page is rendered from, for the live updates to compare against.
  let updates: LeadUpdates | null = null;
  let error: string | undefined;
  // Fetched together: each await is a round trip to the database or Google Sheet
  // (the Sheets store shares one read between calls made at the same time).
  const [allFields, { t }] = await Promise.all([desk.getLeadFields(), getI18n()]);
  const fields = visibleFields(allFields);

  try {
    const totalFor = async (value: LeadScore | null) =>
      (await desk.listLeadsPage(search, { view: leadView, score: value }, 1, 1)).total;
    const [result, spamAndTest, totals, current] = await Promise.all([
      desk.listLeadsPage(search, { view: leadView, score }, page, PAGE_SIZE),
      desk.countSpamAndTest(),
      spamView ? null : Promise.all([totalFor(null), totalFor("hot"), totalFor("warm"), totalFor("cold")]),
      // Only the live updates need this: without it the page still shows, just without them.
      leadUpdates(leadView).catch(() => null),
    ]);
    ({ leads, total } = result);
    counts = spamAndTest;
    updates = current;
    if (totals) scoreTotals = { all: totals[0], hot: totals[1], warm: totals[2], cold: totals[3] };
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Failed to load leads.";
  }

  // The current filters as a query string; links change one of them.
  const query = (changes: { score?: LeadScore | null } = {}) => {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (leadView !== "leads") params.set("view", leadView);
    const value = "score" in changes ? changes.score : score;
    if (value) params.set("score", value);
    return params;
  };
  const href = (params: URLSearchParams) => `/leads${params.size ? `?${params}` : ""}`;
  const exportHref = `/leads/export${query().size ? `?${query()}` : ""}`;
  const clearSearchHref = href(new URLSearchParams(leadView !== "leads" ? { view: leadView } : {}));
  // Past the last page (e.g. after deleting its only row): go to page 1.
  if (!error && leads.length === 0 && page > 1) redirect(href(query()));

  const active: ShellPage = spamView ? "spam" : testView ? "test" : "leads";
  const title = spamView ? t.leads.spamTitle : testView ? t.leads.testTitle : t.common.leads;
  const description = spamView ? t.leads.spamSubtitle : testView ? t.leads.testSubtitle : t.leads.subtitle;

  return (
    <AppShell
      actions={
        <>
          {updates ? (
            <LiveUpdates current={updates} showingLatest={leadView === "leads" && !search && !score && page === 1} view={leadView} />
          ) : null}
          <Button asChild size="sm" variant="outline">
            {/* Plain anchor: the route returns a file download, not a page. */}
            <a download href={exportHref}>
              <DownloadIcon className="size-4" />
              <span className="sr-only sm:not-sr-only">{t.leads.exportExcel}</span>
            </a>
          </Button>
          <Button asChild className="relative" size="sm" variant="brand">
            <Link href="/s">
              <ShineBorder borderWidth={1.5} duration={8} shineColor={["#ffffff", "#ffffffaa"]} />
              <SparklesIcon className="size-4 motion-safe:animate-pulse" />
              <span className="sr-only sm:not-sr-only">{t.common.aiTest}</span>
            </Link>
          </Button>
        </>
      }
      active={active}
      counts={counts}
      description={description}
      title={title}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        {scoreTotals ? (
          <nav aria-label={t.leads.scoreFilter} className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            {([null, ...LEAD_SCORES] as const).map((value, index) => {
              const Icon = value ? SCORE_ICONS[value] : LayersIcon;
              const selected = score === value;
              return (
                // Cards fade in one after another; a spotlight follows the mouse; the selected one has a moving shine.
                <BlurFade delay={index * 0.07} key={value ?? "all"}>
                  <Link
                    aria-current={selected ? "true" : undefined}
                    className="block h-full rounded-2xl shadow-xs outline-none transition-all duration-300 hover:-translate-y-1 hover:shadow-lg focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    href={href(query({ score: value }))}
                    title={t.leads.filterHint}
                  >
                    <MagicCard className="h-full rounded-2xl">
                      {selected ? <ShineBorder borderWidth={2} className="rounded-2xl" duration={10} /> : null}
                      {/* Filtering waits on the store: a bar sweeps along the clicked card until the list arrives. */}
                      <LinkPending className="-bottom-px h-1" />
                      <div className="flex flex-col gap-2 p-4 sm:p-5">
                        <span className="flex items-center gap-2 text-muted-foreground text-sm">
                          <span
                            className={cn(
                              "flex size-7 items-center justify-center rounded-lg bg-muted transition-transform duration-300 ease-spring-bouncy group-hover:scale-110",
                              value ? SCORE_TEXT[value] : "text-brand",
                            )}
                          >
                            <Icon className={cn("size-4", value && SCORE_MOTION[value])} />
                          </span>
                          {value ? SCORE_LABELS[value] : t.leads.statTotal}
                        </span>
                        <NumberTicker
                          className="font-bold font-heading text-3xl text-foreground tabular-nums"
                          delay={index * 0.07}
                          value={scoreTotals[value ?? "all"]}
                        />
                      </div>
                      {selected ? (
                        <span aria-hidden className="absolute top-4 right-4 flex size-2">
                          <span className="absolute inline-flex size-full rounded-full bg-brand opacity-75 motion-safe:animate-ping" />
                          <span className="relative inline-flex size-2 rounded-full bg-brand" />
                        </span>
                      ) : null}
                    </MagicCard>
                  </Link>
                </BlurFade>
              );
            })}
          </nav>
        ) : null}

        <BlurFade delay={0.25}>
          <Card className="gap-0 overflow-hidden py-0">
            <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3">
              <form action="/leads" className="flex min-w-60 flex-1 items-center gap-2 sm:max-w-md" role="search">
                <div className="relative flex-1">
                  <SearchIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 size-4 text-muted-foreground" />
                  <Input
                    aria-label={t.leads.searchLabel}
                    className="pl-9"
                    defaultValue={search}
                    name="q"
                    placeholder={t.leads.searchPlaceholder}
                  />
                </div>
                {leadView !== "leads" ? <input name="view" type="hidden" value={leadView} /> : null}
                {score ? <input name="score" type="hidden" value={score} /> : null}
                <Button size="sm" type="submit" variant="secondary">
                  {t.leads.search}
                </Button>
                {search ? (
                  <Button asChild aria-label={t.leads.clearSearch} size="icon-sm" title={t.leads.clearSearch} variant="ghost">
                    <Link href={clearSearchHref}>
                      <XIcon className="size-4" />
                    </Link>
                  </Button>
                ) : null}
              </form>
              <p className="ml-auto text-muted-foreground text-sm">
                {search ? fmt(t.leads.searchResult, { q: search }) : ""}
                {fmt(t.leads.count, { n: total })}
              </p>
            </div>

            {error ? (
              <div className="p-5">
                <Alert variant="destructive">
                  <AlertTitle>{t.leads.loadFailed}</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              </div>
            ) : leads.length === 0 ? (
              <EmptyState
                action={
                  search ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={clearSearchHref}>{t.leads.clearSearch}</Link>
                    </Button>
                  ) : spamView ? null : (
                    <Button asChild size="sm" variant="brand">
                      <Link href="/s">
                        <SparklesIcon className="size-4" />
                        {t.common.aiTest}
                      </Link>
                    </Button>
                  )
                }
                className="m-5 border-dashed"
                description={search || spamView ? undefined : t.leads.emptyHint}
                icon={
                  <span className="flex motion-safe:animate-float">
                    {search ? <SearchXIcon /> : spamView ? <ShieldCheckIcon /> : testView ? <FlaskConicalIcon /> : <InboxIcon />}
                  </span>
                }
                title={search ? t.leads.noMatch : spamView ? t.leads.noSpam : testView ? t.leads.noTest : t.leads.empty}
              />
            ) : (
              <>
                {/* A new key per filter and page: rows count as new only when they arrive on the same list. */}
              <LeadsTable fields={fields} key={`${query()}#${page}`} latestId={updates ? (updates.lastId ?? 0) : null} leads={leads} />
                <Pager page={page} pageSize={PAGE_SIZE} query={query().toString()} total={total} />
              </>
            )}
          </Card>
        </BlurFade>
      </div>
    </AppShell>
  );
}
