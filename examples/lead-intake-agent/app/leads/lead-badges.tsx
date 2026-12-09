import { BotIcon, CheckCircle2Icon, FlameIcon, HourglassIcon, SnowflakeIcon, ThermometerIcon, type LucideIcon } from "lucide-react";
import type { Messages } from "@/lib/i18n/messages";
import { Badge } from "@/components/ui/badge";
import { SCORE_LABELS, type LeadScore } from "@mintelligence/eve-lead-intake-core";
import type { Lead } from "@mintelligence/eve-lead-intake/desk";

type BadgeVariant = "default" | "brand" | "secondary" | "soft" | "success" | "warning" | "destructive" | "outline";

export const SCORE_VARIANTS: Record<LeadScore, BadgeVariant> = { hot: "destructive", warm: "warning", cold: "soft" };
export const SCORE_ICONS: Record<LeadScore, LucideIcon> = { hot: FlameIcon, warm: ThermometerIcon, cold: SnowflakeIcon };
/** A small idle motion per score icon: the flame flickers, the thermometer pulses, the snowflake turns. */
export const SCORE_MOTION: Record<LeadScore, string> = {
  hot: "motion-safe:animate-flicker",
  warm: "motion-safe:animate-pulse",
  cold: "motion-safe:animate-[spin_8s_linear_infinite]",
};
/** Text color of each score, for the stat cards. */
export const SCORE_TEXT: Record<LeadScore, string> = { hot: "text-destructive", warm: "text-warning", cold: "text-primary" };

export const STATUS_VARIANTS: Record<Lead["status"], BadgeVariant> = {
  new: "soft",
  contacted: "warning",
  won: "success",
  lost: "secondary",
  spam: "destructive",
};

export function ScoreBadge({ score, reason }: { readonly score: LeadScore | null; readonly reason?: string }) {
  if (!score) return <span className="text-muted-foreground text-xs">—</span>;
  const Icon = SCORE_ICONS[score];
  return (
    <Badge className="gap-1 whitespace-nowrap" title={reason || undefined} variant={SCORE_VARIANTS[score]}>
      <Icon className={`size-3 ${SCORE_MOTION[score]}`} />
      {SCORE_LABELS[score]}
    </Badge>
  );
}

export function StatusBadge({ status, labels }: { readonly status: Lead["status"]; readonly labels: Messages["status"] }) {
  return (
    <Badge className="whitespace-nowrap" variant={STATUS_VARIANTS[status]}>
      {labels[status]}
    </Badge>
  );
}

/** Where the contact details came from: customer form, waiting for it, or the AI. */
export function DetailsSourceBadge({ lead, labels }: { readonly lead: Lead; readonly labels: Messages["source"] }) {
  if (lead.detailsSource === "customer") {
    return (
      <span className="inline-flex items-center gap-1 text-success text-xs" title={labels.customerTitle}>
        <CheckCircle2Icon className="size-3.5" />
        {labels.customer}
      </span>
    );
  }
  if (lead.formSentAt) {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground text-xs" title={labels.waitingTitle}>
        <HourglassIcon className="size-3.5" />
        {labels.waiting}
      </span>
    );
  }
  if (lead.detailsSource === "ai") {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground text-xs" title={labels.aiTitle}>
        <BotIcon className="size-3.5" />
        {labels.ai}
      </span>
    );
  }
  return null;
}
