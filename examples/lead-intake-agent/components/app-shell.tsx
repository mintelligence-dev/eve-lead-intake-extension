"use client";

import { FlaskConicalIcon, InboxIcon, LogOutIcon, ShieldAlertIcon, SlidersHorizontalIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "@/app/login/actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { BlurFade } from "@/components/ui/blur-fade";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export type ShellPage = "leads" | "spam" | "test" | "ai-test" | "fields";

/**
 * The admin app frame: a sidebar (an icon rail when collapsed, a slide-in panel on phones) and a page
 * header with the title, a short description and the page's main actions.
 */
export function AppShell({
  active,
  counts,
  title,
  description,
  actions,
  children,
  contentClassName,
}: {
  readonly active: ShellPage;
  readonly counts?: { readonly spam: number; readonly test: number };
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly contentClassName?: string;
}) {
  const { t } = useI18n();
  return (
    <SidebarProvider className="h-dvh">
      <Sidebar>
        <SidebarHeader className="border-b">
          <Link className="group/logo flex min-w-0 items-center gap-2.5" href="/leads">
            {/* The logo breathes a soft glow and its sparkles turn on hover. */}
            <span className="relative flex size-8 shrink-0 items-center justify-center">
              <span
                aria-hidden
                className="absolute inset-0 rounded-lg bg-[image:var(--brand-gradient)] opacity-60 blur-md motion-safe:animate-pulse"
              />
              <span className="relative flex size-8 items-center justify-center rounded-lg bg-[image:var(--brand-gradient)] text-white shadow-sm">
                <SparklesIcon className="size-4 transition-transform duration-500 ease-spring-bouncy group-hover/logo:rotate-[20deg] group-hover/logo:scale-125" />
              </span>
            </span>
            <span className="min-w-0 transition-opacity duration-300 md:group-data-[collapsed]/shell:opacity-0">
              <span className="block truncate font-heading font-semibold leading-tight">{t.shell.brand}</span>
              <span className="block truncate text-muted-foreground text-xs">{t.shell.tagline}</span>
            </span>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup label={t.shell.groupLeads}>
            <SidebarItem active={active === "leads"} href="/leads" icon={<InboxIcon />} label={t.shell.allLeads} linkComponent={Link} />
            <SidebarItem
              active={active === "spam"}
              badge={counts?.spam ? counts.spam : undefined}
              href="/leads?view=spam"
              icon={<ShieldAlertIcon />}
              label={t.shell.spam}
              linkComponent={Link}
            />
            <SidebarItem
              active={active === "test"}
              badge={counts?.test ? counts.test : undefined}
              href="/leads?view=test"
              icon={<FlaskConicalIcon />}
              label={t.shell.test}
              linkComponent={Link}
            />
          </SidebarGroup>
          <SidebarGroup label={t.shell.groupTools}>
            <SidebarItem active={active === "ai-test"} href="/s" icon={<SparklesIcon />} label={t.common.aiTest} linkComponent={Link} />
            <SidebarItem
              active={active === "fields"}
              href="/settings/fields"
              icon={<SlidersHorizontalIcon />}
              label={t.common.fieldSettings}
              linkComponent={Link}
            />
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="flex flex-wrap items-center justify-between gap-1 md:group-data-[collapsed]/shell:flex-col">
          <ThemeToggle className="md:group-data-[collapsed]/shell:flex-col" />
          <form action={logout}>
            <button
              aria-label={t.common.logout}
              className="flex h-8 items-center gap-2 rounded-md px-2 text-muted-foreground text-sm transition-colors hover:bg-sidebar-accent hover:text-foreground"
              title={t.common.logout}
              type="submit"
            >
              <LogOutIcon className="size-4" />
              <span className="md:group-data-[collapsed]/shell:hidden">{t.common.logout}</span>
            </button>
          </form>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="bg-grouped">
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background/80 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <SidebarTrigger className="-ml-1" label={t.shell.toggle} />
          {/* Each page's title and actions slide in when it opens. */}
          <BlurFade className="min-w-0 flex-1" direction="right" offset={10}>
            <h1 className="truncate font-heading font-semibold text-xl tracking-tight">{title}</h1>
            {description ? <p className="truncate text-muted-foreground text-sm">{description}</p> : null}
          </BlurFade>
          {actions ? (
            <BlurFade className="flex flex-wrap items-center gap-2" delay={0.1} direction="left" offset={10}>
              {actions}
            </BlurFade>
          ) : null}
        </header>
        <div className={cn("flex-1 p-4 sm:p-6 lg:p-8", contentClassName)}>{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
