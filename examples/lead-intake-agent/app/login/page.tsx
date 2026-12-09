import { CheckCircle2Icon, SparklesIcon } from "lucide-react";
import type { Metadata } from "next";
import { FlowBeams } from "@/components/flow-beams";
import { ThemeToggle } from "@/components/theme-toggle";
import { AuroraText } from "@/components/ui/aurora-text";
import { BlurFade } from "@/components/ui/blur-fade";
import { DotPattern } from "@/components/ui/dot-pattern";
import { Meteors } from "@/components/ui/meteors";
import { getI18n } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getI18n()).t.login.title} · Lead Intake Bot` };
}

export default async function LoginPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const { t } = await getI18n();

  return (
    <main className="grid min-h-dvh bg-grouped lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel: what the app does, on large screens only. Glowing dots, the pipeline with travelling light, text that fades in line by line. */}
      <section className="relative hidden overflow-hidden bg-[image:var(--brand-gradient)] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <DotPattern
          className="text-white/30 [mask-image:radial-gradient(520px_circle_at_30%_45%,white,transparent)]"
          cr={1.2}
          glow
        />
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-white/20 blur-3xl motion-safe:animate-pulse" />
        <BlurFade className="relative" direction="right">
          <div className="flex items-center gap-2.5 font-heading font-semibold text-lg">
            <span className="flex size-9 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30 backdrop-blur">
              <SparklesIcon className="size-5 motion-safe:animate-pulse" />
            </span>
            Lead Intake Bot
          </div>
        </BlurFade>
        <div className="relative max-w-xl">
          <BlurFade delay={0.1}>
            <h2 className="text-balance font-bold font-heading text-4xl leading-tight tracking-tight">
              {t.login.heroTitle}{" "}
              <AuroraText colors={["#ffffff", "#c7d2fe", "#a5f3fc", "#fde68a", "#ffffff"]}>{t.login.heroHighlight}</AuroraText>
            </h2>
          </BlurFade>
          <BlurFade delay={0.25}>
            <p className="mt-4 text-lg text-white/85">{t.login.heroText}</p>
          </BlurFade>
          <BlurFade delay={0.4}>
            <FlowBeams className="mt-8 max-w-md rounded-2xl bg-white/10 ring-1 ring-white/20 backdrop-blur-sm" labels={t.flow} onBrand />
          </BlurFade>
          <ul className="mt-8 flex flex-col gap-3">
            {[t.login.point1, t.login.point2, t.login.point3].map((point, index) => (
              <li key={point}>
                <BlurFade className="flex items-center gap-3 text-white/90" delay={0.55 + index * 0.1} direction="right">
                  <CheckCircle2Icon className="size-5 shrink-0" />
                  {point}
                </BlurFade>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-white/70">© {process.env.COMPANY_NAME || "M Intelligence"}</p>
      </section>

      <section className="relative flex items-center justify-center overflow-hidden px-4 py-12">
        {/* Meteors fall behind the sign-in card. */}
        <Meteors number={14} />
        <ThemeToggle className="absolute top-3 right-4 z-10" />
        <BlurFade className="relative z-10 w-full max-w-sm" delay={0.15} offset={12}>
          <LoginForm next={next} />
          <p className="mt-6 text-center text-muted-foreground text-xs">
            © {process.env.COMPANY_NAME || "M Intelligence"} · {t.login.footer}
          </p>
        </BlurFade>
      </section>
    </main>
  );
}
