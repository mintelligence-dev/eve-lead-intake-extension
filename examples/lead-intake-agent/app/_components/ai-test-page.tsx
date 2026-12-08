"use client";

import { type EveMessage, type EveToolPart, useEveAgent } from "eve/react";
import {
  CheckIcon,
  FlaskConicalIcon,
  MailIcon,
  RotateCcwIcon,
  SendIcon,
  SparklesIcon,
  SquareIcon,
  WandSparklesIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { MessageResponse } from "@/components/ai-elements/message";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { AppShell } from "@/components/app-shell";
import { FlowBeams } from "@/components/flow-beams";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { BlurFade } from "@/components/ui/blur-fade";
import { BorderBeam } from "@/components/ui/border-beam";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { ShineBorder } from "@/components/ui/shine-border";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Timeline, TimelineItem } from "@/components/ui/timeline";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { fmt } from "@/lib/i18n/messages";
import { getLeadResult } from "../leads/actions";
import { ScoreBadge } from "../leads/lead-badges";
import { fieldLabel, optionLabel, type LeadField } from "@eve-lead-intake-extension/core";
import type { Lead } from "@eve-lead-intake-extension/eve/desk";

// The AI test page: a simulated customer email on top, the agent's work
// below — live steps while it runs, then the saved analysis and the reply it
// would have sent. Nothing is emailed; leads from here are flagged as tests.

const DRAFT_KEY = "ai-test-draft";

type Draft = { email: string; subject: string; body: string };
const EMPTY_DRAFT: Draft = { email: "", subject: "", body: "" };

function readDraft(): Draft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? { ...EMPTY_DRAFT, ...(JSON.parse(raw) as Partial<Draft>) } : EMPTY_DRAFT;
  } catch {
    return EMPTY_DRAFT;
  }
}

function writeDraft(draft: Draft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage blocked: the draft just isn't remembered.
  }
}

/** Reads back the "Type / From / Subject / body" prompt this page sends. */
function parsePrompt(text: string): Draft | null {
  const match = /^Type: .*\nFrom: (.*)\nSubject: (.*)\n\n([\s\S]*)$/.exec(text);
  return match ? { email: match[1] ?? "", subject: match[2] ?? "", body: match[3] ?? "" } : null;
}

