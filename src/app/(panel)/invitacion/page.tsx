import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, tenantWhere } from "@/lib/auth-guard";
import TemplateEditor from "@/components/invitation/TemplateEditor";
import {
  DEFAULT_TEMPLATE_VERSION,
  normalizeTemplateContent,
} from "@/lib/invitation";
import { pickTemplate } from "@/lib/invitation-template-pick";
import { getLocale } from "@/lib/locale-server";
import { translate } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function InvitacionPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const auth = await requireSession();
  if (auth.error) redirect("/login");

  const { template: requestedId } = await searchParams;
  const locale = await getLocale();

  const [templates, wedding] = await Promise.all([
    prisma.invitationTemplate.findMany({
      where: tenantWhere(auth.session),
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        version: true,
        content: true,
        _count: { select: { invitations: true } },
      },
    }),
    prisma.wedding.findUnique({
      where: { id: auth.session.weddingId },
      select: {
        bankAccount: true,
        coupleNameA: true,
        coupleNameB: true,
        venue: true,
        savedColors: true,
      },
    }),
  ]);

  const selected = pickTemplate(templates, requestedId ?? null);
  const content = normalizeTemplateContent(selected?.content);

  return (
    <main className="mx-auto max-w-7xl p-4 sm:p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          {translate(locale, "p.invitacion.title")}
        </h1>
        <p className="text-sm text-slate-500">
          {translate(locale, "p.invitacion.subtitle")}
        </p>
      </header>
      <TemplateEditor
        key={selected?.id ?? "none"}
        initialContent={content}
        initialVersion={selected?.version ?? DEFAULT_TEMPLATE_VERSION}
        initialBankAccount={wedding?.bankAccount ?? ""}
        initialSavedColors={wedding?.savedColors ?? []}
        initialCoupleNameA={wedding?.coupleNameA ?? ""}
        initialCoupleNameB={wedding?.coupleNameB ?? ""}
        initialVenue={wedding?.venue ?? ""}
        locale={locale}
        templateId={selected?.id ?? null}
        templateName={selected?.name ?? "Principal"}
        templates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          version: t.version,
          invitationCount: t._count.invitations,
        }))}
      />
    </main>
  );
}
