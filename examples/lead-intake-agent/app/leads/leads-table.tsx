"use client";

import { EyeIcon, MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n/client";
import { fmt, type Locale } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";
import { fieldLabel, optionLabel, tableFields, type LeadField } from "@mintelligence/eve-lead-intake-core";
import type { Lead } from "@mintelligence/eve-lead-intake/desk";
import { AnalysisBadge } from "./analysis-badge";
import { DetailsSourceBadge, ScoreBadge, StatusBadge } from "./lead-badges";
import { DeleteLeadDialog, EditLeadDialog } from "./lead-dialogs";
import { formatLeadDate } from "./status";

/** Filled fields with their display value (choices shown in the UI language). */
const filled = (lead: Lead, fields: readonly LeadField[], locale: Locale) =>
  fields.flatMap((field) => {
    const value = lead.fields[field.key];
    return value ? [{ field, value: optionLabel(field, value, locale) }] : [];
  });

/** The customer's name if the AI or the form found one, else the email address. */
function displayName(lead: Lead, fields: readonly LeadField[], locale: Locale): string {
  return filled(lead, tableFields(fields, "contact"), locale)[0]?.value || lead.fromEmail;
}

/** Up to two initials: the first letters of the first two words (Thai names: the first letter). */
function initials(name: string): string {
  const words = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((word) => [...word][0] ?? "")
      .join("")
      .toUpperCase() || "?"
  );
}

/** A filled field's value: phone fields become tap-to-call links. */
function FieldValue({ field, value }: { readonly field: LeadField; readonly value: string }) {
  if (field.type !== "phone") return <>{value}</>;
  return (
    <a
      className="w-fit underline-offset-2 hover:underline"
      href={`tel:${value.replace(/[^\d+]/g, "")}`}
      onClick={(event) => event.stopPropagation()}
    >
      {value}
    </a>
  );
}

/** "pending" or "failed" while the AI analysis isn't done, else null. */
const pendingStatus = (lead: Lead) =>
  lead.analysisStatus === "pending" || lead.analysisStatus === "failed" ? lead.analysisStatus : null;

