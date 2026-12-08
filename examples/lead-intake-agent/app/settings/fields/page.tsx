import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { BlurFade } from "@/components/ui/blur-fade";
import { getI18n } from "@/lib/i18n/server";
import { shellCounts } from "@/lib/shell-counts";
import { FieldsEditor } from "./fields-editor";
import { desk } from "@/lead.desk";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getI18n()).t.common.fieldSettings} · Lead Intake Bot` };
}

export default async function FieldSettingsPage() {
  const [fields, isDefault, counts, { t }] = await Promise.all([
    desk.getLeadFields(),
    desk.usingDefaultFields().catch(() => true),
    shellCounts(),
    getI18n(),
  ]);
  return (
    <AppShell
      active="fields"
      counts={counts}
      description={
        <>
          {t.fields.pageIntro}
          {isDefault ? t.fields.usingDefaults : null}
        </>
      }
      title={t.fields.pageTitle}
    >
      <BlurFade className="mx-auto max-w-4xl" delay={0.1}>
        <FieldsEditor initialFields={[...fields]} />
      </BlurFade>
    </AppShell>
  );
}
