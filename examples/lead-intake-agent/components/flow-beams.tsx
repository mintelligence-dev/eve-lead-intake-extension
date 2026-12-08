"use client";

import { DatabaseIcon, GlobeIcon, MailIcon, SparklesIcon } from "lucide-react";
import { useRef, type ReactNode, type RefObject } from "react";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { cn } from "@/lib/utils";

type FlowLabels = { readonly email: string; readonly enrich: string; readonly ai: string; readonly save: string };

/**
 * The agent's pipeline as a small diagram: the email and the company lookup flow into the AI, which
 * saves the lead. Beams of light travel along the links (still lines under reduced motion).
 * `onBrand` is the white look for a brand-gradient background.
 */
export function FlowBeams({
  labels,
  onBrand = false,
  className,
}: {
  readonly labels: FlowLabels;
  readonly onBrand?: boolean;
  readonly className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const email = useRef<HTMLDivElement>(null);
  const enrich = useRef<HTMLDivElement>(null);
  const ai = useRef<HTMLDivElement>(null);
  const save = useRef<HTMLDivElement>(null);
  const beam = onBrand
    ? { pathColor: "#ffffff", pathOpacity: 0.3, gradientStartColor: "#ffffff", gradientStopColor: "#a5f3fc" }
    : {};

  return (
    <div className={cn("relative flex items-center justify-between gap-4 px-2 py-4", className)} ref={container}>
      <div className="flex flex-col gap-10">
        <Node icon={<MailIcon />} label={labels.email} nodeRef={email} onBrand={onBrand} />
        <Node icon={<GlobeIcon />} label={labels.enrich} nodeRef={enrich} onBrand={onBrand} />
      </div>
      <Node big icon={<SparklesIcon />} label={labels.ai} nodeRef={ai} onBrand={onBrand} />
      <Node icon={<DatabaseIcon />} label={labels.save} nodeRef={save} onBrand={onBrand} />
      <AnimatedBeam containerRef={container} curvature={-30} duration={3} fromRef={email} toRef={ai} {...beam} />
      <AnimatedBeam containerRef={container} curvature={30} delay={0.5} duration={3} fromRef={enrich} toRef={ai} {...beam} />
      <AnimatedBeam containerRef={container} delay={1.2} duration={3} fromRef={ai} toRef={save} {...beam} />
    </div>
  );
}

function Node({
  nodeRef,
  icon,
  label,
  big = false,
  onBrand,
}: {
  readonly nodeRef: RefObject<HTMLDivElement | null>;
  readonly icon: ReactNode;
  readonly label: string;
  readonly big?: boolean;
  readonly onBrand: boolean;
}) {
  return (
    <div className="relative z-10 flex w-24 flex-col items-center gap-2 text-center">
      <div className="relative">
        {big ? (
          <span
            aria-hidden
            className={cn(
              "absolute inset-0 rounded-full motion-safe:animate-ping motion-safe:[animation-duration:2.4s]",
              onBrand ? "bg-white/30" : "bg-brand/25",
            )}
          />
        ) : null}
        <div
          className={cn(
            "relative flex items-center justify-center rounded-full border-2 shadow-lg transition-transform duration-300 ease-spring-bouncy hover:scale-110",
            big ? "size-16 [&_svg]:size-7" : "size-12 [&_svg]:size-5",
            onBrand
              ? "border-white/40 bg-white/15 text-white backdrop-blur-md"
              : big
                ? "border-transparent bg-[image:var(--brand-gradient)] text-white"
                : "bg-background text-brand",
          )}
          ref={nodeRef}
        >
          {icon}
        </div>
      </div>
      <span className={cn("font-medium text-xs", onBrand ? "text-white/90" : "text-muted-foreground")}>{label}</span>
    </div>
  );
}