export function LeadsTable({
  leads,
  fields,
  latestId,
}: {
  readonly leads: readonly Lead[];
  readonly fields: readonly LeadField[];
  /** The highest lead id in the view (all pages), or null when unknown: leads above the first one seen are new. */
  readonly latestId: number | null;
}) {
  const { locale, t } = useI18n();
  const [openId, setOpenId] = useState<number | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  // Looked up by id, so the panel shows fresh data after a save refreshes the page.
  const byId = (id: number | null) => (id === null ? undefined : leads.find((lead) => lead.id === id));
  const opened = byId(openId);
  const editing = byId(editId);
  const deleting = byId(deleteId);
  const contactFields = tableFields(fields, "contact");
  const needsFields = tableFields(fields, "needs");
  const fresh = useFreshIds(leads, latestId);

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">{t.leads.colCustomer}</TableHead>
            <TableHead className="hidden md:table-cell">{t.leads.colSubject}</TableHead>
            <TableHead>{t.leads.colScore}</TableHead>
            <TableHead className="hidden lg:table-cell">{t.leads.colNeeds}</TableHead>
            <TableHead className="hidden sm:table-cell">{t.leads.colStatus}</TableHead>
            <TableHead className="hidden md:table-cell">{t.leads.colDate}</TableHead>
            <TableHead className="w-12 pr-4" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.map((lead, index) => {
            const name = displayName(lead, fields, locale);
            const [firstNeed] = filled(lead, needsFields, locale);
            return (
              <TableRow
                aria-label={`${t.leads.openDetails}: ${name}`}
                // Rows rise in one after another; hovering lifts the avatar and lights up the subject.
                className={cn(
                  "group/row cursor-pointer transition-colors duration-1000 motion-safe:animate-row-in motion-safe:[animation-delay:calc(var(--i)*55ms)]",
                  // A lead that just arrived glows for a few seconds.
                  fresh.has(lead.id) && "bg-brand/10 hover:bg-brand/15",
                )}
                key={lead.id}
                onClick={() => setOpenId(lead.id)}
                onKeyDown={(event) => {
                  if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    setOpenId(lead.id);
                  }
                }}
                style={{ "--i": index } as CSSProperties}
                tabIndex={0}
              >
                <TableCell className="py-3 pl-5">
                  <div className="flex min-w-48 items-center gap-3">
                    <span className="relative shrink-0">
                      <Avatar className="transition-transform duration-300 ease-spring-bouncy group-hover/row:scale-110 group-hover/row:ring-2 group-hover/row:ring-brand/30">
                        <AvatarFallback>{initials(name)}</AvatarFallback>
                      </Avatar>
                      {fresh.has(lead.id) ? (
                        <span aria-hidden className="absolute -top-0.5 -right-0.5 flex size-2.5">
                          <span className="absolute inline-flex size-full rounded-full bg-brand opacity-75 motion-safe:animate-ping" />
                          <span className="relative inline-flex size-2.5 rounded-full border-2 border-background bg-brand" />
                        </span>
                      ) : null}
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="max-w-56 truncate font-medium">{name}</span>
                      {name !== lead.fromEmail ? (
                        <span className="max-w-56 truncate text-muted-foreground text-xs">{lead.fromEmail}</span>
                      ) : null}
                      {/* No subject column on small screens: show it under the name. */}
                      <span className="max-w-56 truncate text-xs md:hidden">{lead.subject}</span>
                      <DetailsSourceBadge labels={t.source} lead={lead} />
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden whitespace-normal md:table-cell">
                  <p className="line-clamp-1 min-w-48 max-w-sm font-medium transition-colors group-hover/row:text-brand">{lead.subject}</p>
                  <p className="line-clamp-2 max-w-sm text-muted-foreground text-xs">{lead.body}</p>
                </TableCell>
                <TableCell>
                  <ScoreBadge reason={lead.scoreReason} score={lead.score} />
                </TableCell>
                <TableCell className="hidden whitespace-normal lg:table-cell">
                  {pendingStatus(lead) ? (
                    <AnalysisBadge leadId={lead.id} status={pendingStatus(lead) ?? "pending"} />
                  ) : (
                    <div className="max-w-xs">
                      {firstNeed ? <p className="line-clamp-1 font-medium text-sm">{firstNeed.value}</p> : null}
                      <p className="line-clamp-2 text-muted-foreground text-xs">{lead.intent}</p>
                    </div>
                  )}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <StatusBadge labels={t.status} status={lead.status} />
                </TableCell>
                <TableCell className="hidden text-muted-foreground text-xs md:table-cell">
                  {formatLeadDate(lead.createdAt, locale)}
                </TableCell>
                <TableCell className="pr-4" onClick={(event) => event.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        aria-label={fmt(t.leads.rowActions, { name })}
                        className="opacity-60 transition-opacity focus-visible:opacity-100 group-hover/row:opacity-100 data-[state=open]:opacity-100"
                        size="icon-sm"
                        variant="ghost"
                      >
                        <MoreHorizontalIcon className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                      <DropdownMenuItem onSelect={() => setOpenId(lead.id)}>
                        <EyeIcon className="size-4" />
                        {t.leads.openDetails}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setEditId(lead.id)}>
                        <PencilIcon className="size-4" />
                        {t.common.edit}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => setDeleteId(lead.id)} variant="destructive">
                        <Trash2Icon className="size-4" />
                        {t.common.delete}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Sheet onOpenChange={(open) => !open && setOpenId(null)} open={opened !== undefined}>
        {opened ? (
          <LeadDetails
            contactFields={contactFields}
            lead={opened}
            name={displayName(opened, fields, locale)}
            needsFields={needsFields}
            onDelete={() => setDeleteId(opened.id)}
            onEdit={() => setEditId(opened.id)}
          />
        ) : null}
      </Sheet>

      {editing ? (
        <EditLeadDialog fields={fields} lead={editing} onOpenChange={(open) => !open && setEditId(null)} open />
      ) : null}
      {deleting ? (
        <DeleteLeadDialog
          lead={deleting}
          onDeleted={() => {
            setDeleteId(null);
            setOpenId(null);
          }}
          onOpenChange={(open) => !open && setDeleteId(null)}
          open
        />
      ) : null}
    </>
  );
}

/**
 * Ids of leads that arrived since the table first rendered (a live refresh brought them), for a few
 * seconds. Judged by id, not by being new on this page: a deletion that pulls an older lead up from
 * the next page doesn't make it new. The table gets a new key per filter and page, which starts over.
 */
function useFreshIds(leads: readonly Lead[], latestId: number | null): ReadonlySet<number> {
  // The highest id the table has shown so far.
  const floor = useRef(latestId);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [fresh, setFresh] = useState<ReadonlySet<number>>(() => new Set());

  useEffect(() => {
    const before = floor.current;
    floor.current = latestId;
    if (before === null || latestId === null || latestId <= before) return;
    const added = leads.filter((lead) => lead.id > before).map((lead) => lead.id);
    if (added.length === 0) return;
    setFresh(new Set(added));
    clearTimeout(clearTimer.current);
    clearTimer.current = setTimeout(() => setFresh(new Set()), 8000);
  }, [leads, latestId]);
  useEffect(() => () => clearTimeout(clearTimer.current), []);

  return fresh;
}