const textOf = (message: EveMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");

type StepState = "waiting" | "running" | "done" | "error" | "skipped";

function toolState(part: EveToolPart | undefined): StepState | undefined {
  if (!part) return undefined;
  if (part.state === "completed") return "done";
  if (part.state === "failed" || part.state === "rejected" || part.state === "cancelled") return "error";
  return "running";
}

export function AiTestPage({
  sessionId,
  counts,
}: {
  readonly sessionId?: string;
  readonly counts?: { readonly spam: number; readonly test: number };
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [cancelError, setCancelError] = useState<string>();
  const [result, setResult] = useState<{ lead: Lead; fields: LeadField[] } | null>(null);

  const agent = useEveAgent({
    initialSession: sessionId === undefined ? undefined : { sessionId, streamIndex: 0 },
    resume: sessionId !== undefined,
    onSessionChange(session) {
      if (sessionId === undefined && session !== undefined) {
        // Keep the result reachable on refresh without a Next navigation
        // (which would detach the live stream).
        History.prototype.replaceState.call(
          window.history,
          window.history.state,
          "",
          `/s/${encodeURIComponent(session.sessionId)}`,
        );
      }
    },
  });

  // A fresh test starts from the last draft, so a tweak-and-retry is quick.
  useEffect(() => {
    if (sessionId === undefined) setDraft(readDraft());
  }, [sessionId]);

  const messages = agent.messages;
  const userMessage = messages.find((message) => message.role === "user");
  const assistantMessages = messages.filter((message) => message.role === "assistant");
  const sentDraft = userMessage ? parsePrompt(textOf(userMessage)) : null;
  const form = sentDraft ?? draft;

  const isBusy = agent.status === "busy";
  const isResuming = agent.status === "resuming";
  const isSent = userMessage !== undefined || isBusy;
  const turnFailure = isBusy || isResuming ? undefined : latestTurnFailure(agent.events, t.test.modelDown);
  const errorMessage = cancelError ?? agent.error?.message ?? turnFailure;

  const tools = assistantMessages.flatMap((message) =>
    message.parts.filter((part): part is EveToolPart => part.type === "tool"),
  );
  // The company lookup: a call to the context.dev connection, such as lead__context__brand-retrieve-unified.
  const enrichPart = tools.findLast((part) => /(?:^|__)context__(?:brand-retrieve-unified|web-search)$/.test(part.name));
  const savePart = tools.findLast((part) => part.name.endsWith("save_lead"));
  const saved =
    savePart?.state === "completed" ? (savePart.output as { id?: number; status?: string }) : undefined;
  const replyText = assistantMessages.map(textOf).join("\n\n").trim();
  const isSpam = saved?.status === "spam";

  // Load the saved analysis once save_lead reports the row id.
  const savedId = saved?.id;
  useEffect(() => {
    if (savedId === undefined) return;
    let active = true;
    void getLeadResult(savedId).then((result) => {
      if (active) setResult(result);
    });
    return () => {
      active = false;
    };
  }, [savedId]);

  const finished = isSent && !isBusy && !isResuming;
  const settle = (state: StepState | undefined, started: boolean): StepState =>
    state ?? (finished ? "skipped" : started ? "running" : "waiting");
  const enrichStep = settle(toolState(enrichPart), isSent);
  const saveStep = settle(toolState(savePart), enrichStep === "done" || enrichStep === "error");
  const replyStep: StepState =
    finished && replyText ? "done" : finished ? "skipped" : saveStep === "done" ? "running" : "waiting";

  const canSend =
    !isSent &&
    !isResuming &&
    form.email.trim().length > 0 &&
    form.subject.trim().length > 0 &&
    form.body.trim().length > 0;

  const update = (field: keyof Draft) => (value: string) => {
    const next = { ...draft, [field]: value };
    setDraft(next);
    writeDraft(next);
  };

  const send = async () => {
    if (!canSend) return;
    setCancelError(undefined);
    // Same plain-text shape the Resend channel hands the agent.
    await agent.send(
      ["Type: new-lead", `From: ${form.email.trim()}`, `Subject: ${form.subject.trim()}`, "", form.body.trim()].join(
        "\n",
      ),
    );
  };

  const cancel = () => {
    setCancelError(undefined);
    void agent.cancel().catch((error: unknown) => {
      setCancelError(error instanceof Error ? error.message : t.test.stopFailed);
    });
  };

  const fillSample = () => {
    const sample = { email: "somchai@example.co.th", subject: t.test.sampleSubject, body: t.test.sampleBody };
    setDraft(sample);
    writeDraft(sample);
  };

  return (
    <AppShell
      actions={
        <Badge className="gap-1.5" variant="warning">
          <FlaskConicalIcon className="size-3.5" />
          {t.test.badge}
        </Badge>
      }
      active="ai-test"
      counts={counts}
      description={
        <>
          {t.test.introBefore}
          <strong className="text-foreground">{t.test.introStrong}</strong>
          {t.test.introAfter}
        </>
      }
      title={t.common.aiTest}
    >
      <div className="mx-auto grid max-w-6xl items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <BlurFade>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <MailIcon className="size-4 motion-safe:animate-float" />
                </span>
                <CardTitle>{t.test.title}</CardTitle>
              </div>
              {!isSent && !isResuming ? (
                <Button className="group/sample" onClick={fillSample} size="sm" type="button" variant="ghost">
                  <WandSparklesIcon className="size-4 transition-transform duration-500 ease-spring-bouncy group-hover/sample:-rotate-12 group-hover/sample:scale-125" />
                  {t.test.sample}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              <form
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <Field id="test-email" label={t.test.email}>
                  <Input
                    className="h-10"
                    disabled={isSent}
                    id="test-email"
                    onChange={(event) => update("email")(event.currentTarget.value)}
                    placeholder="customer@example.com"
                    type="email"
                    value={form.email}
                  />
                </Field>
                <Field id="test-subject" label={t.test.subject}>
                  <Input
                    className="h-10"
                    disabled={isSent}
                    id="test-subject"
                    onChange={(event) => update("subject")(event.currentTarget.value)}
                    placeholder={t.test.subjectPlaceholder}
                    value={form.subject}
                  />
                </Field>
                <Field id="test-body" label={t.test.body}>
                  <Textarea
                    className="min-h-40"
                    disabled={isSent}
                    id="test-body"
                    onChange={(event) => update("body")(event.currentTarget.value)}
                    placeholder={t.test.bodyPlaceholder}
                    rows={7}
                    value={form.body}
                  />
                </Field>
                <div className="flex flex-wrap justify-end gap-2">
                  {isBusy ? (
                    <Button onClick={cancel} type="button" variant="outline">
                      <SquareIcon className="size-3 fill-current" />
                      {t.test.stop}
                    </Button>
                  ) : null}
                  {isSent ? (
                    <Button
                      disabled={isBusy}
                      onClick={() => {
                        if (sentDraft) writeDraft(sentDraft);
                        window.location.assign("/s");
                      }}
                      type="button"
                      variant={finished ? "default" : "outline"}
                    >
                      <RotateCcwIcon className="size-4" />
                      {t.test.again}
                    </Button>
                  ) : (
                    // A light runs around the send button's edge to draw the eye.
                    <ShimmerButton
                      borderRadius="0.625rem"
                      className="group/send h-10 min-w-40 gap-2 px-5 font-medium text-sm shadow-md transition-[transform,opacity] hover:-translate-y-0.5 disabled:pointer-events-none disabled:opacity-50"
                      disabled={!canSend}
                      shimmerDuration="2.5s"
                      type="submit"
                    >
                      <SendIcon className="size-4 transition-transform duration-300 group-hover/send:translate-x-0.5 group-hover/send:-translate-y-0.5" />
                      {t.test.send}
                    </ShimmerButton>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
        </BlurFade>

        <BlurFade delay={0.12}>
          <Card aria-live="polite" className="relative overflow-hidden">
            {isBusy || isResuming ? <BorderBeam duration={5} size={160} /> : null}
            <CardHeader className="flex flex-row items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl bg-[image:var(--brand-gradient)] text-white shadow-sm">
                <SparklesIcon className={cn("size-4", (isBusy || isResuming) && "motion-safe:animate-spin motion-safe:[animation-duration:2.5s]")} />
              </span>
              <div>
                <CardTitle>{t.test.resultTitle}</CardTitle>
                <CardDescription>
                  {isBusy || isResuming ? <Shimmer duration={1.2}>{t.test.analyzing}</Shimmer> : t.test.stepsTitle}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              {!isSent && !isResuming ? (
                // Before sending: the pipeline the email will go through, with light travelling along it.
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-4 py-6 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-700">
                  <FlowBeams className="w-full max-w-md" labels={t.flow} />
                  <p className="max-w-sm text-muted-foreground text-sm">{t.test.resultEmpty}</p>
                </div>
              ) : (
                <>
                  <Timeline>
                    <Step index={0} label={t.test.stepReceive} state={isSent ? "done" : "waiting"} />
                    <Step index={1} label={t.test.stepEnrich} state={enrichStep} />
                    <Step index={2} label={t.test.stepSave} state={saveStep} />
                    <Step index={3} label={isSpam ? t.test.stepSpam : t.test.stepReply} state={replyStep} />
                  </Timeline>

                  {errorMessage ? (
                    <Alert variant="destructive">
                      <AlertDescription className="break-words">{errorMessage}</AlertDescription>
                    </Alert>
                  ) : null}

                  {result ? <LeadResult fields={result.fields} lead={result.lead} /> : null}

                  {replyText && !isSpam ? (
                    <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-500">
                      <h3 className="font-medium text-sm">
                        {t.test.replyTitle} <span className="text-muted-foreground">{t.test.replyNote}</span>
                      </h3>
                      <div className="mt-2 rounded-xl border bg-muted/40 p-4 text-sm">
                        <MessageResponse isAnimating={isBusy}>{replyText}</MessageResponse>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </BlurFade>
      </div>
    </AppShell>
  );
}

function LeadResult({ lead, fields }: { readonly lead: Lead; readonly fields: readonly LeadField[] }) {
  const { locale, t } = useI18n();
  // Every field the AI is asked to fill (live list), filled or not.
  const rows = fields.map((field): [string, string] => [
    fieldLabel(field, locale),
    optionLabel(field, lead.fields[field.key] ?? "", locale),
  ]);

  return (
    <div className="relative flex flex-col gap-4 rounded-xl border bg-muted/30 p-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-500 motion-safe:ease-spring-smooth">
      <ShineBorder borderWidth={1.5} duration={10} />
      <div className="flex flex-wrap items-center gap-2 motion-safe:animate-pop motion-safe:[animation-delay:200ms]">
        {lead.status === "spam" ? (
          <Badge variant="destructive">{t.test.spam}</Badge>
        ) : (
          <ScoreBadge reason={lead.scoreReason} score={lead.score} />
        )}
        {lead.scoreReason ? <span className="text-muted-foreground text-sm">{lead.scoreReason}</span> : null}
      </div>

      {lead.status === "spam" ? null : (
        <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
          {rows.map(([label, value]) => (
            <div className="contents" key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd>{value || <span className="text-muted-foreground">—</span>}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-muted-foreground text-xs">{t.test.intent}</p>
          <p>{lead.intent || "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">{t.test.company}</p>
          <p className="whitespace-pre-wrap">{lead.enrichedContext || "—"}</p>
        </div>
      </div>
      <Button asChild className="w-fit" size="sm" variant="outline">
        <Link href="/leads?view=test">{fmt(t.test.viewInTest, { id: lead.id })}</Link>
      </Button>
    </div>
  );
}

function Step({ index, label, state }: { readonly index: number; readonly label: string; readonly state: StepState }) {
  const { t } = useI18n();
  const look = {
    waiting: { variant: "default", icon: undefined },
    skipped: { variant: "default", icon: undefined },
    running: { variant: "brand", icon: <Spinner className="size-3.5" /> },
    done: { variant: "success", icon: <CheckIcon /> },
    error: { variant: "destructive", icon: <XIcon /> },
  } as const;
  const { variant, icon } = look[state];
  return (
    <TimelineItem
      // Steps slide in one after another; a finished step's check (or cross) pops in.
      className={cn(
        "motion-safe:[animation-delay:calc(var(--i)*90ms)]",
        (state === "done" || state === "error") && "motion-safe:[&_svg]:animate-pop",
        (state === "waiting" || state === "skipped") && "text-muted-foreground",
      )}
      style={{ "--i": index } as CSSProperties}
      current={state === "running"}
      icon={icon}
      title={label}
      variant={variant}
    >
      {state === "skipped" ? t.test.skipped : state === "error" ? <span className="text-destructive">{t.test.stepFailed}</span> : null}
    </TimelineItem>
  );
}

function Field({ id, label, children }: { readonly id: string; readonly label: string; readonly children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function latestTurnFailure(events: ReturnType<typeof useEveAgent>["events"], modelDown: string): string | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.type === "turn.settled") {
      if (event.data.outcome !== "failed") return undefined;
      return event.data.error?.code === "MODEL_CALL_FAILED" ? modelDown : event.data.error?.message;
    }
    if (event.type === "delivery.consumed") return undefined;
  }
  return undefined;
}