function LeadDetails({
  lead,
  name,
  contactFields,
  needsFields,
  onEdit,
  onDelete,
}: {
  readonly lead: Lead;
  readonly name: string;
  readonly contactFields: readonly LeadField[];
  readonly needsFields: readonly LeadField[];
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}) {
  const { locale, t } = useI18n();
  const contact = filled(lead, contactFields, locale);
  const needs = needsFields.map((field) => ({ field, value: optionLabel(field, lead.fields[field.key] ?? "", locale) }));

  return (
    <SheetContent className="w-[min(40rem,calc(100%-1rem))] gap-5 bg-grouped" closeLabel={t.common.cancel}>
      <SheetHeader className="flex-row items-center gap-3">
        <Avatar className="ring-2 ring-brand/20 motion-safe:animate-pop motion-safe:[animation-delay:120ms]" size="lg">
          <AvatarFallback>{initials(name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <SheetTitle className="truncate">{name}</SheetTitle>
          <SheetDescription className="truncate">
            {lead.fromEmail} · {fmt(t.detail.receivedAt, { date: formatLeadDate(lead.createdAt, locale) })}
          </SheetDescription>
        </div>
      </SheetHeader>

      <div className="flex flex-wrap items-center gap-2 motion-safe:animate-row-in motion-safe:[animation-delay:160ms]">
        <ScoreBadge reason={lead.scoreReason} score={lead.score} />
        <StatusBadge labels={t.status} status={lead.status} />
        <DetailsSourceBadge labels={t.source} lead={lead} />
      </div>

      <Section index={1} title={t.detail.received}>
        <p className="font-medium">{lead.subject}</p>
        <p className="mt-1 whitespace-pre-wrap text-muted-foreground text-sm">{lead.body}</p>
      </Section>

      <Section index={2} title={t.detail.analysis}>
        {pendingStatus(lead) ? (
          <AnalysisBadge leadId={lead.id} status={pendingStatus(lead) ?? "pending"} />
        ) : (
          <dl className="grid gap-3 text-sm">
            <Item label={t.detail.intent}>{lead.intent}</Item>
            <Item label={t.detail.scoreReason}>{lead.scoreReason}</Item>
            {needs.length ? (
              <div className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1.5 rounded-lg bg-muted/50 p-3">
                {needs.map(({ field, value }) => (
                  <div className="contents" key={field.key}>
                    <dt className="text-muted-foreground">{fieldLabel(field, locale)}</dt>
                    <dd>{value || "—"}</dd>
                  </div>
                ))}
              </div>
            ) : null}
          </dl>
        )}
      </Section>

      {contact.length ? (
        <Section index={3} title={t.detail.contact}>
          <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
            {contact.map(({ field, value }) => (
              <div className="contents" key={field.key}>
                <dt className="text-muted-foreground">{fieldLabel(field, locale)}</dt>
                <dd>
                  <FieldValue field={field} value={value} />
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      ) : null}

      <Section index={4} title={t.detail.company}>
        <p className="whitespace-pre-wrap text-sm">{lead.enrichedContext || "—"}</p>
      </Section>

      <Section index={5} title={t.detail.notes}>
        <p className="whitespace-pre-wrap text-sm">{lead.notes || "—"}</p>
      </Section>

      {/* Sticks to the panel's bottom edge: -bottom-6 cancels the panel's padding, which sticky positioning keeps clear. */}
      <SheetFooter className="sticky -bottom-6 -mx-6 -mb-6 border-t bg-background/90 px-6 py-4 backdrop-blur-md">
        <Button onClick={onDelete} type="button" variant="outline">
          <Trash2Icon className="size-4" />
          {t.common.delete}
        </Button>
        <Button onClick={onEdit} type="button">
          <PencilIcon className="size-4" />
          {t.common.edit}
        </Button>
      </SheetFooter>
    </SheetContent>
  );
}

/** One card of the detail panel; `index` staggers its entrance after the panel opens. */
function Section({ title, index, children }: { readonly title: string; readonly index: number; readonly children: ReactNode }) {
  return (
    <section
      className="rounded-xl border bg-card p-4 shadow-xs transition-shadow hover:shadow-md motion-safe:animate-row-in motion-safe:[animation-delay:calc(160ms+var(--i)*70ms)]"
      style={{ "--i": index } as CSSProperties}
    >
      <h3 className="mb-2 font-semibold text-muted-foreground text-xs uppercase tracking-wide">{title}</h3>
      {children}
    </section>
  );
}

function Item({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className={cn("mt-0.5 whitespace-pre-wrap", !children && "text-muted-foreground")}>{children || "—"}</dd>
    </div>
  );
}
